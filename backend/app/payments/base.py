"""Абстракция платёжного провайдера.

create_payment — что показать пользователю после создания заказа (ссылка на оплату или инструкция).
parse_webhook  — проверить подпись уведомления провайдера и вернуть событие; при неверной подписи — InvalidSignature.
Моки начисляются ТОЛЬКО через service.grant_paid (по подтверждённому вебхуку или ручному подтверждению админом).
"""

from dataclasses import dataclass

from app.models import Order, User


class InvalidSignature(Exception):
    pass


@dataclass
class PaymentInit:
    mode: str  # fake_door | manual | redirect
    redirect_url: str | None = None
    instructions: str | None = None


@dataclass
class WebhookEvent:
    order_id: int
    provider_payment_id: str
    paid: bool
    amount: int | None  # в минимальных единицах валюты заказа (центы, тенге)


class PaymentProvider:
    name = "base"

    def create_payment(self, order: Order, user: User) -> PaymentInit:
        raise NotImplementedError

    def parse_webhook(self, form: dict[str, str], path: str) -> WebhookEvent:
        raise InvalidSignature("webhooks not supported")

    def webhook_response(self, ok: bool) -> tuple[str, str]:
        """(тело, content-type) ответа провайдеру на вебхук."""
        return ("ok" if ok else "error", "text/plain")
