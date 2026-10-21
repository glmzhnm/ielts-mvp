"""STT-адаптер: текст + тайминги слов. Реализации: OpenAI Whisper API и мок.

Чтобы подключить локальный faster-whisper: написать класс с тем же методом transcribe(),
вернуть SttResult и добавить ветку в get_stt(). Остальной код от провайдера не зависит.
"""

import random
from dataclasses import dataclass, field

import httpx

from app import pricing
from app.config import get_settings
from app.providers.base import resolve
from app.services import usage


@dataclass
class Word:
    word: str
    start: float
    end: float


@dataclass
class SttResult:
    text: str
    words: list[Word]
    duration: float
    # Доп. сведения: средняя уверенность сегментов (avg_logprob) — грубый признак разборчивости речи
    meta: dict = field(default_factory=dict)

    def words_json(self) -> list[dict]:
        return [{"word": w.word, "start": round(w.start, 3), "end": round(w.end, 3)} for w in self.words]


class SttRejected(ValueError):
    """Провайдер отклонил конкретный файл (слишком короткий, битый, пустой) — это не сбой сервиса."""


class SttProvider:
    name = "base"

    def transcribe(self, audio: bytes, filename: str, session_id: str | None = None) -> SttResult:
        raise NotImplementedError


# Whisper склонен «чистить» речь: выкидывать um/uh и повторы. Подсказка-промпт с такими словами
# заметно повышает шанс, что он их оставит (известный приём из документации OpenAI).
FILLER_PROMPT = "Umm, let me think like, hmm... Okay, so, uh, I I think that, you know, it's like..."


class OpenAiWhisper(SttProvider):
    name = "openai"

    def __init__(self):
        s = get_settings()
        self.key, self.model = s.openai_api_key, s.openai_stt_model

    def transcribe(self, audio: bytes, filename: str, session_id: str | None = None) -> SttResult:
        r = httpx.post(
            "https://api.openai.com/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {self.key}"},
            data={
                "model": self.model,
                "language": "en",
                "response_format": "verbose_json",
                "timestamp_granularities[]": ["word", "segment"],
                "prompt": FILLER_PROMPT,
                "temperature": "0",
            },
            files={"file": (filename, audio)},
            timeout=120,
        )
        if r.status_code == 400:
            # Тело ответа — единственное место, где OpenAI пишет причину («Audio file is too short» и т.п.)
            raise SttRejected(f"openai stt 400 for {filename} ({len(audio)} bytes): {r.text[:500]}")
        r.raise_for_status()
        data = r.json()
        words = [Word(w["word"].strip(), float(w["start"]), float(w["end"])) for w in data.get("words", [])]
        segs = data.get("segments", [])
        meta = {
            "avg_logprob": (sum(s.get("avg_logprob", 0) for s in segs) / len(segs)) if segs else None,
            "no_speech_prob": max((s.get("no_speech_prob", 0) for s in segs), default=None),
        }
        duration = float(data.get("duration") or (words[-1].end if words else 0))
        usage.record(
            provider="openai",
            operation="stt",
            session_id=session_id,
            model=self.model,
            audio_sec=duration,
            cost_usd=pricing.stt_cost(self.model, duration),
        )
        return SttResult(text=data.get("text", "").strip(), words=words, duration=duration, meta=meta)


MOCK_TEXTS = [
    "Well, um, I think that reading is really important for me because it helps me to relax "
    "and, you know, learn new things. I usually read in the evening before I go to bed.",
    "Actually I am a student at the university and I study economics. It is quite interesting "
    "but sometimes, uh, it is difficult because we have a lot of homework every week.",
    "My hometown is Almaty, it's the biggest city in Kazakhstan. I like it because there are "
    "mountains near the city and the air is, um, more fresh than in other places.",
    "In my opinion people read less books nowadays because they spend too much time on their "
    "phones. However, I believe that e-books and audiobooks are becoming more popular.",
]


class MockStt(SttProvider):
    """Фейковая расшифровка с правдоподобными таймингами: ~2.3 слова/с и пара длинных пауз."""

    name = "mock"

    def transcribe(self, audio: bytes, filename: str, session_id: str | None = None) -> SttResult:
        rng = random.Random(len(audio))  # детерминированно для одного и того же файла
        text = rng.choice(MOCK_TEXTS)
        tokens = text.split()
        words, t = [], 0.4
        for i, tok in enumerate(tokens):
            dur = 0.18 + 0.04 * len(tok.strip(".,")) + rng.random() * 0.05
            words.append(Word(tok.strip(".,"), round(t, 3), round(t + dur, 3)))
            gap = 0.08
            if tok.endswith((".", ",")) and rng.random() < 0.6:
                gap = 0.6 + rng.random() * 0.9  # пауза на границе фразы
            t += dur + gap
            if i == len(tokens) // 2:
                t += 1.2  # одна длинная пауза в середине
        return SttResult(
            text=text, words=words, duration=round(t, 2), meta={"avg_logprob": -0.3, "mock": True}
        )


def get_stt() -> SttProvider:
    s = get_settings()
    name = resolve("stt", s.stt_provider, "openai", bool(s.openai_api_key))
    return OpenAiWhisper() if name == "openai" else MockStt()
