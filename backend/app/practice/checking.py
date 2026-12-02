"""Проверка ответов и перевод правильных ответов в балл.

Вписываемые ответы (gap) сравниваются без учёта регистра, лишних пробелов и знаков препинания.
В ключе можно указать необязательные слова в скобках: "(rooftop) hives" засчитывает и "hives", и "rooftop hives".
"""

import itertools
import re

from app.practice.content import question_numbers

# Примерные таблицы перевода (сырые баллы из 40 → band), как в открытых материалах IELTS.
# Точная таблица немного меняется от теста к тесту, поэтому на фронте балл подписан как примерный.
# Тексты General Training проще, поэтому на тот же балл там нужно больше верных ответов.
BAND_TABLES = {
    "listening": [(39, 9), (37, 8.5), (35, 8), (32, 7.5), (30, 7), (26, 6.5), (23, 6), (18, 5.5), (16, 5),
                  (13, 4.5), (10, 4), (8, 3.5), (6, 3), (4, 2.5), (2, 2), (1, 1)],
    "reading": [(39, 9), (37, 8.5), (35, 8), (33, 7.5), (30, 7), (27, 6.5), (23, 6), (19, 5.5), (15, 5),
                (13, 4.5), (10, 4), (8, 3.5), (6, 3), (4, 2.5), (2, 2), (1, 1)],
    "reading_general": [(40, 9), (39, 8.5), (37, 8), (36, 7.5), (34, 7), (32, 6.5), (30, 6), (27, 5.5), (23, 5),
                        (19, 4.5), (15, 4), (12, 3.5), (9, 3), (6, 2.5), (3, 2), (1, 1)],
}  # fmt: skip


def band(kind: str, correct: int, total: int, variant: str | None = None) -> float | None:
    """Балл только за полный тест из 40 вопросов: по одной части IELTS балл не считает."""
    if total != 40:
        return None
    general = kind == "reading" and variant == "general"
    table = BAND_TABLES["reading_general" if general else kind]
    for threshold, b in table:
        if correct >= threshold:
            return float(b)
    return 0.0


def normalize(s: str) -> str:
    s = s.lower().replace("’", "'").replace("‘", "'")
    s = re.sub(r"[^\w\s'-]", " ", s)  # точки, запятые, кавычки — не важны
    return " ".join(s.split())


def expand(answer: str) -> set[str]:
    """Все варианты ключа: необязательные части в скобках можно опустить."""
    parts = re.split(r"(\([^)]*\))", answer)
    options = [[p] if not p.startswith("(") else [p[1:-1], ""] for p in parts]
    return {normalize("".join(combo)) for combo in itertools.product(*options)}


def is_gap_correct(given: str, answers: list[str]) -> bool:
    g = normalize(given)
    return bool(g) and any(g in expand(a) for a in answers)


def check_question(group_type: str, q: dict, given) -> dict[int, bool]:
    """Номер вопроса → верно ли. В mcq_multi каждая верно выбранная буква — отдельный балл."""
    ns = question_numbers(q)
    if group_type == "mcq_multi":
        picked = {str(x).upper() for x in given} if isinstance(given, list) else set()
        if len(picked) > len(ns):
            picked = set()  # выбрали больше, чем просили, — как на экзамене, не засчитываем
        hits = len(picked & set(q["answer"]))
        return {n: i < hits for i, n in enumerate(ns)}
    if not isinstance(given, str):
        return {ns[0]: False}
    if group_type == "gap":
        return {ns[0]: is_gap_correct(given, q["answer"])}
    return {ns[0]: given.strip().upper() == str(q["answer"]).upper()}


def answer_display(group_type: str, q: dict) -> str:
    if group_type == "gap":
        return " / ".join(q["answer"])
    if group_type == "mcq_multi":
        return ", ".join(q["answer"])
    return str(q["answer"])


def grade_parts(parts: list[dict], answers: dict) -> tuple[list[dict], int, int]:
    """Разбор по частям для страницы результатов: (части с вопросами, верно, всего)."""
    correct = total = 0
    out = []
    for part in parts:
        groups = []
        for g in part["groups"]:
            qs = []
            for q in g["questions"]:
                ns = question_numbers(q)
                given = answers.get(str(ns[0]))
                res = check_question(g["type"], q, given)
                correct += sum(res.values())
                total += len(ns)
                qs.append({**q, "your": given, "result": {str(n): ok for n, ok in res.items()},
                           "answer_display": answer_display(g["type"], q)})  # fmt: skip
            groups.append({**g, "questions": qs})
        out.append({**part, "groups": groups})
    return out, correct, total
