"""Сценарий мок-экзамена: план вопросов, текущий шаг, приём ответов.

Экзамен — это последовательность шагов (part, order):
  Part 1: PART1_COUNT вопросов из банка (1–2 темы);
  Part 2: одна карточка (подготовка 60 с, речь до 120 с);
  Part 3: слоты PART3_SLOTS. "bank" — вопрос из банка по теме карточки, "followup" — вопрос, который
          LLM генерирует по предыдущему ответу (этап 5). Если генерация не удалась — берём следующий
          вопрос из банка. Решение по каждому слоту сохраняется в plan_json["resolved"], чтобы
          повторный запрос состояния (обновили страницу) вернул тот же вопрос.
"""

import logging
import random
from collections.abc import Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Answer, MockSession, Question, utcnow
from app.services.speech import examiner_script, speech_item

log = logging.getLogger(__name__)

PART1_COUNT = 4  # 2 темы по 2 вопроса
# С этих тем экзаменатор начинает Part 1; вторая тема — любая другая
CORE_P1_TOPICS = {"work_study", "hometown", "home"}
PART3_SLOTS = ["bank", "followup", "bank", "followup"]

# Параметры записи для фронта: лимит длины, тишина = конец ответа, «так и не начал говорить»
REC = {
    1: {"max_sec": 60, "silence_sec": 2.5, "no_speech_sec": 10},
    2: {"max_sec": 120, "silence_sec": 5.0, "no_speech_sec": 20, "prep_sec": 60},
    3: {"max_sec": 90, "silence_sec": 3.0, "no_speech_sec": 12},
}

# Хук генерации follow-up: (db, session, prev_answer) -> текст вопроса или None. Подключается на этапе 5.
FollowupGenerator = Callable[[Session, MockSession, Answer], str | None]
followup_generator: FollowupGenerator | None = None


class FlowError(Exception):
    def __init__(self, code: str, status: int = 400):
        super().__init__(code)
        self.code, self.status = code, status


# --- План -----------------------------------------------------------------------------------


def _used_by_user(db: Session, user_id: int | None) -> tuple[set[int], set[int]]:
    """Вопросы Part 1 и карточки Part 2 из прошлых моков пользователя — чтобы не повторять их."""
    if user_id is None:
        return set(), set()
    p1, cards = set(), set()
    for plan in db.scalars(select(MockSession.plan_json).where(MockSession.user_id == user_id)):
        p1.update((plan or {}).get("part1", []))
        if (plan or {}).get("part2"):
            cards.add(plan["part2"])
    return p1, cards


def _fresh(items: list, used: set) -> list:
    """Ещё не использованные элементы; если все уже были — все (банк пошёл по второму кругу)."""
    return [x for x in items if x not in used] or items


def build_plan(db: Session, rng: random.Random | None = None, user_id: int | None = None) -> dict:
    rng = rng or random.Random()
    active = list(db.scalars(select(Question).where(Question.is_active.is_(True)).order_by(Question.code)))
    by_part: dict[int, list[Question]] = {1: [], 2: [], 3: []}
    for q in active:
        by_part.setdefault(q.part, []).append(q)
    used_p1, used_cards = _used_by_user(db, user_id)

    # Part 1, как на экзамене: вводная тема (работа/учёба/дом), затем случайная. Из темы — её первый
    # (вводный) вопрос + случайные из остальных. Темы, которые пользователь уже проходил, — в последнюю очередь.
    topics: dict[str, list[Question]] = {}
    for q in by_part[1]:
        topics.setdefault(q.topic, []).append(q)
    used_topics = {q.topic for q in by_part[1] if q.id in used_p1}
    core = [t for t in topics if t in CORE_P1_TOPICS]
    other = [t for t in topics if t not in CORE_P1_TOPICS]
    chosen = [rng.choice(_fresh(core, used_topics))] if core else []
    rest = [t for t in other if t not in chosen] or [t for t in core if t not in chosen]
    rng.shuffle(rest)
    chosen += sorted(rest, key=lambda t: t in used_topics)
    part1: list[int] = []
    per_topic = PART1_COUNT // 2
    for name in chosen:
        qs = topics[name]
        picked = [qs[0], *rng.sample(qs[1:], min(per_topic - 1, len(qs) - 1))]
        part1 += [q.id for q in picked][: PART1_COUNT - len(part1)]
        if len(part1) >= PART1_COUNT:
            break

    # Part 2: карточка, для которой есть хотя бы 2 вопроса Part 3 той же темы; новые для пользователя — первыми
    p3_by_topic: dict[str, list[Question]] = {}
    for q in by_part[3]:
        p3_by_topic.setdefault(q.topic, []).append(q)
    cards = [c for c in by_part[2] if len(p3_by_topic.get(c.topic, [])) >= 2] or by_part[2]
    if not part1 or not cards:
        raise FlowError("question_bank_empty", 500)
    card = rng.choice([c for c in cards if c.id not in used_cards] or cards)
    bank = [q.id for q in p3_by_topic.get(card.topic, [])]
    rng.shuffle(bank)
    return {"part1": part1, "part2": card.id, "part3_bank": bank, "part3_slots": PART3_SLOTS, "resolved": {}}


