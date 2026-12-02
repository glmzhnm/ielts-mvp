"""Реализации провайдеров: fake door (пока оплаты нет), ручная (бета), Freedom Pay (заготовка)."""

import hashlib
import secrets
from xml.sax.saxutils import escape

import httpx

from app.config import get_settings
from app.models import Order, User
from app.payments.base import InvalidSignature, PaymentInit, PaymentProvider, WebhookEvent
from app.payments.packages import MINOR_UNITS, format_money


class FakeDoorProvider(PaymentProvider):
    """Кнопка «купить» работает, но платежа нет: сохраняем намерение и просим контакт."""

    name = "fake_door"

    def create_payment(self, order: Order, user: User) -> PaymentInit:
        return PaymentInit(mode="fake_door")


class ManualProvider(PaymentProvider):
    """Бета: человек переводит деньги вручную, админ подтверждает заказ в админке."""

    name = "manual"

    def create_payment(self, order: Order, user: User) -> PaymentInit:
        return PaymentInit(
            mode="manual",
            instructions=(
                f"Переведи {format_money(order.amount, order.currency)} и укажи в комментарии номер заказа #{order.id}. "
                "Моки начислятся после подтверждения оплаты (обычно в течение дня)."
            ),
        )


def freedompay_sig(script: str, params: dict[str, str], secret: str) -> str:
    """Подпись Freedom Pay (ex-PayBox): md5("script;значения параметров по алфавиту ключей;secret").
    pg_sig в расчёт не входит. ПРОВЕРИТЬ по актуальной документации при подключении."""
    values = [str(params[k]) for k in sorted(params) if k != "pg_sig"]
    return hashlib.md5(";".join([script, *values, secret]).encode()).hexdigest()


class FreedomPayProvider(PaymentProvider):
    """Заготовка под Freedom Pay. Не проверялась на реальном API — нужны ключи мерчанта (см. PROGRESS.md)."""

    name = "freedompay"
    INIT_SCRIPT = "init_payment.php"

    def __init__(self):
        s = get_settings()
        self.merchant_id, self.secret, self.api = (
            s.freedompay_merchant_id,
            s.freedompay_secret_key,
            s.freedompay_api_url,
        )
        self.base_url = s.app_base_url

    def create_payment(self, order: Order, user: User) -> PaymentInit:
        params = {
            "pg_merchant_id": self.merchant_id,
            "pg_order_id": str(order.id),
            "pg_amount": f"{order.amount / MINOR_UNITS[order.currency]:g}",
            "pg_currency": order.currency,
            "pg_description": f"IELTS mock package {order.package_code}",
            "pg_salt": secrets.token_hex(8),
            "pg_result_url": f"{self.base_url}/api/payments/webhook/freedompay",
            "pg_success_url": f"{self.base_url}/dashboard?paid=1",
            "pg_failure_url": f"{self.base_url}/buy?failed=1",
        }
        if user.email:
            params["pg_user_contact_email"] = user.email
        params["pg_sig"] = freedompay_sig(self.INIT_SCRIPT, params, self.secret)
        r = httpx.post(f"{self.api}/{self.INIT_SCRIPT}", data=params, timeout=20)
        r.raise_for_status()
        # Ответ — XML с pg_redirect_url; парсим минимально, без зависимостей
        text = r.text
        start, end = text.find("<pg_redirect_url>"), text.find("</pg_redirect_url>")
        if start < 0:
            raise RuntimeError(f"freedompay init failed: {text[:300]}")
        return PaymentInit(mode="redirect", redirect_url=text[start + len("<pg_redirect_url>") : end])

    def parse_webhook(self, form: dict[str, str], path: str) -> WebhookEvent:
        script = path.rstrip("/").split("/")[-1]  # подпись считается от имени скрипта в URL
        if not self.secret or form.get("pg_sig") != freedompay_sig(script, form, self.secret):
            raise InvalidSignature("bad pg_sig")
        return WebhookEvent(
            order_id=int(form["pg_order_id"]),
            provider_payment_id=str(form["pg_payment_id"]),
            paid=form.get("pg_result") == "1",
            amount=round(float(form["pg_amount"]) * MINOR_UNITS.get(form.get("pg_currency", "KZT"), 1))
            if form.get("pg_amount")
            else None,
        )

    def webhook_response(self, ok: bool) -> tuple[str, str]:
        params = {"pg_status": "ok" if ok else "rejected", "pg_salt": secrets.token_hex(8)}
        params["pg_sig"] = freedompay_sig("freedompay", params, self.secret)
        body = "".join(f"<{k}>{escape(v)}</{k}>" for k, v in params.items())
        return f'<?xml version="1.0" encoding="utf-8"?><response>{body}</response>', "application/xml"


def get_provider(name: str | None = None) -> PaymentProvider:
    name = name or get_settings().payment_provider
    return {"manual": ManualProvider, "freedompay": FreedomPayProvider}.get(name, FakeDoorProvider)()
