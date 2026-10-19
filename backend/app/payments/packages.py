"""Пакеты моков: код -> (число моков, цена в тенге). Меняй здесь — фронт берёт список из API."""

PACKAGES: dict[str, dict] = {
    "mock1": {"mocks": 1, "amount_kzt": 2990, "title": "1 мок"},
    "mock3": {"mocks": 3, "amount_kzt": 7490, "title": "3 мока"},
    "mock5": {"mocks": 5, "amount_kzt": 10990, "title": "5 моков"},
}