def sequence(plan: dict) -> list[tuple[int, int]]:
    seq = [(1, i + 1) for i in range(len(plan["part1"]))]
    seq.append((2, 1))
    seq += [(3, i + 1) for i in range(len(plan["part3_slots"]))]
    return seq


# --- Разрешение вопросов Part 3 ------------------------------------------------------------------


def _set_resolved(session: MockSession, order: int, value: dict) -> None:
    # JSON-колонку нужно переприсвоить целиком, иначе SQLAlchemy не заметит изменения
    plan = dict(session.plan_json)
    plan["resolved"] = {**plan.get("resolved", {}), f"3-{order}": value}
    session.plan_json = plan


def _next_bank_question(db: Session, session: MockSession) -> Question | None:
    used = {v.get("question_id") for v in session.plan_json.get("resolved", {}).values()}
    for qid in session.plan_json["part3_bank"]:
        if qid not in used:
            return db.get(Question, qid)
    return None


def resolve_part3(db: Session, session: MockSession, order: int, prev_answer: Answer | None) -> dict:
    """Решает, какой вопрос задать в слоте Part 3 #order. Результат кешируется в plan_json."""
    key = f"3-{order}"
    if key in session.plan_json.get("resolved", {}):
        return session.plan_json["resolved"][key]
    slot = session.plan_json["part3_slots"][order - 1]
    value: dict | None = None
    if slot == "followup" and prev_answer is not None and followup_generator is not None:
        try:
            text = followup_generator(db, session, prev_answer)
        except Exception:  # noqa: BLE001 — пользователь не должен видеть ошибку, есть фолбэк
            log.exception("followup generation failed")
            text = None
        if text:
            value = {"text": text, "question_id": None, "is_followup": True}
    if value is None:
        q = _next_bank_question(db, session)
        value = (
            {"text": q.text, "question_id": q.id, "is_followup": False}
            if q
            else {"skip": True}  # банк кончился — слот пропускаем
        )
    _set_resolved(session, order, value)
    db.commit()
    return value


# --- Текущий шаг ------------------------------------------------------------------------------


def _answered(session: MockSession) -> set[tuple[int, int]]:
    return {(a.part, a.order) for a in session.answers}


def _question_text(db: Session, session: MockSession, part: int, order: int) -> tuple[str, int | None, bool]:
    """(текст, question_id, is_followup) для шага. Для Part 3 вопрос должен быть уже разрешён."""
    plan = session.plan_json
    if part == 1:
        q = db.get(Question, plan["part1"][order - 1])
        return q.text, q.id, False
    if part == 2:
        q = db.get(Question, plan["part2"])
        return q.text, q.id, False
    r = plan["resolved"][f"3-{order}"]
    return r["text"], r.get("question_id"), r.get("is_followup", False)


