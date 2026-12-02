"""Покупка пакетов моков: список пакетов, создание заказа, контакт для fake door, вебхук провайдера."""

import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import current_user, optional_user
from app.models import Order, User
from app.payments.base import InvalidSignature
from app.payments.packages import CURRENCY, MOCKS_VALID_DAYS, PACKAGES, price_for, regular_price, total_mocks
from app.payments.providers import get_provider
from app.payments.service import PaymentError, grant_paid, has_paid_orders, upgrade_until
from app.services import ratelimit

router = APIRouter(prefix="/api", tags=["payments"])
log = logging.getLogger(__name__)


def _price(db: Session, user: User | None, code: str) -> tuple[int, str | None, datetime | None]:
    if user is None:
        return (*price_for(code, has_paid_orders=False), None)
    until = upgrade_until(db, user)
    return (*price_for(code, has_paid_orders(db, user), until), until)


def _package_out(db: Session, user: User | None, code: str) -> dict:
    amount, promo, until = _price(db, user, code)
    regular = regular_price(code)
    return {
        "code": code,
        "bonus_mocks": 0,
        **PACKAGES[code],
        "amount": amount,  # в центах
        "currency": CURRENCY,
        # regular_amount — моки × обычная цена мока: фронт зачёркивает её и показывает скидку
        "regular_amount": regular,
        "discount_pct": round((1 - amount / regular) * 100),
        "promo": promo,  # "intro" | "upgrade" | None
        "promo_until": until if promo == "upgrade" else None,
    }


@router.get("/payments/packages")
def packages(user: User | None = Depends(optional_user), db: Session = Depends(get_db)) -> dict:
    return {
        "mode": get_settings().payment_provider,
        "valid_days": MOCKS_VALID_DAYS,
        "packages": [_package_out(db, user, c) for c in PACKAGES],
    }


class OrderIn(BaseModel):
    package_code: str


@router.post("/orders")
def create_order(body: OrderIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    pkg = PACKAGES.get(body.package_code)
    if pkg is None:
        raise HTTPException(400, "unknown_package")
    ratelimit.enforce(f"order:{user.id}", 10, 3600)
    provider = get_provider()
    order = Order(user_id=user.id, package_code=body.package_code, mocks_count=total_mocks(body.package_code),
                  amount=_price(db, user, body.package_code)[0], currency=CURRENCY, provider=provider.name, status="created")  # fmt: skip
    db.add(order)
    db.commit()
    try:
        init = provider.create_payment(order, user)
    except Exception as e:
        log.exception("payment init failed")
        raise HTTPException(502, "payment_provider_error") from e
    return {
        "order_id": order.id,
        "mode": init.mode,
        "redirect_url": init.redirect_url,
        "instructions": init.instructions,
    }


class ContactIn(BaseModel):
    contact: str = Field(min_length=3, max_length=300)


@router.post("/orders/{order_id}/contact")
def leave_contact(
    order_id: int, body: ContactIn, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> dict:
    """Fake door: человек хотел купить, но оплаты пока нет — сохраняем, как с ним связаться."""
    order = db.get(Order, order_id)
    if order is None or order.user_id != user.id:
        raise HTTPException(404, "not_found")
    order.contact = body.contact.strip()
    db.commit()
    return {"ok": True}


@router.get("/orders")
def my_orders(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()))
    return [{"id": o.id, "package_code": o.package_code, "amount": o.amount, "currency": o.currency,
             "status": o.status, "created_at": o.created_at} for o in rows]  # fmt: skip


@router.post("/payments/webhook/{provider_name}")
async def webhook(provider_name: str, request: Request, db: Session = Depends(get_db)) -> Response:
    """Уведомление об оплате от провайдера. Подпись проверяется ДО любых действий."""
    provider = get_provider(provider_name)
    if provider.name != provider_name:
        raise HTTPException(404, "unknown_provider")
    form = {k: str(v) for k, v in (await request.form()).items()}
    try:
        event = provider.parse_webhook(form, request.url.path)
    except InvalidSignature:
        log.warning("webhook %s: invalid signature", provider_name)
        raise HTTPException(403, "invalid_signature") from None
    ok = True
    if event.paid:
        try:
            grant_paid(db, event.order_id, event.provider_payment_id, event.amount)
        except (PaymentError, IntegrityError) as e:
            db.rollback()
            log.error("webhook %s order %s: %s", provider_name, event.order_id, e)
            ok = False
    body, ctype = provider.webhook_response(ok)
    return Response(content=body, media_type=ctype)
