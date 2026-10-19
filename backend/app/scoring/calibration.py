"""Калибровка: поправка баллов LLM на основе измеренных признаков.

Интерфейс один — Calibrator.calibrate(llm_bands, features) -> bands, плюс version (пишется в
scores.model_version). Сейчас работает RuleCalibratorV1 (правила). Чтобы подставить обученную модель:
  1) обучи на парах (признаки + баллы LLM) -> human_ratings, сохрани через joblib словарь
     {"version": "lgbm-2026-11", "feature_names": [...], "models": {"fluency": est, ...}};
  2) укажи путь в CALIBRATION_MODEL_PATH. Остальной код менять не нужно.
"""

import logging
from typing import Protocol

from app.config import get_settings
from app.scoring.rounding import round_half

log = logging.getLogger(__name__)
CRITERIA = ("fluency", "lexical", "grammar", "pronunciation")


class Calibrator(Protocol):
    version: str

    def calibrate(self, llm_bands: dict[str, float], features: dict) -> dict[str, float]: ...


def flat_features(features: dict) -> dict[str, float]:
    """Плоский словарь числовых признаков мока — вход для обученной модели и для правил."""
    fl = features.get("fluency", {})
    lx = features.get("lexical", {})
    gr = features.get("grammar", {})
    pr = features.get("pronunciation") or {}
    return {
        "wpm": float(fl.get("wpm", 0)),
        "articulation_wpm": float(fl.get("articulation_wpm", 0)),
        "pauses_1_per_min": float(fl.get("pauses_1_per_min", 0)),
        "fillers_per_100w": float(fl.get("fillers_per_100w", 0)),
        "total_words": float(fl.get("total_words", 0)),
        "repetitions": float(fl.get("repetitions", 0)),
        "mtld": float(lx.get("mtld", 0)),
        "b2plus_ratio": float(lx.get("b2plus_ratio", 0)),
        "grammar_errors_per_100w": float(gr.get("errors_per_100w", 0)),
        "complex_structures": float(gr.get("complex_structures", 0)),
        "pron_score": float(pr.get("pron_score", -1)),  # -1 = нет данных Azure
    }


class RuleCalibratorV1:
    """Простые ограничения сверху поверх оценки LLM. Пороги — экспертные, их стоит пересмотреть,
    когда наберётся разметка human_ratings (страница метрик в админке покажет, помогают ли они)."""

    version = "rules-v1"

    def calibrate(self, llm_bands: dict[str, float], features: dict) -> dict[str, float]:
        f = flat_features(features)
        out = {k: float(llm_bands[k]) for k in CRITERIA}

        # Fluency: медленная речь и частые длинные паузы не совместимы с высоким баллом
        cap = 9.0
        wpm = f["wpm"]
        if wpm < 60:
            cap = min(cap, 4.5)
        elif wpm < 80:
            cap = min(cap, 5.5)
        elif wpm < 100:
            cap = min(cap, 6.5)
        if f["pauses_1_per_min"] > 10:
            cap = min(cap, 4.5)
        elif f["pauses_1_per_min"] > 6:
            cap = min(cap, 5.5)
        if f["fillers_per_100w"] > 12:
            cap = min(cap, 5.5)
        out["fluency"] = min(out["fluency"], cap)

        # Мало речи — мало доказательств уровня: ограничиваем все критерии
        if f["total_words"] < 80:
            out = {k: min(v, 4.0) for k, v in out.items()}
        elif f["total_words"] < 200:
            out = {k: min(v, 5.5) for k, v in out.items()}

        # Pronunciation: если есть Azure — смешиваем с его оценкой (0–100 -> бэнд)
        if f["pron_score"] >= 0:
            azure_band = pron_score_to_band(f["pron_score"])
            out["pronunciation"] = 0.5 * out["pronunciation"] + 0.5 * azure_band

        return {k: round_half(v) for k, v in out.items()}


def pron_score_to_band(score: float) -> float:
    """Грубое соответствие Azure PronScore (0–100) бэнду IELTS. Уточнить по human_ratings."""
    table = [
        (95, 9.0),
        (90, 8.0),
        (85, 7.5),
        (80, 7.0),
        (75, 6.5),
        (70, 6.0),
        (62, 5.5),
        (55, 5.0),
        (45, 4.5),
    ]
    for threshold, band in table:
        if score >= threshold:
            return band
    return 4.0


class SklearnCalibrator:
    """Обученная модель из файла. Каждому критерию — своя регрессия; вход: признаки + балл LLM."""

    def __init__(self, path: str):
        import joblib  # импорт только при использовании: библиотека не нужна, пока модели нет

        bundle = joblib.load(path)
        self.version = bundle["version"]
        self.feature_names: list[str] = bundle["feature_names"]
        self.models = bundle["models"]

    def calibrate(self, llm_bands: dict[str, float], features: dict) -> dict[str, float]:
        f = flat_features(features)
        out = {}
        for k in CRITERIA:
            row = [llm_bands[k] if name == f"llm_{k}" else f.get(name, 0.0) for name in self.feature_names]
            out[k] = round_half(float(self.models[k].predict([row])[0]))
        return out


def load_calibrator() -> Calibrator:
    path = get_settings().calibration_model_path
    if path:
        try:
            return SklearnCalibrator(path)
        except Exception:  # noqa: BLE001 — сломанный файл модели не должен ломать оценку
            log.exception("failed to load calibration model %s, falling back to rules", path)
    return RuleCalibratorV1()
