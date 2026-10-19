"""Метрики точности оценки: MAE и Quadratic Weighted Kappa (QWK) между нашими баллами и разметкой людей.

QWK — стандартная метрика согласия оценщиков на порядковой шкале: 1 = полное согласие, 0 = как случайно,
расхождение на 2 бэнда штрафуется в 4 раза сильнее, чем на 1. Бэнды 0–9 с шагом 0.5 -> 19 категорий.
"""

N_CAT = 19  # 0, 0.5, ..., 9


def _cat(band: float) -> int:
    return max(0, min(N_CAT - 1, int(round(band * 2))))


def mae(a: list[float], b: list[float]) -> float | None:
    if not a:
        return None
    return round(sum(abs(x - y) for x, y in zip(a, b, strict=True)) / len(a), 3)


def qwk(a: list[float], b: list[float]) -> float | None:
    """None, если данных мало или у оценщиков нет разброса (знаменатель 0)."""
    n = len(a)
    if n < 2:
        return None
    ca, cb = [_cat(x) for x in a], [_cat(x) for x in b]
    observed = [[0] * N_CAT for _ in range(N_CAT)]
    for i, j in zip(ca, cb, strict=True):
        observed[i][j] += 1
    hist_a = [ca.count(k) for k in range(N_CAT)]
    hist_b = [cb.count(k) for k in range(N_CAT)]
    num = den = 0.0
    for i in range(N_CAT):
        for j in range(N_CAT):
            w = (i - j) ** 2 / (N_CAT - 1) ** 2
            num += w * observed[i][j]
            den += w * hist_a[i] * hist_b[j] / n
    if den == 0:
        return None
    return round(1 - num / den, 3)
