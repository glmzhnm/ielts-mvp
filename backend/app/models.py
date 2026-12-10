"""Модели БД (SQLAlchemy 2). Отличия от стартовой схемы ТЗ помечены комментарием "ДОБАВЛЕНО"."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


def new_uuid() -> str:
    return uuid.uuid4().hex


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    telegram_id: Mapped[int | None] = mapped_column(BigInteger, unique=True)
    email: Mapped[str | None] = mapped_column(String(320), unique=True)
    # ДОБАВЛЕНО: вход по email + паролю (scrypt, см. services/passwords.py); None — пароль не задан
    password_hash: Mapped[str | None] = mapped_column(String(200))
    name: Mapped[str | None] = mapped_column(String(200))
    telegram_username: Mapped[str | None] = mapped_column(String(100))  # ДОБАВЛЕНО: для админки
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    free_mocks_left: Mapped[int] = mapped_column(Integer, default=0)
    paid_mocks_left: Mapped[int] = mapped_column(Integer, default=0)
    # ДОБАВЛЕНО: срок действия платного баланса (каждая покупка: сейчас + 90 дней); None — бессрочно
    paid_mocks_expire_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consent_recordings: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # ДОБАВЛЕНО: язык интерфейса (ru/kk/en) — на нём пишется отчёт, письма и сообщения бота
    locale: Mapped[str] = mapped_column(String(5), default="ru", server_default="ru")
    # ДОБАВЛЕНО: аккаунт удалён самим пользователем (services/account.py) — строка остаётся обезличенной
    # ради заказов, войти в неё нельзя
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # ДОБАВЛЕНО: напоминания о неиспользованном платном моке (services/reminders.py).
    # Счётчик относится к текущему периоду бездействия: после нового мока или покупки серия начинается заново
    mock_reminders_sent: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    last_mock_reminder_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reminders_opt_out: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[int] = mapped_column(primary_key=True)
    # ДОБАВЛЕНО: стабильный код из seed/questions.json — чтобы повторный сидинг обновлял, а не дублировал
    code: Mapped[str] = mapped_column(String(100), unique=True)
    part: Mapped[int] = mapped_column(Integer, index=True)
    topic: Mapped[str] = mapped_column(String(100), index=True)
    text: Mapped[str] = mapped_column(Text)
    cue_card_points: Mapped[list | None] = mapped_column(JSON)
    audio_key: Mapped[str | None] = mapped_column(String(300))  # кеш TTS в S3
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class MockSession(Base):
    __tablename__ = "mock_sessions"

    # ДОБАВЛЕНО: uuid-строка вместо int — id виден в URL отчёта, его не должно быть легко перебрать
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_uuid)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="in_progress", index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    part2_topic_id: Mapped[int | None] = mapped_column(ForeignKey("questions.id"))
    # ДОБАВЛЕНО: план экзамена (какие вопросы в каком порядке), фиксируется при старте
    plan_json: Mapped[dict] = mapped_column(JSON, default=dict)
    part2_notes: Mapped[str | None] = mapped_column(Text)  # ДОБАВЛЕНО: заметки на подготовке
    is_free: Mapped[bool] = mapped_column(Boolean, default=False)  # ДОБАВЛЕНО: каким моком оплачен
    error: Mapped[str | None] = mapped_column(Text)  # ДОБАВЛЕНО: причина failed

    user: Mapped[User] = relationship()
    answers: Mapped[list["Answer"]] = relationship(
        back_populates="session", order_by=lambda: (Answer.part, Answer.order), cascade="all, delete-orphan"
    )
    score: Mapped["Score | None"] = relationship(back_populates="session", uselist=False)


class Answer(Base):
    __tablename__ = "answers"
    __table_args__ = (UniqueConstraint("session_id", "part", "order"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("mock_sessions.id"), index=True)
    part: Mapped[int] = mapped_column(Integer)
    order: Mapped[int] = mapped_column(Integer)
    question_id: Mapped[int | None] = mapped_column(ForeignKey("questions.id"))  # ДОБАВЛЕНО
    question_text: Mapped[str] = mapped_column(Text)
    is_followup: Mapped[bool] = mapped_column(Boolean, default=False)
    audio_key: Mapped[str | None] = mapped_column(String(300))
    mime_type: Mapped[str | None] = mapped_column(String(100))  # ДОБАВЛЕНО: webm/mp4 зависит от браузера
    duration_sec: Mapped[float | None] = mapped_column(Float)
    repeat_used: Mapped[bool] = mapped_column(Boolean, default=False)  # ДОБАВЛЕНО
    transcript: Mapped[str | None] = mapped_column(Text)
    words_json: Mapped[list | None] = mapped_column(JSON)  # [{word, start, end}]
    stt_meta_json: Mapped[dict | None] = mapped_column(JSON)  # ДОБАВЛЕНО: сегменты/уверенность STT
    pron_json: Mapped[dict | None] = mapped_column(JSON)  # ДОБАВЛЕНО: результат Azure
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    session: Mapped[MockSession] = relationship(back_populates="answers")


class Score(Base):
    __tablename__ = "scores"

    session_id: Mapped[str] = mapped_column(ForeignKey("mock_sessions.id"), primary_key=True)
    fluency: Mapped[float] = mapped_column(Float)
    lexical: Mapped[float] = mapped_column(Float)
    grammar: Mapped[float] = mapped_column(Float)
    pronunciation: Mapped[float] = mapped_column(Float)
    overall: Mapped[float] = mapped_column(Float)
    features_json: Mapped[dict] = mapped_column(JSON, default=dict)
    llm_raw_json: Mapped[dict] = mapped_column(JSON, default=dict)
    report_json: Mapped[dict] = mapped_column(JSON, default=dict)
    model_version: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    session: Mapped[MockSession] = relationship(back_populates="score")


class HumanRating(Base):
    __tablename__ = "human_ratings"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("mock_sessions.id"), index=True)
    rater_name: Mapped[str] = mapped_column(String(100))
    fluency: Mapped[float] = mapped_column(Float)
    lexical: Mapped[float] = mapped_column(Float)
    grammar: Mapped[float] = mapped_column(Float)
    pronunciation: Mapped[float] = mapped_column(Float)
    overall: Mapped[float] = mapped_column(Float)
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RealExamResult(Base):
    __tablename__ = "real_exam_results"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    exam_date: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    overall: Mapped[float] = mapped_column(Float)
    fluency: Mapped[float | None] = mapped_column(Float)
    lexical: Mapped[float | None] = mapped_column(Float)
    grammar: Mapped[float | None] = mapped_column(Float)
    pronunciation: Mapped[float | None] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Order(Base):
    __tablename__ = "orders"
    # Один платёж провайдера = один заказ: вторая доставка вебхука не начислит моки повторно
    __table_args__ = (UniqueConstraint("provider", "provider_payment_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    package_code: Mapped[str] = mapped_column(String(50))
    mocks_count: Mapped[int] = mapped_column(Integer, default=0)  # ДОБАВЛЕНО: фиксируем на момент заказа
    amount: Mapped[int] = mapped_column(Integer)  # в минимальных единицах: USD — центы, KZT — тенге
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    status: Mapped[str] = mapped_column(String(20), default="created", index=True)
    provider: Mapped[str] = mapped_column(String(30))
    provider_payment_id: Mapped[str | None] = mapped_column(String(200))
    contact: Mapped[str | None] = mapped_column(String(300))  # ДОБАВЛЕНО: контакт из fake door
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship()


class VocabWord(Base):
    """ДОБАВЛЕНО: словарь IELTS по темам (seed/vocab.json). Темы и их названия — в самом JSON."""

    __tablename__ = "vocab_words"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(
        String(150), unique=True
    )  # стабильный код из seed — сидинг обновляет по нему
    topic: Mapped[str] = mapped_column(String(50), index=True)
    word: Mapped[str] = mapped_column(String(200))
    pos: Mapped[str] = mapped_column(String(30))
    level: Mapped[str] = mapped_column(String(5))  # CEFR: B1/B2/C1
    definition: Mapped[str] = mapped_column(Text)
    example: Mapped[str] = mapped_column(Text)
    ru: Mapped[str] = mapped_column(String(300))
    kk: Mapped[str] = mapped_column(String(300))
    sort: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class UserWord(Base):
    """ДОБАВЛЕНО: слово в личной колоде пользователя и состояние интервального повторения (services/srs.py)."""

    __tablename__ = "user_words"
    __table_args__ = (UniqueConstraint("user_id", "word_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    word_id: Mapped[int] = mapped_column(ForeignKey("vocab_words.id"))
    reps: Mapped[int] = mapped_column(Integer, default=0)
    lapses: Mapped[int] = mapped_column(Integer, default=0)
    ease: Mapped[float] = mapped_column(Float, default=2.5)
    interval_days: Mapped[float] = mapped_column(Float, default=0)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    last_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    word: Mapped[VocabWord] = relationship()


class PracticeAttempt(Base):
    """ДОБАВЛЕНО: сданная попытка Reading/Listening (тест целиком или одна часть). Разбор пересчитывается по ключу."""

    __tablename__ = "practice_attempts"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_uuid)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    kind: Mapped[str] = mapped_column(String(20))  # reading | listening
    test_code: Mapped[str] = mapped_column(String(50))
    part: Mapped[int | None] = mapped_column(Integer)  # номер части с 1; None — весь тест
    answers: Mapped[dict] = mapped_column(JSON, default=dict)  # {"1": "TRUE", "7": "honey", "24": ["B", "D"]}
    correct: Mapped[int] = mapped_column(Integer)
    total: Mapped[int] = mapped_column(Integer)
    band: Mapped[float | None] = mapped_column(Float)  # только для полного теста
    duration_sec: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class WritingCheck(Base):
    """ДОБАВЛЕНО: AI-проверка ответа Writing (задание из seed/practice/writing или своё). Проверяет воркер."""

    __tablename__ = "writing_checks"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_uuid)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    task: Mapped[str] = mapped_column(String(20))  # academic1 | general1 | task2
    task_code: Mapped[str | None] = mapped_column(String(50))  # None — своё задание
    prompt: Mapped[str] = mapped_column(Text)  # текст задания на момент сдачи (без стандартного хвоста)
    essay: Mapped[str] = mapped_column(Text)
    words: Mapped[int] = mapped_column(Integer)
    duration_sec: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="queued")  # queued | checking | done | failed
    error: Mapped[str | None] = mapped_column(Text)
    overall: Mapped[float | None] = mapped_column(Float)
    bands_json: Mapped[dict | None] = mapped_column(JSON)  # {task_response, coherence, lexical, grammar}
    report_json: Mapped[dict | None] = mapped_column(JSON)
    model_version: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship()


class UsageEvent(Base):
    """ДОБАВЛЕНО: себестоимость. Одна строка на вызов платного API (токены, секунды аудио, символы)."""

    __tablename__ = "usage_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str | None] = mapped_column(ForeignKey("mock_sessions.id"), index=True)
    provider: Mapped[str] = mapped_column(String(30))  # openai | anthropic | azure
    operation: Mapped[str] = mapped_column(String(30))  # stt | tts | llm_score | llm_followup | ...
    model: Mapped[str | None] = mapped_column(String(100))
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    audio_sec: Mapped[float] = mapped_column(Float, default=0)
    characters: Mapped[int] = mapped_column(Integer, default=0)
    cost_usd: Mapped[float] = mapped_column(Float, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
