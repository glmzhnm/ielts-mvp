"""Пакеты моков: код -> (число моков, цена в тенге). Меняй здесь — фронт берёт список из API."""

PACKAGES: dict[str, dict] = {
    "mock1": {"mocks": 1, "amount_kzt": 990, "title": "1 мок"},
    "mock3": {"mocks": 3, "amount_kzt": 2490, "title": "3 мока"},
    "mock5": {"mocks": 5, "amount_kzt": 3490, "title": "5 моков"},
}

# Вступительная цена: пока у пользователя нет ни одного оплаченного заказа, пакет "1 мок" стоит 500 ₸
# (бесплатных моков нет: первый мок за 500 -> дальше обычная цена).
INTRO_PACKAGE = "mock1"
INTRO_PRICE_KZT = 500


def price_for(code: str, has_paid_orders: bool) -> int:
    if code == INTRO_PACKAGE and not has_paid_orders:
        return INTRO_PRICE_KZT
    return PACKAGES[code]["amount_kzt"]
