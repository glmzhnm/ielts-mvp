"""Пайплайн оценки мока. Не знает про БД: на входе ответы (аудио/расшифровки), на выходе баллы и отчёт.
Так его можно гонять из воркера, из скрипта на папке wav-файлов и из тестов.

Шаги (номера — как в ТЗ):
 1. STT с таймингами слов (параллельно по ответам; уже расшифрованные ответы не трогаем)
 2-3. признаки беглости и лексики
 4. LLM: грамматические ошибки, сложные конструкции, идиомы (один вызов на весь мок)
 (5-й этап: Azure Pronunciation Assessment — если провайдер подключён)
 5. LLM: баллы по 4 критериям по дескрипторам
 6. калибровка правилами / обученной моделью
 7. общий балл по правилам IELTS
 8. LLM: отчёт с рекомендациями на языке пользователя (language: ru/kk/en)
"""

import json
import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from app.i18n import LLM_LANGUAGE
from app.providers.llm import LlmProvider, get_llm
from app.providers.pronunciation import PronunciationProvider, get_pronunciation
from app.providers.stt import SttProvider, SttRejected, get_stt
from app.scoring import features as F
from app.scoring.calibration import CRITERIA, Calibrator, load_calibrator
from app.scoring.lexical import lexical_features
from app.scoring.rounding import ielts_overall, round_half
from app.scoring.schemas import LanguageAnalysis, MockScore, Report
from app.scoring.transcript import build_tokens
from app.services import prompts

log = logging.getLogger(__name__)
PIPELINE_VERSION = "pipeline-v1"


@dataclass
class AnswerInput:
    part: int
    order: int
    question: str
    audio: bytes | None = None
    filename: str = "answer.webm"
    duration: float | None = None
    answer_id: int | None = None
    # Если STT уже был (follow-up в Part 3 расшифровывается сразу) — не платим второй раз
    transcript: str | None = None
    words: list[dict] | None = None
    stt_meta: dict | None = None
    pron: dict | None = None  # результат произношения (этап 5)


@dataclass
class ScoringResult:
    bands: dict[str, float]
    overall: float
    features: dict
    llm_raw: dict
    report: dict
    model_version: str
    answers: list[AnswerInput] = field(default_factory=list)


def _stt_all(answers: list[AnswerInput], stt: SttProvider, session_id: str | None) -> None:
    todo = [a for a in answers if a.words is None and a.audio]

    rejected: list[SttRejected] = []

    def run(a: AnswerInput):
        try:
            r = stt.transcribe(a.audio, a.filename, session_id=session_id)
        except SttRejected as e:
            # Один битый/слишком короткий ответ (нажали «далее» сразу) не должен валить весь мок —
            # считаем его пустым, как если бы человек промолчал
            log.warning("stt rejected answer %s-%s: %s", a.part, a.order, e)
            rejected.append(e)
            return
        a.transcript, a.words, a.stt_meta = r.text, r.words_json(), r.meta
        a.duration = a.duration or r.duration

    with ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(run, todo))
    if todo and len(rejected) == len(todo):
        raise rejected[0]  # отклонено всё — это проблема запроса/формата, а не ответов; оценивать нечего
    for a in answers:  # пустые ответы (человек промолчал)
        if a.words is None:
            a.transcript, a.words, a.stt_meta = "", [], {}


def _pron_all(answers: list[AnswerInput], pron: PronunciationProvider, session_id: str | None) -> None:
    if pron.name == "none":
        return

    def run(a: AnswerInput):
        if a.pron is None and a.audio and a.words:
            try:
                a.pron = pron.assess(a, session_id)
            except Exception:  # noqa: BLE001 — без произношения оценка всё равно возможна
                log.exception("pronunciation failed for %s-%s", a.part, a.order)

    with ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(run, answers))


def aggregate_pron(answers: list[AnswerInput]) -> dict | None:
    """Сводка произношения по моку: средние баллы, взвешенные по числу слов, и худшие слова."""
    items = [a.pron for a in answers if a.pron]
    if not items:
        return None
    total = sum(p["word_count"] for p in items) or 1

    def w(key: str) -> float:
        return round(sum(p[key] * p["word_count"] for p in items) / total, 1)

    problem = sorted((pw for p in items for pw in p["problem_words"]), key=lambda x: x["accuracy"])
    seen, uniq = set(), []
    for pw in problem:
        if pw["word"].lower() not in seen:
            seen.add(pw["word"].lower())
            uniq.append(pw)
    return {
        "pron_score": w("pron_score"),
        "accuracy": w("accuracy"),
        "fluency": w("fluency"),
        "prosody": w("prosody"),
        "problem_words": uniq[:15],
    }


