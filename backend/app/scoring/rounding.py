"""Округление баллов по правилам IELTS."""

from decimal import ROUND_FLOOR, Decimal


def round_half(x: float) -> float:
    """Балл критерия: к ближайшему 0.5, середина — вверх; в пределах 0–9."""
    d = (Decimal(str(x)) * 2 + Decimal("0.5")).to_integral_value(rounding=ROUND_FLOOR) / 2
    return float(min(max(d, Decimal(0)), Decimal(9)))


def ielts_overall(fluency: float, lexical: float, grammar: float, pronunciation: float) -> float:
    """Общий балл = среднее четырёх критериев с округлением IELTS:
    дробная часть < .25 -> вниз до целого; .25 ... < .75 -> .5; >= .75 -> вверх до целого.
    Т.е. 6.25 -> 6.5, 6.75 -> 7.0, 6.125 -> 6.0, 6.625 -> 6.5. Decimal — чтобы не ловить 6.2499999.
    """
    avg = (
        Decimal(str(fluency)) + Decimal(str(lexical)) + Decimal(str(grammar)) + Decimal(str(pronunciation))
    ) / 4
    whole = avg.to_integral_value(rounding=ROUND_FLOOR)
    frac = avg - whole
    if frac < Decimal("0.25"):
        res = whole
    elif frac < Decimal("0.75"):
        res = whole + Decimal("0.5")
    else:
        res = whole + 1
    return float(res)
