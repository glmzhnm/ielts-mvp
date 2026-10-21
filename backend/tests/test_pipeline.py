from app.providers.llm import MockLlm
from app.providers.stt import MockStt, SttRejected
from app.scoring.pipeline import AnswerInput, score_answers
from app.scoring.transcript import build_tokens


def _answers():
    out = []
    for part, n in ((1, 4), (2, 1), (3, 4)):
        for o in range(1, n + 1):
            out.append(
                AnswerInput(part=part, order=o, question=f"Q{part}.{o}", audio=b"x" * (100 * part + o))
            )
    out.append(AnswerInput(part=3, order=5, question="silent", audio=None))  # промолчал
    return out


def test_pipeline_with_mocks():
    res = score_answers(_answers(), stt=MockStt(), llm=MockLlm())
    assert set(res.bands) == {"fluency", "lexical", "grammar", "pronunciation"}
    assert all(0 <= b <= 9 and b * 2 == int(b * 2) for b in res.bands.values())
    rep = res.report
    assert rep["overall"] == res.overall
    assert len(rep["priorities"]) == 3
    assert rep["improved_answer"]["question"].startswith("Q")
    assert len(rep["answers"]) == 10
    assert rep["answers"][-1]["tokens"] == []
    assert rep["metrics"]["total_words"] > 0
    assert "cal=rules-v1" in res.model_version and "llm=mock" in res.model_version
    # Мок-расшифровки содержат «um» и паузы — они должны быть размечены
    toks = [t for a in rep["answers"] for t in a["tokens"]]
    assert any(t["t"] == "pause" for t in toks)
    assert any("filler" in t.get("flags", []) for t in toks)


def test_stt_skipped_when_cached():
    class Boom(MockStt):
        def transcribe(self, *a, **k):
            raise AssertionError("STT must not be called")

    a = AnswerInput(part=1, order=1, question="Q", audio=b"x", transcript="hi there", words=[
        {"word": "hi", "start": 0.0, "end": 0.3}, {"word": "there", "start": 0.4, "end": 0.8}])  # fmt: skip
    res = score_answers([a], stt=Boom(), llm=MockLlm())
    assert res.answers[0].transcript == "hi there"


def test_build_tokens_marks_grammar_and_pauses():
    words = [
        {"word": "People", "start": 0, "end": 0.3},
        {"word": "read", "start": 0.35, "end": 0.6},
        {"word": "less", "start": 0.65, "end": 0.9},
        {"word": "books,", "start": 0.95, "end": 1.3},
        {"word": "um", "start": 2.5, "end": 2.7},
    ]
    toks, errs = build_tokens(words, [{"fragment": "read less books", "correction": "read fewer books"},
                                      {"fragment": "not in text", "correction": "x"}])  # fmt: skip
    assert [t.get("err") for t in toks if t["t"] == "word"] == [None, 0, 0, 0, None]
    assert errs[0]["found"] and not errs[1]["found"]
    assert toks[4] == {"t": "pause", "sec": 1.2}
    assert "filler" in toks[5]["flags"]


class _RejectShort(MockStt):
    """Как OpenAI: слишком короткий файл → 400."""

    def transcribe(self, audio, filename, session_id=None):
        if len(audio) < 150:
            raise SttRejected("Audio file is too short")
        return super().transcribe(audio, filename, session_id)


def test_rejected_answer_counts_as_silent():
    res = score_answers(_answers(), stt=_RejectShort(), llm=MockLlm())
    by_q = {a.question: a for a in res.answers}
    assert by_q["Q1.1"].transcript == "" and by_q["Q1.1"].words == []  # 101 байт — отклонён
    assert by_q["Q2.1"].transcript  # остальные расшифрованы
    assert res.report["metrics"]["total_words"] > 0


def test_all_rejected_fails():
    import pytest

    class _RejectAll(MockStt):
        def transcribe(self, audio, filename, session_id=None):
            raise SttRejected("bad request")

    with pytest.raises(SttRejected):
        score_answers(_answers(), stt=_RejectAll(), llm=MockLlm())