def current_step(db: Session, session: MockSession) -> dict:
    """Следующий неотвеченный шаг в формате для фронта (с озвучкой)."""
    if session.status != "in_progress":
        return {"type": "done", "speech": []}
    answered = _answered(session)
    seq = sequence(session.plan_json)
    script = examiner_script()
    sid = session.id
    for idx, (part, order) in enumerate(seq):
        if (part, order) in answered:
            continue
        if part == 3:
            prev = next((a for a in session.answers if (a.part, a.order) == seq[idx - 1]), None)
            if resolve_part3(db, session, order, prev).get("skip"):
                continue
        text, qid, _ = _question_text(db, session, part, order)
        if qid is not None:
            _remember_question_audio(db, qid, sid)
        progress = {"index": idx + 1, "total": len(seq)}
        if part == 2:
            q = db.get(Question, qid)
            return {
                "type": "cue_card",
                "part": 2,
                "order": 1,
                "speech": [speech_item(script["part2_intro"], sid)],
                "start_speech": [speech_item(script["part2_start"], sid)],
                "cue_card": {"title": q.text, "points": q.cue_card_points or []},
                "rec": REC[2],
                "progress": progress,
            }
        speech = []
        if (part, order) == (1, 1):
            speech.append(speech_item(script["intro"], sid))
        if (part, order) == (3, 1):
            speech.append(speech_item(script["part3_intro"], sid))
        speech.append(speech_item(text, sid))  # вопрос — всегда последний элемент (его повторяем)
        return {
            "type": "question",
            "part": part,
            "order": order,
            "speech": speech,
            "rec": REC[part],
            "progress": progress,
        }
    # Всё отвечено (или оставшиеся слоты пропущены) — экзамен окончен
    submit(db, session)
    return {"type": "done", "speech": [speech_item(script["outro"], sid)]}


def _remember_question_audio(db: Session, qid: int, sid: str) -> None:
    """questions.audio_key — кеш TTS вопроса из банка (сама озвучка уже лежит в S3 по хешу текста)."""
    from app.services.speech import ensure_audio

    q = db.get(Question, qid)
    if q and not q.audio_key:
        try:
            key = ensure_audio(q.text, sid)
        except Exception:  # noqa: BLE001
            return
        if key:
            q.audio_key = key
            db.commit()


# --- Приём ответа и завершение ---------------------------------------------------------------------


def expected_step(db: Session, session: MockSession) -> tuple[int, int] | None:
    answered = _answered(session)
    for part, order in sequence(session.plan_json):
        if (part, order) in answered:
            continue
        if part == 3:
            r = session.plan_json.get("resolved", {}).get(f"3-{order}")
            if r and r.get("skip"):
                continue
        return part, order
    return None


def save_answer(
    db: Session,
    session: MockSession,
    *,
    part: int,
    order: int,
    audio_key: str,
    mime_type: str,
    duration_sec: float | None,
    repeat_used: bool,
    notes: str | None = None,
) -> Answer:
    existing = next((a for a in session.answers if (a.part, a.order) == (part, order)), None)
    if existing is not None:
        return existing  # повторная отправка того же ответа (ретрай после обрыва сети) — идемпотентно
    if session.status != "in_progress":
        raise FlowError("session_not_in_progress", 409)
    if expected_step(db, session) != (part, order):
        raise FlowError("unexpected_step", 409)
    text, qid, is_followup = _question_text(db, session, part, order)
    ans = Answer(
        session_id=session.id,
        part=part,
        order=order,
        question_id=qid,
        question_text=text,  # фиксируем текст: вопрос в банке могут поменять, follow-up нигде не хранится
        is_followup=is_followup,
        audio_key=audio_key,
        mime_type=mime_type,
        duration_sec=duration_sec,
        repeat_used=repeat_used,
    )
    db.add(ans)
    if part == 2 and notes:
        session.part2_notes = notes[:5000]
    db.commit()
    db.refresh(session)
    return ans


def prepare_next(db: Session, session: MockSession, last: Answer) -> None:
    """После ответа в Part 3 сразу решаем следующий слот (здесь и генерируется follow-up)."""
    seq = sequence(session.plan_json)
    idx = seq.index((last.part, last.order))
    if last.part in (2, 3) and idx + 1 < len(seq):
        part, order = seq[idx + 1]
        if part == 3:
            resolve_part3(db, session, order, last)


# Хук постановки оценки в очередь (подключается на этапе 4)
on_submitted: Callable[[MockSession], None] | None = None


def submit(db: Session, session: MockSession) -> None:
    if session.status != "in_progress":
        return
    session.status = "submitted"
    session.finished_at = utcnow()
    db.commit()
    if on_submitted is not None:
        try:
            on_submitted(session)
        except Exception:  # noqa: BLE001
            log.exception("failed to enqueue scoring for %s", session.id)
