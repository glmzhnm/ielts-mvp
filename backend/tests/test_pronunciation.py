from app.providers import pronunciation as P
from app.scoring.pipeline import AnswerInput


def words(n, step=1.0):
    return [{"word": f"word{i}", "start": i * step, "end": i * step + 0.6} for i in range(n)]


def test_chunking_limits_length():
    ch = P.chunk_words(words(130), max_sec=55)
    assert len(ch) == 3
    assert all(t1 - t0 <= 55 + 0.6 for _, _, t0, t1 in ch)
    assert ch[0][0] == 0 and ch[-1][1] == 130
    assert all(a[1] == b[0] for a, b in zip(ch, ch[1:], strict=False))  # без пропусков слов


AZ_NEW = {
    "RecognitionStatus": "Success",
    "NBest": [
        {
            "PronunciationAssessment": {
                "AccuracyScore": 80,
                "FluencyScore": 70,
                "PronScore": 75,
                "ProsodyScore": 65,
            },
            "Words": [
                {"Word": "i", "PronunciationAssessment": {"AccuracyScore": 95, "ErrorType": "None"}},
                {
                    "Word": "think",
                    "PronunciationAssessment": {"AccuracyScore": 40, "ErrorType": "Mispronunciation"},
                },
                {"Word": "um", "PronunciationAssessment": {"AccuracyScore": 20, "ErrorType": "None"}},
                {
                    "Word": "comfortable",
                    "PronunciationAssessment": {"AccuracyScore": 55, "ErrorType": "None"},
                },
            ],
        }
    ],
}
AZ_OLD = {
    "NBest": [
        {
            "AccuracyScore": 90,
            "FluencyScore": 85,
            "PronScore": 88,
            "Words": [{"Word": "hello", "AccuracyScore": 90}],
        }
    ]
}


def test_parse_both_shapes():
    sc, ws = P.parse_azure(AZ_NEW)
    assert sc["prosody"] == 65 and ws[1]["error_type"] == "Mispronunciation"
    sc2, ws2 = P.parse_azure(AZ_OLD)
    assert sc2["pron_score"] == 88 and sc2["prosody"] == 88 and ws2[0]["accuracy"] == 90


def test_assess_merges_and_flags_problem_words(monkeypatch):
    monkeypatch.setattr(P.get_settings(), "azure_speech_key", "k")
    prov = P.AzurePronunciation()
    monkeypatch.setattr(P.audio_utils, "to_wav16k", lambda *a, **k: b"wav")
    monkeypatch.setattr(prov, "_call", lambda wav, ref: AZ_NEW)
    ws = [{"word": w, "start": i, "end": i + 0.5} for i, w in enumerate(["I", "think", "um", "comfortable"])]
    res = prov.assess(AnswerInput(part=1, order=1, question="q", audio=b"x", words=ws), None)
    assert res["pron_score"] == 75 and res["word_count"] == 4
    probs = {p["word"]: p["index"] for p in res["problem_words"]}
    assert probs == {"think": 1, "comfortable": 3}  # «um» — паразит, «i» — короткое и точное


def test_auto_without_key_is_none(monkeypatch):
    monkeypatch.setattr(P.get_settings(), "azure_speech_key", "")
    monkeypatch.setattr(P.get_settings(), "pronunciation_provider", "auto")
    assert P.get_pronunciation().name == "none"
