"""Все настройки приложения. Читаются из переменных окружения / .env (см. .env.example)."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Корень монорепо: тут лежат prompts/ и seed/. В docker-образе их монтируют/копируют в /app/..
REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(REPO_ROOT / ".env", ".env"), extra="ignore")

    app_env: str = "dev"
    app_base_url: str = "http://localhost:3000"
    secret_key: str = "dev-secret-change-me"
    log_level: str = "INFO"

    database_url: str = "postgresql+psycopg://ielts:ielts@localhost:5432/ielts"
    redis_url: str = "redis://localhost:6379/0"

    s3_endpoint_url: str = "http://localhost:8333"
    s3_public_endpoint_url: str = "http://localhost:8333"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_bucket: str = "ielts-audio"
    s3_region: str = "us-east-1"
    presigned_url_ttl_sec: int = 600
    # Срок хранения записей голоса (services/retention.py): ответы мока — дней после экзамена (0 — не удалять),
    # проверка микрофона — часов
    audio_retention_days: int = 90
    mic_test_retention_hours: int = 24
    # Напоминания о неиспользованных платных моках (services/reminders.py). Выключено по умолчанию:
    # включает владелец, когда готов к рассылке реальным покупателям
    mock_reminders_enabled: bool = False

    stt_provider: str = "auto"
    tts_provider: str = "auto"
    llm_provider: str = "auto"
    pronunciation_provider: str = "auto"

    openai_api_key: str = ""
    openai_stt_model: str = "whisper-1"
    openai_tts_model: str = "tts-1"
    openai_tts_voice: str = "onyx"
    openai_llm_model: str = "gpt-5.5"
    openai_llm_fast_model: str = "gpt-5.4-mini"

    anthropic_api_key: str = ""
    llm_model: str = "claude-opus-5-5"
    llm_fast_model: str = "claude-opus-5-5"
    llm_effort: str = "medium"
    llm_fast_effort: str = "low"
    llm_fallbacks: str = "default"  # server-side fallback при отказе модели; пусто = выключено
    # Потолок на один запрос к LLM. Обычно оценка/отчёт — 20–40 с; без потолка SDK ждёт до 10 мин,
    # и зависший запрос держит мок в «оценивается» до таймаута RQ
    llm_timeout_sec: float = 120

    azure_speech_key: str = ""
    azure_speech_region: str = "westeurope"

    followup_timeout_sec: float = 6.0
    calibration_model_path: str = ""

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "IELTS Mock <no-reply@example.com>"

    admin_password: str = ""
    bot_internal_token: str = ""

    telegram_bot_token: str = ""
    telegram_bot_username: str = ""
    telegram_webapp_url: str = "http://localhost:3000"

    free_mocks: int = 0
    payment_provider: str = "fake_door"
    freedompay_merchant_id: str = ""
    freedompay_secret_key: str = ""
    freedompay_api_url: str = "https://api.freedompay.kz"

    # Writing: AI-проверок за скользящие 30 дней (неудачные не считаются)
    writing_free_checks: int = 2
    writing_paid_checks: int = 30

    sentry_dsn: str = ""

    # Пути к файлам вне кода (промпты, сиды). Можно переопределить в docker.
    prompts_dir: Path = REPO_ROOT / "prompts"
    seed_dir: Path = REPO_ROOT / "seed"

    @property
    def is_prod(self) -> bool:
        return self.app_env == "prod"


@lru_cache
def get_settings() -> Settings:
    return Settings()