def score_answers(
    answers: list[AnswerInput],
    *,
    session_id: str | None = None,
    stt: SttProvider | None = None,
    llm: LlmProvider | None = None,
    calibrator: Calibrator | None = None,
    pron: PronunciationProvider | None = None,
    language: str | None = None,
) -> ScoringResult:
    stt = stt or get_stt()
    llm = llm or get_llm()
    calibrator = calibrator or load_calibrator()
    pron = pron or get_pronunciation()
    answers = sorted(answers, key=lambda a: (a.part, a.order))
    # Язык пояснений в отчёте; цитаты и примеры остаются английскими
    lang_name = LLM_LANGUAGE.get(language or "ru", "Russian")

    # 1. STT; произношение (этап 5) использует расшифровку как эталонный текст, поэтому после STT
    _stt_all(answers, stt, session_id)
    _pron_all(answers, pron, session_id)

    # 2-3. Признаки
    per_fl = [F.fluency_features(a.words or [], a.part, a.duration) for a in answers]
    per_lx = [lexical_features(F.tokens_of(a.words or [])) for a in answers]
    all_tokens = [t for a in answers for t in F.tokens_of(a.words or [])]
    fluency_sum = F.aggregate_fluency(per_fl)
    lexical_sum = lexical_features(all_tokens)
    pron_sum = aggregate_pron(answers)

    answers_data = [
        {
            "answer_index": i,
            "part": a.part,
            "question": a.question,
            "transcript": a.transcript or "",
            "fluency": {k: v for k, v in per_fl[i].as_dict().items() if k != "filler_words"},
            "lexical": {k: per_lx[i][k] for k in ("mtld", "b2plus_ratio")},
        }
        for i, a in enumerate(answers)
    ]
    system = prompts.load("system_examiner")

    # 4. Грамматика и лексика по всему моку одним вызовом
    lang: LanguageAnalysis = llm.complete(
        system=system,
        user=prompts.load(
            "language_analysis",
            language=lang_name,
            data=json.dumps({"answers": answers_data}, ensure_ascii=False),
        ),
        schema=LanguageAnalysis,
        operation="llm_language",
        session_id=session_id,
    )
    lang_by_idx = {x.answer_index: x for x in lang.answers}
    n_errors = sum(len(x.grammar_errors) for x in lang.answers)
    n_struct = sum(len(x.complex_structures) for x in lang.answers)
    grammar_sum = {
        "errors": n_errors,
        "errors_per_100w": round(n_errors / fluency_sum["total_words"] * 100, 2)
        if fluency_sum["total_words"]
        else 0,
        "complex_structures": n_struct,
        "self_corrections": sum(x.self_corrections for x in lang.answers),
    }
    features = {
        "fluency": fluency_sum,
        "lexical": lexical_sum,
        "grammar": grammar_sum,
        "pronunciation": pron_sum,
    }

    # 5. Баллы LLM по дескрипторам
    pron_note = (
        f"Azure pronunciation assessment (0-100): {json.dumps(pron_sum, ensure_ascii=False)}"
        if pron_sum
        else "no acoustic pronunciation assessment is available; estimate pronunciation conservatively from "
        "intelligibility signals (ASR confidence avg_logprob per answer, recognisability of words) and "
        "do not go above the other criteria without evidence."
    )
    score_data = {
        "answers": [
            {**answers_data[i], "asr_avg_logprob": (a.stt_meta or {}).get("avg_logprob")}
            for i, a in enumerate(answers)
        ],
        "summary": {"fluency": fluency_sum, "lexical": {k: lexical_sum[k] for k in ("mtld", "b2plus_ratio")}},
        "grammar": lang.model_dump(),
    }
    llm_score: MockScore = llm.complete(
        system=system,
        user=prompts.load(
            "score_mock",
            language=lang_name,
            descriptors=prompts.descriptors(),
            pronunciation_note=pron_note,
            data=json.dumps(score_data, ensure_ascii=False),
        ),
        schema=MockScore,
        operation="llm_score",
        session_id=session_id,
    )
    llm_bands = {k: round_half(getattr(llm_score, k).band) for k in CRITERIA}

    # 6-7. Калибровка и общий балл
    bands = calibrator.calibrate(llm_bands, features)
    overall = ielts_overall(*(bands[k] for k in CRITERIA))

    # 8. Отчёт
    report_llm: Report = llm.complete(
        system=system,
        user=prompts.load(
            "report",
            language=lang_name,
            data=json.dumps(
                {
                    "bands": {**bands, "overall": overall},
                    "answers": [
                        {k: d[k] for k in ("answer_index", "part", "question", "transcript")}
                        for d in answers_data
                    ],
                    "grammar": lang.model_dump(),
                    "metrics": {"fluency": fluency_sum, "lexical": score_data["summary"]["lexical"]},
                    "pronunciation": pron_sum,
                },
                ensure_ascii=False,
            ),
        ),
        schema=Report,
        operation="llm_report",
        session_id=session_id,
    )

    report = build_report(answers, per_fl, lang_by_idx, llm_score, report_llm, bands, overall, features)
    return ScoringResult(
        bands=bands,
        overall=overall,
        features={**features, "per_answer": [{"fluency": f.as_dict(), "lexical": lx} for f, lx in zip(per_fl, per_lx, strict=True)]},
        llm_raw={"language": lang.model_dump(), "score": llm_score.model_dump(), "report": report_llm.model_dump(),
                 "llm_bands": llm_bands},
        report=report,
        model_version=f"{PIPELINE_VERSION}|llm={llm.model_id()}|cal={calibrator.version}|stt={stt.name}|pron={pron.name}",
        answers=answers,
    )  # fmt: skip


