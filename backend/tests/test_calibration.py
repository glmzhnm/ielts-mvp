from app.scoring.calibration import RuleCalibratorV1, load_calibrator, pron_score_to_band


def feats(**kw):
    fl = {"wpm": 130, "pauses_1_per_min": 2, "fillers_per_100w": 3, "total_words": 900}
    fl.update(kw)
    return {"fluency": fl, "lexical": {"mtld": 60}, "grammar": {}, "pronunciation": kw.get("pron")}


LLM = {"fluency": 7.5, "lexical": 7.0, "grammar": 6.5, "pronunciation": 7.0}


def test_no_caps_for_good_speech():
    assert RuleCalibratorV1().calibrate(LLM, feats()) == LLM


def test_slow_speech_caps_fluency():
    out = RuleCalibratorV1().calibrate(LLM, feats(wpm=75))
    assert out["fluency"] == 5.5 and out["lexical"] == 7.0


def test_many_long_pauses_cap():
    assert RuleCalibratorV1().calibrate(LLM, feats(pauses_1_per_min=12))["fluency"] == 4.5


def test_too_little_speech_caps_everything():
    out = RuleCalibratorV1().calibrate(LLM, feats(total_words=50))
    assert max(out.values()) == 4.0


def test_azure_blend():
    f = feats()
    f["pronunciation"] = {"pron_score": 70}
    out = RuleCalibratorV1().calibrate(LLM, f)
    assert out["pronunciation"] == 6.5  # (7.0 + 6.0) / 2
    assert pron_score_to_band(96) == 9.0 and pron_score_to_band(10) == 4.0


def test_loader_falls_back_to_rules(monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "calibration_model_path", "/nonexistent.joblib")
    assert load_calibrator().version == "rules-v1"
