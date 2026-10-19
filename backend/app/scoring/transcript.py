"""Размеченная расшифровка для отчёта: слова + паузы + пометки (паразит, грамматика, произношение).

Формат токена: {"t": "word", "text": "...", "flags": ["filler"|"pron"], "err": 0, "pron": 63}
              {"t": "pause", "sec": 1.4}
Фронт просто рисует токены по порядку — вся логика разметки здесь.
"""

from app.scoring.features import filler_positions, norm

PAUSE_MIN = 0.5


def _find_fragment(toks: list[str], fragment: str, used: set[int]) -> tuple[int, int] | None:
    """Ищем фрагмент из ответа LLM в токенах расшифровки (без учёта регистра и пунктуации)."""
    frag = [t for t in (norm(x) for x in fragment.split()) if t]
    if not frag:
        return None
    n = len(frag)
    for i in range(len(toks) - n + 1):
        if toks[i : i + n] == frag and not (set(range(i, i + n)) & used):
            return i, i + n
    return None


def build_tokens(words: list[dict], grammar_errors: list[dict], pron_words: dict[int, float] | None = None) -> tuple[
    list[dict], list[dict]
]:  # fmt: skip
    """Возвращает (токены, ошибки грамматики с флагом found — нашлась ли в тексте)."""
    clean = [w for w in words if norm(w["word"])]
    toks = [norm(w["word"]) for w in clean]
    fillers = set()
    for i in filler_positions(toks):
        fillers.add(i)
        if toks[i] in ("you", "i", "sort") and i + 1 < len(toks):
            fillers.add(i + 1)  # многословный паразит: you know / i mean / sort of
    err_at: dict[int, int] = {}
    used: set[int] = set()
    errors_out = []
    for idx, e in enumerate(grammar_errors):
        span = _find_fragment(toks, e.get("fragment", ""), used)
        errors_out.append({**e, "id": idx, "found": span is not None})
        if span:
            for j in range(*span):
                err_at[j] = idx
                used.add(j)
    out: list[dict] = []
    for i, w in enumerate(clean):
        if i > 0:
            gap = w["start"] - clean[i - 1]["end"]
            if gap > PAUSE_MIN:
                out.append({"t": "pause", "sec": round(gap, 1)})
        tok: dict = {"t": "word", "text": w["word"].strip(), "flags": []}
        if i in fillers:
            tok["flags"].append("filler")
        if i in err_at:
            tok["err"] = err_at[i]
        if pron_words and i in pron_words:
            tok["flags"].append("pron")
            tok["pron"] = round(pron_words[i])
        out.append(tok)
    return out, errors_out
