"""Задачи RQ-воркера. Запуск: `rq worker --url $REDIS_URL scoring` (см. docker-compose).

score_session — оценка мока целиком: скачать аудио -> пайплайн -> сохранить баллы и отчёт -> уведомить.
"""

import logging

from app.db import session_factory
from app.models import MockSession, Score, WritingCheck, utcnow
from app.observability import init_sentry
from app.scoring.pipeline import AnswerInput, score_answers
from app.services import audio, notify, storage
from app.writing import content as writing_content
from app.writing.check import check_essay

log = logging.getLogger(__name__)
QUEUE = "scoring"

# Воркер RQ импортирует этот модуль при старте задач — тут же включаем Sentry для ошибок оценки
init_sentry("worker")


def enqueue_scoring(session: MockSession) -> None:
    """Ставит оценку в очередь. Вызывается из flow.submit()."""
    from redis import Redis
    from rq import Queue

    from app.config import get_settings

    q = Queue(QUEUE, connection=Redis.from_url(get_settings().redis_url))
    q.enqueue("app.worker.score_session", session.id, job_timeout=1200, result_ttl=3600)


def enqueue_writing(check: WritingCheck) -> None:
    """Проверка Writing — в ту же очередь: тот же воркер и те же ключи LLM."""
    from redis import Redis
    from rq import Queue

    from app.config import get_settings

    q = Queue(QUEUE, connection=Redis.from_url(get_settings().redis_url))
    q.enqueue("app.worker.check_writing", check.id, job_timeout=600, result_ttl=3600)


def _inputs(s: MockSession) -> list[AnswerInput]:
    out = []
    for a in s.answers:
        data = storage.get_bytes(a.audio_key) if a.audio_key else None
        out.append(
            AnswerInput(
                part=a.part,
                order=a.order,
                question=a.question_text,
                audio=data,
                filename=f"answer.{audio.ext_for(a.mime_type or '')}",
                duration=a.duration_sec,
                answer_id=a.id,
                transcript=a.transcript,
                words=a.words_json,
                stt_meta=a.stt_meta_json,
                pron=a.pron_json,
            )
        )
    return out


def score_session(session_id: str) -> str:
    with session_factory() as db:
        s = db.get(MockSession, session_id)
        if s is None:
            return "not_found"
        if s.status == "scored":
            return "already_scored"
        s.status, s.error = "scoring", None
        db.commit()
        try:
            res = score_answers(_inputs(s), session_id=s.id, language=s.user.locale)
        except Exception as e:
            log.exception("scoring failed for %s", session_id)
            s.status, s.error = "failed", f"{e.__class__.__name__}: {e}"[:2000]
            db.commit()
            raise
        # Расшифровки сохраняем в answers — пригодятся админке и для повторной оценки без STT
        by_id = {a.answer_id: a for a in res.answers}
        for a in s.answers:
            r = by_id.get(a.id)
            if r:
                a.transcript, a.words_json, a.stt_meta_json, a.pron_json = (
                    r.transcript,
                    r.words,
                    r.stt_meta,
                    r.pron,
                )
        old = db.get(Score, s.id)
        if old:
            db.delete(old)
            db.flush()
        db.add(
            Score(
                session_id=s.id,
                fluency=res.bands["fluency"],
                lexical=res.bands["lexical"],
                grammar=res.bands["grammar"],
                pronunciation=res.bands["pronunciation"],
                overall=res.overall,
                features_json=res.features,
                llm_raw_json=res.llm_raw,
                report_json=res.report,
                model_version=res.model_version,
            )
        )
        s.status = "scored"
        db.commit()
        if s.user.telegram_id:
            notify.send_report_ready(s.user.telegram_id, s.id, res.overall, s.user.locale)
        return "scored"


def check_writing(check_id: str) -> str:
    with session_factory() as db:
        c = db.get(WritingCheck, check_id)
        if c is None:
            return "not_found"
        if c.status == "done":
            return "already_done"
        c.status, c.error = "checking", None
        db.commit()
        task = writing_content.get_task(c.task_code) if c.task_code else None
        try:
            res = check_essay(task=c.task, prompt=c.prompt, visual=task and task.get("visual"), essay=c.essay,
                              language=c.user.locale)  # fmt: skip
        except Exception as e:
            log.exception("writing check failed for %s", check_id)
            c.status, c.error = "failed", f"{e.__class__.__name__}: {e}"[:2000]
            db.commit()
            raise
        c.overall, c.bands_json, c.report_json = res["overall"], res["bands"], res["report"]
        c.model_version, c.status, c.checked_at = res["model_version"], "done", utcnow()
        db.commit()
        return "done"
