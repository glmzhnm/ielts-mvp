"""TTS-адаптер. Реализации: OpenAI TTS, Azure (голоса с британским/австралийским акцентом для Listening)
и мок (мок не синтезирует звук — фронт в dev озвучит текст сам)."""

import time
from dataclasses import dataclass
from xml.sax.saxutils import escape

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

    def synthesize(
        self, text: str, session_id: str | None = None, voice: str | None = None
    ) -> TtsAudio | None:
        """voice — голос провайдера вместо голоса по умолчанию (для разных говорящих в Listening)."""
        raise NotImplementedError


class MockTts(TtsProvider):
    name = "mock"
    cache_tag = "mock"

    def synthesize(
        self, text: str, session_id: str | None = None, voice: str | None = None
    ) -> TtsAudio | None:
        return None  # None = «аудио нет», фронт использует speechSynthesis браузера (только dev)


class OpenAiTts(TtsProvider):
    name = "openai"

    def __init__(self):
        s = get_settings()
        self.model, self.voice, self.key = s.openai_tts_model, s.openai_tts_voice, s.openai_api_key
        self.cache_tag = f"openai-{self.model}-{self.voice}"

    def synthesize(
        self, text: str, session_id: str | None = None, voice: str | None = None
    ) -> TtsAudio | None:
        r = httpx.post(
            "https://api.openai.com/v1/audio/speech",
            headers={"Authorization": f"Bearer {self.key}"},
            json={"model": self.model, "voice": voice or self.voice, "input": text, "response_format": "mp3"},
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


class AzureTts(TtsProvider):
    """Нейронные голоса Azure по REST. voice — имя голоса, например en-GB-RyanNeural."""

    name = "azure"
    cache_tag = "azure-mp3-24k"

    def __init__(self):
        s = get_settings()
        self.key, self.region = s.azure_speech_key, s.azure_speech_region

    def synthesize(
        self, text: str, session_id: str | None = None, voice: str | None = None
    ) -> TtsAudio | None:
        voice = voice or "en-GB-SoniaNeural"
        ssml = f"<speak version='1.0' xml:lang='{voice[:5]}'><voice name='{voice}'>{escape(text)}</voice></speak>"
        for attempt in range(3):
            r = httpx.post(
                f"https://{self.region}.tts.speech.microsoft.com/cognitiveservices/v1",
                headers={
                    "Ocp-Apim-Subscription-Key": self.key,
                    "Content-Type": "application/ssml+xml",
                    "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
                    "User-Agent": "speakmo",
                },
                content=ssml.encode(),
                timeout=30,
            )
            if r.status_code != 429 or attempt == 2:
                break
            time.sleep(2.0 * (attempt + 1))  # Azure ограничивает частоту запросов — подождём и повторим
        r.raise_for_status()
        usage.record(provider="azure", operation="tts", session_id=session_id, model=voice, characters=len(text),
                     cost_usd=pricing.azure_tts_cost(len(text)))  # fmt: skip
        return TtsAudio(data=r.content, mime="audio/mpeg", ext="mp3")


def get_tts() -> TtsProvider:
    s = get_settings()
    name = resolve("tts", s.tts_provider, "openai", bool(s.openai_api_key))
    return OpenAiTts() if name == "openai" else MockTts()


def get_voice_tts() -> TtsProvider:
    """TTS для Listening, где у каждого говорящего свой голос: Azure (акценты как на экзамене), иначе OpenAI, иначе мок."""
    s = get_settings()
    if s.azure_speech_key:
        return AzureTts()
    return get_tts()