def build_report(answers, per_fl, lang_by_idx, llm_score, report_llm, bands, overall, features) -> dict:
    """report_json — всё, что нужно странице отчёта, в готовом виде."""
    out_answers = []
    for i, a in enumerate(answers):
        la = lang_by_idx.get(i)
        errs = [e.model_dump() for e in la.grammar_errors] if la else []
        pron_idx = {pw["index"]: pw["accuracy"] for pw in (a.pron or {}).get("problem_words", [])}
        tokens, errs_marked = build_tokens(a.words or [], errs, pron_idx)
        fl = per_fl[i]
        out_answers.append(
            {
                "answer_id": a.answer_id,
                "part": a.part,
                "order": a.order,
                "question": a.question,
                "duration_sec": a.duration,
                "tokens": tokens,
                "grammar_errors": errs_marked,
                "metrics": {
                    "wpm": fl.wpm,
                    "pauses_05": fl.pauses_05,
                    "fillers": fl.fillers,
                    "words": fl.words,
                },
            }
        )
    priorities = [p.model_dump() for p in report_llm.priorities][:3]
    imp = report_llm.improved_answer.model_dump()
    if 0 <= imp["answer_index"] < len(answers):
        src = answers[imp["answer_index"]]
        imp["question"] = src.question
        imp["original"] = src.transcript
    imp["target_band"] = min(9.0, round_half(imp["target_band"]))
    fl = features["fluency"]
    return {
        "overall": overall,
        "criteria": {
            k: {
                "band": bands[k],
                "justification": getattr(llm_score, k).justification_ru,
                "evidence": getattr(llm_score, k).evidence,
            }
            for k in CRITERIA
        },  # fmt: skip
        "summary": report_llm.summary_ru,
        "priorities": priorities,
        "improved_answer": imp,
        "metrics": {
            "wpm": fl["wpm"],
            "articulation_wpm": fl["articulation_wpm"],
            "pauses_05": fl["pauses_05"],
            "pauses_05_mean": fl["pauses_05_mean"],
            "pauses_1": fl["pauses_1"],
            "fillers": fl["fillers"],
            "fillers_per_100w": fl["fillers_per_100w"],
            "total_words": fl["total_words"],
            "mtld": features["lexical"]["mtld"],
            "b2plus_ratio": features["lexical"]["b2plus_ratio"],
        },
        "pronunciation": features["pronunciation"],
        "answers": out_answers,
    }
