"""Начисление моков по оплаченному заказу. Идемпотентно: повторный вебхук или двойное нажатие
«подтвердить» не начислит моки второй раз."""

import logging
from datetime import datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import MockSession, Order, User, utcnow
from app.payments.packages import INTRO_ORDERS, INTRO_PACKAGE, MOCKS_VALID_DAYS, UPGRADE_WINDOW

log = logging.getLogger(__name__)


class PaymentError(Exception):
    pass


def grant_paid(db: Session, order_id: int, provider_payment_id: str, amount: int | None = None) -> bool:
    """True — моки начислены сейчас; False — заказ уже был оплачен раньше (ничего не делаем).
    amount — сколько заплатили по данным провайдера, в минимальных единицах валюты заказа."""
    # SELECT ... FOR UPDATE: два одновременных вебхука по одному заказу выполнятся по очереди
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise PaymentError("order_not_found")
    if order.status == "paid":
        return False
    if order.status != "created":
        raise PaymentError(f"order_in_status_{order.status}")
    if amount is not None and amount != order.amount:
        raise PaymentError("amount_mismatch")  # заплатили не ту сумму — не начисляем, разбираемся вручную
    now = utcnow()
    order.status = "paid"
    order.paid_at = now
    order.provider_payment_id = provider_payment_id
    user = db.scalar(select(User).where(User.id == order.user_id).with_for_update())
    # Сгоревший остаток не воскрешаем; новая покупка продлевает срок всего платного баланса
    user.paid_mocks_left = paid_mocks_available(user, now) + order.mocks_count
    user.paid_mocks_expire_at = now + timedelta(days=MOCKS_VALID_DAYS)
    db.commit()
    log.info("order %s paid, +%s mocks to user %s", order.id, order.mocks_count, order.user_id)
    return True


def revoke_paid(db: Session, order: Order) -> int:
    """Откат ошибочно подтверждённой оплаты: снимаем начисленные моки (сколько ещё не потрачено).
    Возвращает, сколько моков снято. Коммит делает вызывающий код."""
    if order.status != "paid":
        return 0
    user = db.scalar(select(User).where(User.id == order.user_id).with_for_update())
    revoked = min(order.mocks_count, paid_mocks_available(user))
    user.paid_mocks_left -= revoked
    order.status = "cancelled"
    log.info("order %s payment revoked, -%s mocks from user %s", order.id, revoked, order.user_id)
    return revoked


def aware(dt: datetime) -> datetime:
    """SQLite в тестах отдаёт даты без таймзоны — считаем их UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=utcnow().tzinfo)


def paid_mocks_available(user: User, now: datetime | None = None) -> int:
    """Платные моки с учётом срока: после paid_mocks_expire_at остаток сгорает. None — бессрочно (старые покупки)."""
    if user.paid_mocks_expire_at is not None and aware(user.paid_mocks_expire_at) <= (now or utcnow()):
        return 0
    return user.paid_mocks_left


def paid_not_expired(now: datetime):
    """Условие WHERE для атомарного списания платного мока."""
    return or_(User.paid_mocks_expire_at.is_(None), User.paid_mocks_expire_at > now)


def has_paid_orders(db: Session, user: User) -> bool:
    return (
        db.scalar(select(Order.id).where(Order.user_id == user.id, Order.status == "paid").limit(1))
        is not None
    )


def upgrade_until(db: Session, user: User) -> datetime | None:
    """До какого момента действует зачёт первого мока: единственная оплата — вступительный мок ($1.99 или 500 ₸ до 2 дек 2026),
    и с первого оценённого мока прошло меньше 48 ч. Иначе None."""
    paid = db.scalars(select(Order).where(Order.user_id == user.id, Order.status == "paid").limit(2)).all()
    if (
        len(paid) != 1
        or paid[0].package_code != INTRO_PACKAGE
        or (paid[0].currency, paid[0].amount) not in INTRO_ORDERS
    ):
        return None
    first = db.scalar(
        select(MockSession.finished_at)
        .where(
            MockSession.user_id == user.id,
            MockSession.status == "scored",
            MockSession.finished_at.is_not(None),
        )
        .order_by(MockSession.finished_at)
        .limit(1)
    )
    if first is None:
        return None
    until = aware(first) + UPGRADE_WINDOW
    return until if until > utcnow() else None
