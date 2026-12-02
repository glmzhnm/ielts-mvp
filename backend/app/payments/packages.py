"""Пакеты моков: код -> (число моков, цена в центах USD). Меняй здесь — фронт берёт список из API."""

from datetime import datetime, timedelta

# Валюта новых заказов. Суммы везде в минимальных единицах: USD — центы.
# Старые заказы (до 2 дек 2026) остались в KZT, их сумма — в целых тенге.
CURRENCY = "USD"
MINOR_UNITS = {"USD": 100, "KZT": 1}

PACKAGES: dict[str, dict] = {
    "mock1": {"mocks": 1, "amount": 299, "title": "1 мок"},
    "mock3": {"mocks": 3, "amount": 649, "title": "3 мока"},
    "mock5": {"mocks": 5, "amount": 899, "title": "5 моков", "bonus_mocks": 1},
}
# bonus_mocks — акция «5+1»: столько моков начисляется сверху бесплатно (цена пакета не меняется)

# Обычная цена одного мока: от неё считается зачёркнутая цена пакета (моки × $2.99) и скидка
BASE_PRICE = PACKAGES["mock1"]["amount"]

# Вступительная цена: пока у пользователя нет ни одного оплаченного заказа, пакет "1 мок" стоит $1.99
# (бесплатных моков нет: первый мок за $1.99 -> дальше обычная цена).
INTRO_PACKAGE = "mock1"
INTRO_PRICE = 199
# Вступительные заказы в любой валюте: до перехода на доллары первый мок стоил 500 ₸
INTRO_ORDERS = {(CURRENCY, INTRO_PRICE), ("KZT", 500)}

# Зачёт первого мока: 48 ч после первого оценённого мока пакет "5 моков" дешевле на $2 ($8.99 -> $6.99),
# если единственная оплата пользователя — вступительный мок. Себестоимость ~$0.55–0.65/мок, $1.17/мок — в плюсе.
UPGRADE_PACKAGE = "mock5"
UPGRADE_CREDIT = 200
UPGRADE_WINDOW = timedelta(hours=48)

# Срок действия купленных моков: каждая покупка продлевает весь платный баланс до «сейчас + 90 дней»
MOCKS_VALID_DAYS = 90


def format_money(amount: int, currency: str) -> str:
    """Сумма для текстов: «$1.99», «500 ₸»."""
    if currency == "USD":
        return f"${amount / 100:.2f}"
    return f"{amount / MINOR_UNITS.get(currency, 1):g} {'₸' if currency == 'KZT' else currency}"


def total_mocks(code: str) -> int:
    """Сколько моков начисляется за пакет вместе с бонусом."""
    return PACKAGES[code]["mocks"] + PACKAGES[code].get("bonus_mocks", 0)


def regular_price(code: str) -> int:
    return total_mocks(code) * BASE_PRICE


def price_for(
    code: str, has_paid_orders: bool, upgrade_until: datetime | None = None
) -> tuple[int, str | None]:
    """Цена для пользователя и какая акция сработала: "intro", "upgrade" или None.
    upgrade_until — до какого момента действует зачёт первого мока (None — не действует)."""
    if code == INTRO_PACKAGE and not has_paid_orders:
        return INTRO_PRICE, "intro"
    if code == UPGRADE_PACKAGE and upgrade_until is not None:
        return PACKAGES[code]["amount"] - UPGRADE_CREDIT, "upgrade"
    return PACKAGES[code]["amount"], None
