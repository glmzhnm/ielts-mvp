"""Pydantic-схемы ответов LLM. Модель обязана вернуть JSON ровно этой формы (structured outputs).

Ограничения вроде «ровно 3 приоритета» и «балл кратен 0.5» проверяем/исправляем в коде после ответа —
не все JSON Schema-ограничения поддерживаются structured outputs.
"""

from pydantic import BaseModel, Field


class GrammarError(BaseModel):
    fragment: str = Field(description="Exact fragment from the transcript containing the error, 2-8 words")
    correction: str = Field(description="Corrected version of the fragment")
    type: str = Field(
        description="Error type, e.g. tense, article, agreement, preposition, word_order, plural"
    )
    explanation_ru: str = Field(
        description="Short explanation of the rule in the requested feedback language"
    )


class AnswerLanguage(BaseModel):
    answer_index: int
    grammar_errors: list[GrammarError]
    complex_structures: list[str] = Field(
        description="Complex structures used: conditionals, relative clauses, etc."
    )
    idioms_collocations: list[str] = Field(
        description="Idiomatic expressions and good collocations actually used"
    )
    self_corrections: int = Field(description="Number of self-corrections / false starts")


class LanguageAnalysis(BaseModel):
    answers: list[AnswerLanguage]
    grammar_range_comment: str = Field(description="1-2 sentences in English on the range of grammar")


class CriterionScore(BaseModel):
    band: float = Field(description="Band 0-9 in steps of 0.5")
    justification_ru: str = Field(
        description="Justification in the requested feedback language, 2-4 sentences, quoting the candidate"
    )
    evidence: list[str] = Field(description="Short quotes from the transcript that support the band")


class MockScore(BaseModel):
    fluency: CriterionScore
    lexical: CriterionScore
    grammar: CriterionScore
    pronunciation: CriterionScore


class Example(BaseModel):
    quote: str = Field(description="What the candidate actually said")
    better: str = Field(description="A better way to say it")


class Priority(BaseModel):
    title: str = Field(description="Short title in the requested feedback language")
    explanation: str = Field(
        description="What to work on and how, in the requested feedback language, concrete"
    )
    examples: list[Example]


class ImprovedAnswer(BaseModel):
    answer_index: int
    improved: str = Field(description="Improved answer in English, one band higher than the candidate")
    target_band: float
    why_ru: str = Field(description="What exactly was improved, in the requested feedback language")


class Report(BaseModel):
    summary_ru: str = Field(description="2-3 sentence overall summary in the requested feedback language")
    priorities: list[Priority] = Field(description="Exactly 3 priorities")
    improved_answer: ImprovedAnswer


class Followup(BaseModel):
    question: str
