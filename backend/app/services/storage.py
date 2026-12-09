"""S3-совместимое хранилище (MinIO локально, Cloudflare R2 в проде).

Два клиента: внутренний (backend -> minio:9000 внутри docker-сети) и "публичный" — только для
подписи presigned URL адресом, который доступен браузеру (localhost:9000 / R2 endpoint).
Подпись — чисто локальная операция, сетевых запросов через публичный клиент не идёт.
"""

import logging
from datetime import datetime
from functools import lru_cache

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from app.config import get_settings

log = logging.getLogger(__name__)


def _client(endpoint: str):
    s = get_settings()
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=s.s3_access_key,
        aws_secret_access_key=s.s3_secret_key,
        region_name=s.s3_region,
        # path-style обязателен для MinIO; R2 тоже его понимает
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


@lru_cache
def internal_client():
    return _client(get_settings().s3_endpoint_url)


@lru_cache
def public_client():
    return _client(get_settings().s3_public_endpoint_url)


def ensure_bucket() -> None:
    """Создать бакет, если его нет (удобно для локального MinIO)."""
    s = get_settings()
    c = internal_client()
    try:
        c.head_bucket(Bucket=s.s3_bucket)
    except ClientError:
        c.create_bucket(Bucket=s.s3_bucket)
        log.info("created bucket %s", s.s3_bucket)


def put_bytes(key: str, data: bytes, content_type: str) -> None:
    internal_client().put_object(
        Bucket=get_settings().s3_bucket, Key=key, Body=data, ContentType=content_type
    )


def get_bytes(key: str) -> bytes:
    obj = internal_client().get_object(Bucket=get_settings().s3_bucket, Key=key)
    return obj["Body"].read()


def exists(key: str) -> bool:
    try:
        internal_client().head_object(Bucket=get_settings().s3_bucket, Key=key)
        return True
    except ClientError:
        return False


def delete_prefix(prefix: str, older_than: datetime | None = None) -> int:
    """Удалить объекты под префиксом (только изменённые раньше older_than, если задано). Возвращает сколько."""
    c, bucket, n = internal_client(), get_settings().s3_bucket, 0
    for page in c.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        keys = [
            {"Key": o["Key"]}
            for o in page.get("Contents", [])
            if older_than is None or o["LastModified"] < older_than
        ]
        if keys:
            c.delete_objects(Bucket=bucket, Delete={"Objects": keys, "Quiet": True})
            n += len(keys)
    return n


def presigned_url(key: str, ttl: int | None = None) -> str:
    """Короткоживущая ссылка на чтение. Выдаём только после проверки, что файл принадлежит юзеру."""
    s = get_settings()
    return public_client().generate_presigned_url(
        "get_object", Params={"Bucket": s.s3_bucket, "Key": key}, ExpiresIn=ttl or s.presigned_url_ttl_sec
    )
