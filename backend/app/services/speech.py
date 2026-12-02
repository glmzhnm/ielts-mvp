"""Озвучка реплик экзаменатора с кешем в S3.

Один и тот же текст озвучивается один раз: ключ = хеш(провайдер+голос+текст). Для вопросов из банка
ключ дополнительно запоминается в questions.audio_key.
"""

import hashlib
import json
import logging
from functools import lru_cache

from app.config import get_settings
from app.providers.tts import get_tts
from app.services import storage

log = logging.getLogger(__name__)


@lru_cache
def examiner_script() -> dict:
    path = get_settings().seed_dir / "examiner_script.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _cache_key(tag: str, text: str, ext: str = "mp3") -> str:
    h = hashlib.sha256(f"{tag}|{text}".encode()).hexdigest()[:40]
    return f"tts/{h}.{ext}"


def ensure_audio(text: str, session_id: str | None = None) -> str | None:
    """Возвращает S3-ключ озвучки (синтезирует при первом обращении) или None для мок-TTS."""
    tts = get_tts()
    if tts.name == "mock":
        return None
    key = _cache_key(tts.cache_tag, text)
    if storage.exists(key):
        return key
    audio = tts.synthesize(text, session_id=session_id)
    if audio is None:
        return None
    storage.put_bytes(key, audio.data, audio.mime)
    return key


def voice_item(text: str, voices: dict[str, str]) -> dict:
    """Реплика Listening голосом конкретного говорящего. voices — {"azure": "en-GB-RyanNeural", "openai": "onyx"}.
    Azure не ответил — пробуем OpenAI, чтобы тест не ломался; без ключей — текст (озвучит браузер в dev)."""
    from app.providers.tts import get_tts, get_voice_tts

    providers = [get_voice_tts()]
    if providers[0].name == "azure":
        providers.append(get_tts())
    for tts in providers:
        if tts.name == "mock":
            break
        voice = voices.get(tts.name)
        key = _cache_key(f"{tts.cache_tag}-{voice}", text)
        try:
            if not storage.exists(key):
                audio = tts.synthesize(text, voice=voice)
                if audio is None:
                    break
                storage.put_bytes(key, audio.data, audio.mime)
            return {"url": storage.presigned_url(key)}
        except Exception:  # noqa: BLE001
            log.exception("voice TTS failed (%s)", tts.name)
    if get_settings().is_prod:
        raise RuntimeError("listening audio unavailable")
    return {"url": None, "text": text}


def speech_item(text: str, session_id: str | None = None) -> dict:
    """Элемент для фронта: ссылка на аудио, а текст — только если аудио нет (мок в dev).

    В реальном режиме текст вопроса на клиент не отправляем — как на экзамене, вопрос только на слух.
    """
    try:
        key = ensure_audio(text, session_id)
    except Exception:  # noqa: BLE001
        log.exception("TTS failed")
        key = None
        if get_settings().is_prod:
            raise
    if key:
        return {"url": storage.presigned_url(key)}
    return {"url": None, "text": text}
