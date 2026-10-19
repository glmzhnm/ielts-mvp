"""Этап 1: проверка записи. Принимает файл, кладёт в S3, возвращает размер и длину."""

import uuid

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.services import audio, storage

router = APIRouter(prefix="/api/mic-test", tags=["mic-test"])

MAX_BYTES = 10 * 1024 * 1024  # 60 с opus ≈ 0.5 МБ, mp4/aac на iOS больше — оставляем запас


@router.post("/upload")
async def upload(file: UploadFile = File(...), client_duration: float | None = Form(None)) -> dict:
    data = await file.read()
    if not data:
        raise HTTPException(400, "empty file")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "file too large")
    ext = audio.ext_for(file.content_type or "")
    key = f"mic-test/{uuid.uuid4().hex}.{ext}"
    storage.put_bytes(key, data, file.content_type or "application/octet-stream")
    return {
        "key": key,
        "size_bytes": len(data),
        "content_type": file.content_type,
        "duration_sec": audio.probe_duration(data, ext),  # что насчитал сервер (ffprobe)
        "client_duration_sec": client_duration,  # что насчитал браузер — для сравнения
    }
