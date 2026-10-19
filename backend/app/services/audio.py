"""Утилиты для аудио через ffmpeg/ffprobe (есть в docker-образе)."""

import json
import shutil
import subprocess
import tempfile

# Браузеры шлют разное: Chrome/Android — webm/opus, iOS Safari — mp4/aac.
EXT_BY_MIME = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
}


def ext_for(content_type: str) -> str:
    base = (content_type or "").split(";")[0].strip().lower()
    return EXT_BY_MIME.get(base, "webm")


def probe_duration(data: bytes, ext: str = "webm") -> float | None:
    """Длительность в секундах. None, если ffprobe нет или файл не читается.

    Нюанс: webm от MediaRecorder часто не содержит длительности в заголовке, поэтому
    просим ffprobe посчитать по пакетам (-count_packets не нужен: show_entries format хватает
    после декодирования). Если не вышло — фронт присылает свою оценку длины.
    """
    if not shutil.which("ffprobe"):
        return None
    with tempfile.NamedTemporaryFile(suffix=f".{ext}") as f:
        f.write(data)
        f.flush()
        try:
            out = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", f.name],
                capture_output=True,
                timeout=20,
                check=True,
            ).stdout
            dur = json.loads(out).get("format", {}).get("duration")
            if dur not in (None, "N/A"):
                return round(float(dur), 2)
            # Фолбэк для webm без длительности: декодируем в null и читаем время последнего кадра
            res = subprocess.run(
                ["ffmpeg", "-v", "error", "-i", f.name, "-f", "null", "-", "-stats"],
                capture_output=True,
                timeout=30,
                text=True,
            )
            for token in reversed(res.stderr.replace("\r", "\n").split()):
                if token.startswith("time="):
                    h, m, s = token[5:].split(":")
                    return round(int(h) * 3600 + int(m) * 60 + float(s), 2)
        except (subprocess.SubprocessError, ValueError, json.JSONDecodeError):
            return None
    return None


def to_wav16k(
    data: bytes, ext: str = "webm", start: float | None = None, duration: float | None = None
) -> bytes:
    """Конвертирует в WAV PCM 16 kHz mono (формат, который требует Azure). Можно вырезать кусок."""
    with tempfile.NamedTemporaryFile(suffix=f".{ext}") as f:
        f.write(data)
        f.flush()
        cmd = ["ffmpeg", "-v", "error", "-i", f.name]
        if start is not None:
            cmd += ["-ss", str(start)]
        if duration is not None:
            cmd += ["-t", str(duration)]
        cmd += ["-ac", "1", "-ar", "16000", "-f", "wav", "-"]
        return subprocess.run(cmd, capture_output=True, timeout=60, check=True).stdout
