"""TTS-адаптер. Реализации: OpenAI TTS и мок (мок не синтезирует звук — фронт в dev озвучит текст сам)."""

from dataclasses import dataclass

import httpx

from app import pricing
from app.config import get_settings
from app.providers.base import resolve
from app.services import usage


@dataclass
class TtsAudio:
    data: bytes
    mime: str
    ext: str


class TtsProvider:
    name = "base"
    # Ключ кеша: при смене голоса/модели старые файлы не используются
    cache_tag = "base"

    def synthesize(self, text: str, session_id: str | None = None) -> TtsAudio | None:
        raise NotImplementedError


class MockTts(TtsProvider):
    name = "mock"
    cache_tag = "mock"

    def synthesize(self, text: str, session_id: str | None = None) -> TtsAudio | None:
        return None  # None = «аудио нет», фронт использует speechSynthesis браузера (только dev)


class OpenAiTts(TtsProvider):
    name = "openai"

    def __init__(self):
        s = get_settings()
        self.model, self.voice, self.key = s.openai_tts_model, s.openai_tts_voice, s.openai_api_key
        self.cache_tag = f"openai-{self.model}-{self.voice}"

    def synthesize(self, text: str, session_id: str | None = None) -> TtsAudio | None:
        r = httpx.post(
            "https://api.openai.com/v1/audio/speech",
            headers={"Authorization": f"Bearer {self.key}"},
            json={"model": self.model, "voice": self.voice, "input": text, "response_format": "mp3"},
            timeout=30,
        )
        r.raise_for_status()
        usage.record(
            provider="openai",
            operation="tts",
            session_id=session_id,
            model=self.model,
            characters=len(text),
            cost_usd=pricing.tts_cost(self.model, len(text)),
        )
        return TtsAudio(data=r.content, mime="audio/mpeg", ext="mp3")


def get_tts() -> TtsProvider:
    s = get_settings()
    name = resolve("tts", s.tts_provider, "openai", bool(s.openai_api_key))
    return OpenAiTts() if name == "openai" else MockTts()
