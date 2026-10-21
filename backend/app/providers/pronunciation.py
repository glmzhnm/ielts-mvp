"""Оценка произношения: Azure Speech Pronunciation Assessment (REST API для коротких аудио).

Как это работает:
- В качестве эталонного текста передаём расшифровку Whisper — то, что человек сказал (режим «scripted»
  по собственной речи). Azure оценивает, насколько точно произнесены эти слова, беглость и интонацию.
- REST для коротких аудио принимает до 60 с, поэтому длинные ответы (Part 2 — до 2 минут) режем по
  границам слов на куски ≤ 55 с (тайминги слов уже есть от Whisper).
- Аудио конвертируем в WAV PCM 16 кГц моно (требование API) через ffmpeg.

Формат результата для ответа:
  {"pron_score", "accuracy", "fluency", "prosody": 0-100, "word_count": int,
   "problem_words": [{"index": позиция в расшифровке, "word", "accuracy", "error_type"}]}
"""

import base64
import json
import logging
import time

import httpx

from app import pricing
from app.config import get_settings
from app.scoring.features import SINGLE_FILLERS, norm
from app.services import audio as audio_utils
from app.services import usage

log = logging.getLogger(__name__)

CHUNK_MAX_SEC = 55.0
PROBLEM_THRESHOLD = 60  # слово с точностью ниже — «стоит отработать»


class PronunciationProvider:
    name = "none"

    def assess(self, answer, session_id: str | None) -> dict | None:
        return None


def chunk_words(words: list[dict], max_sec: float = CHUNK_MAX_SEC) -> list[tuple[int, int, float, float]]:
    """Делит слова на куски не длиннее max_sec. Возвращает (i_from, i_to, t_start, t_end)."""
    chunks, i = [], 0
    while i < len(words):
        start = max(words[i]["start"] - 0.2, 0)
        j = i
        while j + 1 < len(words) and words[j + 1]["end"] - start <= max_sec:
            j += 1
        chunks.append((i, j + 1, start, words[j]["end"] + 0.3))
        i = j + 1
    return chunks


def parse_azure(resp: dict) -> tuple[dict, list[dict]]:
    """Достаёт общие баллы и список слов из ответа Azure (поддерживает обе формы ответа API)."""
    best = (resp.get("NBest") or [{}])[0]
    pa = best.get("PronunciationAssessment", best)  # новые версии API кладут баллы во вложенный объект
    scores = {
        "pron_score": pa.get("PronScore", 0.0),
        "accuracy": pa.get("AccuracyScore", 0.0),
        "fluency": pa.get("FluencyScore", 0.0),
        "prosody": pa.get("ProsodyScore", pa.get("PronScore", 0.0)),
    }
    words = []
    for w in best.get("Words", []):
        wpa = w.get("PronunciationAssessment", w)
        words.append(
            {
                "word": w.get("Word", ""),
                "accuracy": wpa.get("AccuracyScore", 100.0),
                "error_type": wpa.get("ErrorType", "None"),
            }
        )
    return scores, words


def merge_chunks(results: list[tuple[int, dict, list[dict]]], all_words: list[dict]) -> dict:
    """Сводит результаты кусков: средние баллы (вес — число слов), проблемные слова с индексами."""
    total = sum(len(ws) for _, _, ws in results) or 1
    agg = {
        k: round(sum(sc[k] * len(ws) for _, sc, ws in results) / total, 1)
        for k in ("pron_score", "accuracy", "fluency", "prosody")
    }
    problems = []
    for offset, _, ws in results:
        for k, w in enumerate(ws):
            idx = offset + k
            if idx >= len(all_words):
                break
            word = norm(all_words[idx]["word"])
            if word in SINGLE_FILLERS or len(word) < 3:
                continue
            if w["accuracy"] < PROBLEM_THRESHOLD or w["error_type"] == "Mispronunciation":
                problems.append({"index": idx, "word": all_words[idx]["word"].strip(".,!?"), "accuracy": w["accuracy"],
                                 "error_type": w["error_type"]})  # fmt: skip
    return {**agg, "word_count": total, "problem_words": problems}


class AzurePronunciation(PronunciationProvider):
    name = "azure"

    def __init__(self):
        s = get_settings()
        self.key, self.region = s.azure_speech_key, s.azure_speech_region

    def _call(self, wav: bytes, reference: str) -> dict:
        cfg = {
            "ReferenceText": reference,
            "GradingSystem": "HundredMark",
            "Granularity": "Word",
            "Dimension": "Comprehensive",
            "EnableMiscue": False,
            "EnableProsodyAssessment": True,
        }
        for attempt in range(4):
            r = httpx.post(
                f"https://{self.region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1",
                params={"language": "en-US", "format": "detailed"},
                headers={
                    "Ocp-Apim-Subscription-Key": self.key,
                    "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000",
                    "Pronunciation-Assessment": base64.b64encode(json.dumps(cfg).encode()).decode(),
                    "Accept": "application/json",
                },
                content=wav,
                timeout=60,
            )
            if r.status_code != 429 or attempt == 3:
                break
            # Лимит Azure на параллельные запросы (особенно F0): ждём и повторяем, иначе ответ останется без произношения
            try:
                wait = float(r.headers.get("Retry-After", ""))
            except ValueError:
                wait = 2.0 * (attempt + 1)
            time.sleep(min(wait, 10))
        r.raise_for_status()
        return r.json()

    def assess(self, answer, session_id: str | None) -> dict | None:
        words = [w for w in (answer.words or []) if norm(w["word"])]
        if not words or not answer.audio:
            return None
        ext = answer.filename.rsplit(".", 1)[-1] if "." in answer.filename else "webm"
        results, seconds = [], 0.0
        for i_from, i_to, t0, t1 in chunk_words(words):
            wav = audio_utils.to_wav16k(answer.audio, ext, start=t0, duration=t1 - t0)
            reference = " ".join(w["word"] for w in words[i_from:i_to])
            scores, ws = parse_azure(self._call(wav, reference))
            results.append((i_from, scores, ws))
            seconds += t1 - t0
        usage.record(provider="azure", operation="pronunciation", session_id=session_id, audio_sec=seconds,
                     cost_usd=pricing.azure_pron_cost(seconds))  # fmt: skip
        # Индексы — по «чистым» словам (без пустых токенов), так же нумерует слова scoring/transcript.py
        return merge_chunks(results, words)


def get_pronunciation() -> PronunciationProvider:
    s = get_settings()
    choice = s.pronunciation_provider
    if choice == "auto":
        choice = "azure" if s.azure_speech_key else "none"
    if choice == "azure":
        if not s.azure_speech_key:
            raise RuntimeError("pronunciation: azure selected but AZURE_SPEECH_KEY is empty")
        return AzurePronunciation()
    return PronunciationProvider()
