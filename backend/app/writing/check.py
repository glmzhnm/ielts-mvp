"""AI-проверка ответа Writing: один запрос к LLM → баллы по 4 критериям, ошибки, лексика, разбор абзацев,
улучшенная версия. Не знает про БД — её зовёт воркер (app.worker.check_writing)."""

from decimal import ROUND_FLOOR, Decimal

from pydantic import BaseModel, Field

from app.i18n import LLM_LANGUAGE
from app.providers.llm import get_llm
from app.scoring.rounding import round_half
from app.services import prompts
from app.writing import content

CRITERIA = ("task_response", "coherence", "lexical", "grammar")
ISSUE_CATEGORIES = ("grammar", "vocabulary", "spelling", "punctuation", "coherence", "style")
MODEL_VERSION = "writing-v1"


class WritingCriterion(BaseModel):
    band: float = Field(description="Band 0-9 in steps of 0.5")
    comment: str = Field(description="2-4 sentences in the requested feedback language, quoting the response")
    evidence: list[str] = Field(description="1-3 exact short quotes from the response")


class WritingIssue(BaseModel):
    fragment: str = Field(description="Exact fragment copied from the response, 3-12 words")
    correction: str = Field(description="Corrected fragment")
    category: str = Field(description="grammar | vocabulary | spelling | punctuation | coherence | style")
    explanation: str = Field(description="One sentence in the requested feedback language")


class VocabUpgrade(BaseModel):
    original: str = Field(description="Word or phrase copied exactly from the response")
    better: list[str] = Field(description="1-3 more precise or less common alternatives")


class ParagraphNote(BaseModel):
    paragraph: int = Field(description="Paragraph number, starting at 1")
    role: str = Field(description="introduction, overview, body, conclusion, opening, closing...")
    comment: str = Field(description="1-2 sentences in the requested feedback language")


class WritingFeedback(BaseModel):
    task_response: WritingCriterion
    coherence: WritingCriterion
    lexical: WritingCriterion
    grammar: WritingCriterion
    summary: str
    strengths: list[str]
    issues: list[WritingIssue]
    vocabulary: list[VocabUpgrade]
    paragraphs: list[ParagraphNote]
    improved: str = Field(description="The whole response rewritten about one band higher, in English")
    improved_band: float


def task_band(bands: list[float]) -> float:
    """Балл за задание: среднее 4 критериев с округлением вниз до 0.5 (6.75 → 6.5), как в Writing IELTS."""
    avg = sum(Decimal(str(b)) for b in bands) / len(bands)
    return float((avg * 2).to_integral_value(rounding=ROUND_FLOOR) / 2)


def locate(text: str, fragment: str, taken: list[tuple[int, int]]) -> tuple[int, int] | None:
    """Позиция фрагмента в тексте для подсветки: точное совпадение, иначе без учёта регистра; без пересечений."""
    for hay, needle in ((text, fragment), (text.lower(), fragment.lower())):
        start = hay.find(needle)
        while needle and start != -1:
            end = start + len(needle)
            if all(end <= a or start >= b for a, b in taken):
                return start, end
            start = hay.find(needle, start + 1)
    return None


def check_essay(*, task: str, prompt: str, visual: dict | None, essay: str, language: str | None) -> dict:
    words = content.count_words(essay)
    min_words = content.MIN_WORDS[task]
    length_note = f" — {min_words - words} words SHORT of the minimum" if words < min_words else ""
    lang = LLM_LANGUAGE.get(language or "ru", "Russian")
    llm = get_llm()
    fb = llm.complete(
        system="You are a certified IELTS Writing examiner. Reply only with JSON matching the schema.",
        user=prompts.load(
            "writing_check",
            descriptors=prompts.load("writing_descriptors"),
            task_name=content.TASK_NAMES[task],
            task=content.task_for_llm(task, prompt, visual),
            essay=essay.strip(),
            words=str(words),
            min_words=str(min_words),
            max_improved=str(min_words + 80),
            length_note=length_note,
            language=lang,
        ),
        schema=WritingFeedback,
        operation="llm_writing",
    )
    criteria = {}
    for name in CRITERIA:
        c = getattr(fb, name)
        criteria[name] = {"band": round_half(c.band), "comment": c.comment, "evidence": c.evidence[:3]}
    taken: list[tuple[int, int]] = []
    issues = []
    for i in fb.issues[:20]:
        pos = locate(essay, i.fragment.strip(), taken)
        if pos:
            taken.append(pos)
        issues.append({
            "fragment": i.fragment, "correction": i.correction,
            "category": i.category if i.category in ISSUE_CATEGORIES else "grammar",
            "explanation": i.explanation, "start": pos[0] if pos else None, "end": pos[1] if pos else None,
        })  # fmt: skip
    return {
        "bands": {k: v["band"] for k, v in criteria.items()},
        "overall": task_band([v["band"] for v in criteria.values()]),
        "words": words,
        "report": {
            "criteria": criteria,
            "summary": fb.summary,
            "strengths": fb.strengths[:3],
            "issues": issues,
            "vocabulary": [v.model_dump() for v in fb.vocabulary[:8] if v.original.strip() and v.better][:8],
            "paragraphs": [p.model_dump() for p in fb.paragraphs],
            "improved": fb.improved,
            "improved_band": round_half(fb.improved_band),
        },
        "model_version": f"{MODEL_VERSION}/{llm.name}:{llm.model_id()}",
    }
