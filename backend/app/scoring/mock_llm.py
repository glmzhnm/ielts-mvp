"""Мок-ответы LLM для разработки без ключа Anthropic. Берёт данные из блока <data>…</data> промпта
и строит правдоподобный ответ эвристиками. Качество оценок — не цель, цель — рабочий пайплайн."""

import json
import re

# Ошибки, которые встречаются в мок-расшифровках (MockStt) — чтобы в отчёте было что подсветить
KNOWN_ERRORS = [
    (
        "read less books",
        "read fewer books",
        "agreement",
        "С исчисляемыми существительными — fewer, а не less.",
    ),
    ("more fresh", "fresher", "other", "Короткие прилагательные образуют сравнительную степень через -er."),
    ("I am agree", "I agree", "verb_form", "Agree — глагол, вспомогательный am не нужен."),
]


def _data(user: str) -> dict:
    m = re.search(r"<data>\s*(.*?)\s*</data>", user, re.S)
    return json.loads(m.group(1)) if m else {}


def _band(x: float) -> float:
    return max(1.0, min(9.0, round(x * 2) / 2))


def mock_response(schema_name: str, user: str) -> dict:
    d = _data(user)
    answers = d.get("answers", [])
    if schema_name == "LanguageAnalysis":
        out = []
        for a in answers:
            text = a.get("transcript", "")
            errs = [
                {"fragment": f, "correction": c, "type": t, "explanation_ru": e}
                for f, c, t, e in KNOWN_ERRORS
                if f.lower() in text.lower()
            ]
            structs = ["because-clause"] if "because" in text else []
            out.append(
                {
                    "answer_index": a["answer_index"],
                    "grammar_errors": errs,
                    "complex_structures": structs,
                    "idioms_collocations": [],
                    "self_corrections": 0,
                }
            )
        return {"answers": out, "grammar_range_comment": "Mostly simple sentences with some subordination."}

    if schema_name == "MockScore":
        s = d.get("summary", {})
        wpm = s.get("fluency", {}).get("wpm", 100)
        mtld = s.get("lexical", {}).get("mtld", 40)
        errors = sum(len(a.get("grammar_errors", [])) for a in d.get("grammar", {}).get("answers", []))
        quote = (answers[0].get("transcript", "") if answers else "")[:60]
        mk = lambda band, why: {"band": band, "justification_ru": why, "evidence": [quote] if quote else []}  # noqa: E731
        return {
            "fluency": mk(
                _band(3 + wpm / 40), f"Темп около {wpm:.0f} слов в минуту, есть паузы (мок-оценка)."
            ),
            "lexical": mk(_band(3 + mtld / 20), f"Лексическое разнообразие MTLD ≈ {mtld:.0f} (мок-оценка)."),
            "grammar": mk(_band(6.5 - errors * 0.5), f"Найдено ошибок: {errors} (мок-оценка)."),
            "pronunciation": mk(6.0, "Произношение не оценивалось по аудио (мок-оценка)."),
        }

    if schema_name == "Report":
        overall = d.get("bands", {}).get("overall", 6.0)
        first = next((a for a in answers if a.get("transcript")), {"answer_index": 0, "transcript": ""})
        quote = " ".join(first["transcript"].split()[:10])
        return {
            "summary_ru": "Это мок-отчёт: ключ Anthropic не задан. Структура совпадает с настоящим отчётом.",
            "priorities": [
                {
                    "title": "Меньше слов-паразитов",
                    "explanation": "Замени «um/uh» короткими связками: «Well, …», «Let me think…».",
                    "examples": [{"quote": quote, "better": "Well, " + quote}],
                },
                {
                    "title": "Развёрнутые ответы в Part 1",
                    "explanation": "Отвечай 2–3 предложениями: ответ + причина + пример.",
                    "examples": [{"quote": quote, "better": quote + ", mainly because…"}],
                },
                {
                    "title": "Точная грамматика сравнений",
                    "explanation": "Следи за формами сравнительной степени и fewer/less.",
                    "examples": [{"quote": "more fresh", "better": "fresher"}],
                },
            ],
            "improved_answer": {
                "answer_index": first["answer_index"],
                "improved": "Honestly, reading is a huge part of my life, mainly because it helps me unwind "
                "after a long day and broadens my horizons.",
                "target_band": min(9.0, overall + 1),
                "why_ru": "Добавлены точные коллокации (unwind, broaden horizons) и причина.",
            },
        }

    if schema_name == "WritingFeedback":
        return _mock_writing(user)
    if schema_name == "Followup":
        return {"question": "Why do you think that is?"}
    raise ValueError(f"no mock for {schema_name}")


def _mock_writing(user: str) -> dict:
    """Проверка Writing без ключа: балл от длины, «ошибки» — известные фрагменты и первое предложение."""
    m = re.search(r"<response>\s*(.*?)\s*</response>", user, re.S)
    essay = m.group(1) if m else ""
    words = essay.split()
    band = _band(4 + len(words) / 70)
    first = " ".join(words[:6])
    crit = lambda name: {  # noqa: E731
        "band": band, "comment": f"{name}: мок-оценка по длине текста ({len(words)} слов).",
        "evidence": [first] if first else [],
    }  # fmt: skip
    issues = [
        {"fragment": f, "correction": c, "category": "grammar", "explanation": e}
        for f, c, _, e in KNOWN_ERRORS
        if f.lower() in essay.lower()
    ]
    if first:
        issues.append({"fragment": first, "correction": first, "category": "style",
                       "explanation": "Мок: начни с перефразированного задания."})  # fmt: skip
    paragraphs = [p for p in re.split(r"\n\s*\n", essay) if p.strip()]
    return {
        "task_response": crit("Task"), "coherence": crit("Coherence"),
        "lexical": crit("Lexical"), "grammar": crit("Grammar"),
        "summary": "Это мок-проверка: ключ LLM не задан. Структура совпадает с настоящей.",
        "strengths": ["Текст по теме", "Есть абзацы"],
        "issues": issues,
        "vocabulary": [{"original": "good", "better": ["beneficial", "valuable"]}] if " good " in f" {essay} " else [],
        "paragraphs": [
            {"paragraph": i + 1, "role": "body", "comment": "Мок-комментарий к абзацу."} for i in range(len(paragraphs))
        ],
        "improved": essay,
        "improved_band": min(9.0, band + 1),
    }  # fmt: skip
