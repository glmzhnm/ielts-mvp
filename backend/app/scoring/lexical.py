"""Лексические признаки: MTLD (разнообразие с поправкой на длину) и доля слов уровня B2+.

Источник уровней CEFR: CEFR-J Wordlist v1.5 (Tono Lab, TUFS; A1–B2) + Octanove Vocabulary Profile
C1/C2 v1.0 (CC BY-SA 4.0), репозиторий github.com/openlanguageprofiles/olp-en-cefrj. Файлы лежат
в app/data/. Коммерческое использование разрешено с цитированием (см. app/data/README.md).
"""

import csv
from functools import lru_cache
from pathlib import Path

from app.scoring.features import SINGLE_FILLERS

DATA = Path(__file__).resolve().parent.parent / "data"
LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"]
RANK = {lvl: i for i, lvl in enumerate(LEVELS)}

# Неправильные формы, которые не снимаются отрезанием суффиксов
IRREGULAR = {
    "was": "be", "were": "be", "is": "be", "are": "be", "am": "be", "been": "be", "being": "be",
    "went": "go", "gone": "go", "did": "do", "done": "do", "does": "do", "had": "have", "has": "have",
    "made": "make", "took": "take", "taken": "take", "got": "get", "gotten": "get", "saw": "see",
    "seen": "see", "came": "come", "thought": "think", "bought": "buy", "brought": "bring",
    "taught": "teach", "felt": "feel", "kept": "keep", "left": "leave", "met": "meet", "paid": "pay",
    "said": "say", "sold": "sell", "sent": "send", "spent": "spend", "told": "tell", "understood": "understand",
    "wrote": "write", "written": "write", "read": "read", "children": "child", "people": "person",
    "men": "man", "women": "woman", "better": "good", "best": "good", "worse": "bad", "worst": "bad",
    "began": "begin", "begun": "begin", "chose": "choose", "chosen": "choose", "grew": "grow",
    "grown": "grow", "knew": "know", "known": "know", "ran": "run", "spoke": "speak", "spoken": "speak",
}  # fmt: skip


@lru_cache
def cefr_dict() -> dict[str, str]:
    """слово -> самый низкий уровень CEFR среди его частей речи."""
    out: dict[str, str] = {}

    def add(head: str, level: str) -> None:
        level = level.strip().upper()
        if level not in RANK:
            return
        for variant in head.split("/"):
            w = variant.strip().lower()
            if w and (w not in out or RANK[level] < RANK[out[w]]):
                out[w] = level

    for fname in ("cefrj-vocabulary-profile-1.5.csv", "octanove-vocabulary-profile-c1c2-1.0.csv"):
        with open(DATA / fname, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                add(row["headword"], row["CEFR"])
    return out


def _candidates(w: str) -> list[str]:
    """Простейшая лемматизация: возможные базовые формы слова."""
    c = [w]
    if w in IRREGULAR:
        c.append(IRREGULAR[w])
    if w.endswith("'s"):
        c.append(w[:-2])
    for suf, rep in (("ies", "y"), ("ied", "y"), ("es", ""), ("s", ""), ("ed", ""), ("ed", "e"),
                     ("ing", ""), ("ing", "e"), ("er", ""), ("est", ""), ("ly", ""), ("ily", "y")):  # fmt: skip
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            base = w[: -len(suf)] + rep
            c.append(base)
            if len(base) > 3 and base[-1] == base[-2]:  # running -> runn -> run
                c.append(base[:-1])
    return c


def cefr_level(word: str) -> str | None:
    d = cefr_dict()
    for cand in _candidates(word):
        if cand in d:
            return d[cand]
    return None


def mtld(tokens: list[str], threshold: float = 0.72) -> float:
    """MTLD (McCarthy & Jarvis, 2010): средняя длина отрезка, на котором TTR не падает ниже порога.

    Считаем в обе стороны и усредняем. Для очень коротких текстов (< 10 слов) значение ненадёжно.
    """

    def one_pass(seq: list[str]) -> float:
        factors, types, count = 0.0, set(), 0
        for tok in seq:
            count += 1
            types.add(tok)
            if len(types) / count <= threshold:
                factors += 1
                types, count = set(), 0
        if count > 0:  # неполный хвостовой фактор
            ttr = len(types) / count
            factors += (1 - ttr) / (1 - threshold) if ttr < 1 else 0
        return len(seq) / factors if factors else float(len(seq))

    if not tokens:
        return 0.0
    return round((one_pass(tokens) + one_pass(tokens[::-1])) / 2, 1)


def lexical_features(tokens: list[str]) -> dict:
    content = [t for t in tokens if t not in SINGLE_FILLERS and not t.isdigit()]
    levels = {t: cefr_level(t) for t in set(content)}
    known = [t for t in content if levels.get(t)]
    advanced = [t for t in known if RANK[levels[t]] >= RANK["B2"]]
    by_level = {lvl: 0 for lvl in LEVELS}
    for t in known:
        by_level[levels[t]] += 1
    return {
        "tokens": len(content),
        "types": len(set(content)),
        "mtld": mtld(content),
        "b2plus_ratio": round(len(advanced) / len(known), 3) if known else 0.0,
        "b2plus_words": sorted(set(advanced)),
        "cefr_coverage": round(len(known) / len(content), 3)
        if content
        else 0.0,  # доля слов, найденных в списке
        "level_counts": by_level,
    }
