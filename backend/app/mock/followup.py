"""Follow-up вопрос в Part 3: STT ответа -> LLM -> TTS, всё с общим дедлайном FOLLOWUP_TIMEOUT_SEC (6 с).

Сетевая часть идёт в отдельном потоке; если дедлайн вышел — возвращаем None, и flow берёт следующий
вопрос из банка. Поток при этом доработает в фоне (результат просто не используется) — так проще,
чем прерывать HTTP-запросы. В БД пишем только из основного потока.
"""

import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutTimeout

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Answer, MockSession, Question
from app.providers.llm import get_llm
from app.providers.stt import SttResult, get_stt
from app.scoring.schemas import Followup
from app.services import audio, prompts, storage
from app.services.speech import ensure_audio

log = logging.getLogger(__name__)
_pool = ThreadPoolExecutor(max_workers=8, thread_name_prefix="followup")


def clean_question(text: str) -> str | None:
    """Проверяем, что LLM вернула один короткий вопрос, а не комментарий/похвалу."""
    q = " ".join(text.strip().strip('"').split())
    if not q or len(q.split()) > 25 or not q.endswith("?"):
        return None
    if re.search(r"\b(great|good answer|interesting answer|well done|excellent)\b", q, re.I):
        return None  # экзаменатор нейтрален: никаких оценок ответа
    return q


def _work(audio_bytes: bytes, filename: str, topic: str, question: str, session_id: str, deadline: float):
    stt_res: SttResult = get_stt().transcribe(audio_bytes, filename, session_id=session_id)
    remaining = deadline - time.monotonic()
    if remaining <= 0.5:
        return stt_res, None
    fu = get_llm().complete(
        system="You are a neutral IELTS Speaking examiner.",
        user=prompts.load("followup", topic=topic, question=question, answer=stt_res.text or "(no answer)"),
        schema=Followup,
        operation="llm_followup",
        session_id=session_id,
        fast=True,
        max_tokens=2000,
        timeout=max(remaining, 1.0),
    )
    q = clean_question(fu.question)
    if q:
        ensure_audio(q, session_id)  # озвучка заранее: следующий шаг отдаст готовую ссылку
    return stt_res, q


def generate_followup(db: Session, session: MockSession, prev: Answer) -> str | None:
    if not prev.audio_key:
        return None  # человек промолчал — follow-up не по чему, берём вопрос из банка
    started = time.monotonic()
    deadline = started + get_settings().followup_timeout_sec
    card = db.get(Question, session.plan_json["part2"])
    data = storage.get_bytes(prev.audio_key)
    fut = _pool.submit(
        _work, data, f"answer.{audio.ext_for(prev.mime_type or '')}", card.text if card else "", prev.question_text,
        session.id, deadline,
    )  # fmt: skip
    try:
        stt_res, question = fut.result(timeout=max(deadline - time.monotonic(), 0.1))
    except FutTimeout:
        log.info(
            "followup timeout for %s after %.1fs — fallback to bank", session.id, time.monotonic() - started
        )
        return None
    # Расшифровку сохраняем: воркер оценки не будет платить за STT этого ответа второй раз
    prev.transcript, prev.words_json, prev.stt_meta_json = stt_res.text, stt_res.words_json(), stt_res.meta
    db.commit()
    log.info("followup for %s in %.1fs: %s", session.id, time.monotonic() - started, question)
    return question
