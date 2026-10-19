"""Признаки беглости из таймингов слов. Чистые функции — легко тестировать и менять.

Нюанс: Whisper иногда «растягивает» слова на паузу (конец слова = начало следующего), поэтому
паузы по его таймингам — нижняя оценка реальных. Для MVP этого хватает; точнее даст Azure (этап 5).
"""

import re
from dataclasses import asdict, dataclass

# Ожидаемая длина ответа (сек) по частям — для признака «ответ слишком короткий»
EXPECTED_SEC = {1: 25.0, 2: 110.0, 3: 45.0}

SINGLE_FILLERS = {"um", "umm", "uh", "uhh", "er", "erm", "ah", "eh", "hmm", "mm", "mhm"}
MULTI_FILLERS = [("you", "know"), ("i", "mean"), ("sort", "of")]
# "like" — паразит, только если не после глаголов/частиц, где он смысловой ("I like", "would like")
LIKE_MEANINGFUL_BEFORE = {
    "i", "you", "we", "they", "would", "don't", "dont", "didn't", "do", "does", "really", "also",
    "feel", "looks", "look", "looked", "something", "anything", "nothing", "more", "much", "just",
    "is", "was", "are", "were", "be", "not", "people", "he", "she", "it", "kids", "children",
}  # fmt: skip

_WORD_RE = re.compile(r"[a-z0-9']+")


def norm(word: str) -> str:
    """Нормализация слова для подсчётов: нижний регистр, без пунктуации."""
    m = _WORD_RE.findall(word.lower().replace("’", "'"))
    return "".join(m)


def tokens_of(words: list[dict]) -> list[str]:
    return [t for t in (norm(w["word"]) for w in words) if t]


def filler_positions(toks: list[str]) -> list[int]:
    """Индексы токенов-паразитов (для многословных — индекс первого слова)."""
    out: list[int] = []
    i = 0
    while i < len(toks):
        t = toks[i]
        if t in SINGLE_FILLERS:
            out.append(i)
        elif t == "like" and (i == 0 or toks[i - 1] not in LIKE_MEANINGFUL_BEFORE):
            out.append(i)
        else:
            for a, b in MULTI_FILLERS:
                if t == a and i + 1 < len(toks) and toks[i + 1] == b:
                    out.append(i)
                    i += 1
                    break
        i += 1
    return out


def count_repetitions(toks: list[str]) -> int:
    """Немедленные повторы 1–3 слов: "I I think", "the main the main reason". Паразиты не считаем."""
    content = [t for t in toks if t not in SINGLE_FILLERS]
    count, i = 0, 0
    while i < len(content):
        for n in (3, 2, 1):
            if i + 2 * n <= len(content) and content[i : i + n] == content[i + n : i + 2 * n]:
                count += 1
                i += n  # пропускаем повтор, чтобы "I I I" считалось за 2 повтора, а не 3
                break
        else:
            i += 1
    return count


@dataclass
class FluencyFeatures:
    words: int
    speaking_span_sec: float  # от первого до последнего слова
    phonation_sec: float  # сумма длительностей слов
    wpm: float  # слов в минуту с паузами (по span)
    articulation_wpm: float  # слов в минуту без пауз
    pauses_05: int  # паузы > 0.5 с
    pauses_05_mean: float
    pauses_1: int  # паузы > 1 с
    pauses_1_mean: float
    longest_pause: float
    start_latency: float  # сколько молчал до первого слова
    fillers: int
    filler_words: list[str]
    repetitions: int
    length_ratio: float  # span / ожидаемая длина для части

    def as_dict(self) -> dict:
        return asdict(self)


def fluency_features(words: list[dict], part: int, duration: float | None = None) -> FluencyFeatures:
    toks = tokens_of(words)
    clean = [w for w in words if norm(w["word"])]
    if not clean:
        return FluencyFeatures(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, float(duration or 0), 0, [], 0, 0)
    span = max(clean[-1]["end"] - clean[0]["start"], 0.01)
    phonation = max(sum(max(w["end"] - w["start"], 0) for w in clean), 0.01)
    gaps = [max(b["start"] - a["end"], 0) for a, b in zip(clean, clean[1:], strict=False)]
    p05 = [g for g in gaps if g > 0.5]
    p1 = [g for g in gaps if g > 1.0]
    fpos = filler_positions(toks)
    return FluencyFeatures(
        words=len(toks),
        speaking_span_sec=round(span, 2),
        phonation_sec=round(phonation, 2),
        wpm=round(len(toks) / span * 60, 1),
        articulation_wpm=round(len(toks) / phonation * 60, 1),
        pauses_05=len(p05),
        pauses_05_mean=round(sum(p05) / len(p05), 2) if p05 else 0.0,
        pauses_1=len(p1),
        pauses_1_mean=round(sum(p1) / len(p1), 2) if p1 else 0.0,
        longest_pause=round(max(gaps, default=0), 2),
        start_latency=round(clean[0]["start"], 2),
        fillers=len(fpos),
        filler_words=[toks[i] for i in fpos],
        repetitions=count_repetitions(toks),
        length_ratio=round(span / EXPECTED_SEC.get(part, 30.0), 2),
    )


def aggregate_fluency(per_answer: list[FluencyFeatures]) -> dict:
    """Сводка по всему моку: взвешиваем по времени речи, а не простым средним по ответам."""
    words = sum(f.words for f in per_answer)
    span = sum(f.speaking_span_sec for f in per_answer)
    phon = sum(f.phonation_sec for f in per_answer)
    p05 = sum(f.pauses_05 for f in per_answer)
    p1 = sum(f.pauses_1 for f in per_answer)
    fillers = sum(f.fillers for f in per_answer)
    minutes = span / 60 if span else 0
    p05_total = sum(f.pauses_05 * f.pauses_05_mean for f in per_answer)
    return {
        "total_words": words,
        "speaking_minutes": round(minutes, 2),
        "wpm": round(words / minutes, 1) if minutes else 0.0,
        "articulation_wpm": round(words / (phon / 60), 1) if phon else 0.0,
        "pauses_05": p05,
        "pauses_05_mean": round(p05_total / p05, 2) if p05 else 0.0,
        "pauses_1": p1,
        "pauses_1_per_min": round(p1 / minutes, 2) if minutes else 0.0,
        "fillers": fillers,
        "fillers_per_100w": round(fillers / words * 100, 1) if words else 0.0,
        "repetitions": sum(f.repetitions for f in per_answer),
        "short_answers": sum(1 for f in per_answer if f.length_ratio < 0.4),
    }
