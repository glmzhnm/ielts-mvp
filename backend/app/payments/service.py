"""Начисление моков по оплаченному заказу. Идемпотентно: повторный вебхук или двойное нажатие
«подтвердить» не начислит моки второй раз."""

import logging

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Order, User, utcnow

log = logging.getLogger(__name__)


class PaymentError(Exception):
    pass


def grant_paid(db: Session, order_id: int, provider_payment_id: str, amount_kzt: int | None = None) -> bool:
    """True — моки начислены сейчас; False — заказ уже был оплачен раньше (ничего не делаем)."""
    # SELECT ... FOR UPDATE: два одновременных вебхука по одному заказу выполнятся по очереди
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise PaymentError("order_not_found")
    if order.status == "paid":
        return False
    if order.status != "created":
        raise PaymentError(f"order_in_status_{order.status}")
    if amount_kzt is not None and amount_kzt != order.amount_kzt:
        raise PaymentError("amount_mismatch")  # заплатили не ту сумму — не начисляем, разбираемся вручную
    order.status = "paid"
    order.paid_at = utcnow()
    order.provider_payment_id = provider_payment_id
    db.execute(
        update(User)
        .where(User.id == order.user_id)
        .values(paid_mocks_left=User.paid_mocks_left + order.mocks_count)
    )
    db.commit()
    log.info("order %s paid, +%s mocks to user %s", order.id, order.mocks_count, order.user_id)
    return True


def revoke_paid(db: Session, order: Order) -> int:
    """Откат ошибочно подтверждённой оплаты: снимаем начисленные моки (сколько ещё не потрачено).
    Возвращает, сколько моков снято. Коммит делает вызывающий код."""
    if order.status != "paid":
        return 0
    user = db.scalar(select(User).where(User.id == order.user_id).with_for_update())
    revoked = min(order.mocks_count, user.paid_mocks_left)
    user.paid_mocks_left -= revoked
    order.status = "cancelled"
    log.info("order %s payment revoked, -%s mocks from user %s", order.id, revoked, order.user_id)
    return revoked
