"""Пакеты моков: код -> (число моков, цена в тенге). Меняй здесь — фронт берёт список из API."""

from datetime import datetime, timedelta

PACKAGES: dict[str, dict] = {
    "mock1": {"mocks": 1, "amount_kzt": 990, "title": "1 мок"},
    "mock3": {"mocks": 3, "amount_kzt": 2490, "title": "3 мока"},
    "mock5": {"mocks": 5, "amount_kzt": 3490, "title": "5 моков", "bonus_mocks": 1},
}
# bonus_mocks — акция «5+1»: столько моков начисляется сверху бесплатно (цена пакета не меняется)

# Обычная цена одного мока: от неё считается зачёркнутая цена пакета (моки × 990) и скидка
BASE_PRICE_KZT = PACKAGES["mock1"]["amount_kzt"]

# Вступительная цена: пока у пользователя нет ни одного оплаченного заказа, пакет "1 мок" стоит 500 ₸
# (бесплатных моков нет: первый мок за 500 -> дальше обычная цена).
INTRO_PACKAGE = "mock1"
INTRO_PRICE_KZT = 500

# Зачёт первого мока: 48 ч после первого оценённого мока пакет "5 моков" дешевле на 500 ₸ (3490 -> 2990),
# если единственная оплата пользователя — вступительный мок. Себестоимость ~300 ₸/мок, 598 ₸/мок — в плюсе.
UPGRADE_PACKAGE = "mock5"
UPGRADE_CREDIT_KZT = INTRO_PRICE_KZT
UPGRADE_WINDOW = timedelta(hours=48)

# Срок действия купленных моков: каждая покупка продлевает весь платный баланс до «сейчас + 90 дней»
MOCKS_VALID_DAYS = 90


def total_mocks(code: str) -> int:
    """Сколько моков начисляется за пакет вместе с бонусом."""
    return PACKAGES[code]["mocks"] + PACKAGES[code].get("bonus_mocks", 0)


def regular_price(code: str) -> int:
    return total_mocks(code) * BASE_PRICE_KZT


def price_for(
    code: str, has_paid_orders: bool, upgrade_until: datetime | None = None
) -> tuple[int, str | None]:
    """Цена для пользователя и какая акция сработала: "intro", "upgrade" или None.
    upgrade_until — до какого момента действует зачёт первого мока (None — не действует)."""
    if code == INTRO_PACKAGE and not has_paid_orders:
        return INTRO_PRICE_KZT, "intro"
    if code == UPGRADE_PACKAGE and upgrade_until is not None:
        return PACKAGES[code]["amount_kzt"] - UPGRADE_CREDIT_KZT, "upgrade"
    return PACKAGES[code]["amount_kzt"], None
