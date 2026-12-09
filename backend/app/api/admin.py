"""Админка: вход по паролю из .env, список моков, разметка human_ratings, метрики точности, себестоимость."""

import hmac
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.admin_metrics import mae, qwk
from app.config import get_settings
from app.db import get_db
from app.deps import require_admin
from app.models import HumanRating, MockSession, Order, RealExamResult, Score, UsageEvent, User
from app.payments.packages import MOCKS_VALID_DAYS
from app.payments.service import PaymentError, grant_paid, paid_mocks_available, revoke_paid
from app.scoring.calibration import CRITERIA
from app.scoring.rounding import ielts_overall
from app.services import ratelimit, storage, tokens

router = APIRouter(prefix="/api/admin", tags=["admin"])
admin_only = [Depends(require_admin)]


class LoginIn(BaseModel):
    password: str


@router.post("/login")
def login(body: LoginIn, request: Request) -> dict:
    ratelimit.enforce(f"admin_login:{ratelimit.client_ip(request)}", 10, 900)
    pw = get_settings().admin_password
    # Пустой пароль в .env = админка выключена; сравнение за постоянное время
    if not pw or not hmac.compare_digest(body.password.encode(), pw.encode()):
        raise HTTPException(401, "wrong_password")
    return {"token": tokens.sign("admin", {}, tokens.ADMIN_TTL)}


def _user_label(u: User) -> str:
    if u.deleted_at is not None:
        return f"удалён #{u.id}"
    return u.email or (f"@{u.telegram_username}" if u.telegram_username else f"tg:{u.telegram_id}")


@router.get("/mocks", dependencies=admin_only)
def list_mocks(
    status: str | None = None, limit: int = 100, offset: int = 0, db: Session = Depends(get_db)
) -> dict:
    q = select(MockSession).order_by(MockSession.started_at.desc())
    if status:
        q = q.where(MockSession.status == status)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    rows = list(db.scalars(q.limit(min(limit, 500)).offset(offset)))
    ids = [s.id for s in rows]
    costs = dict(
        db.execute(
            select(UsageEvent.session_id, func.sum(UsageEvent.cost_usd)).where(UsageEvent.session_id.in_(ids)).group_by(UsageEvent.session_id)
        ).all()
    )  # fmt: skip
    rated = dict(
        db.execute(
            select(HumanRating.session_id, func.count()).where(HumanRating.session_id.in_(ids)).group_by(HumanRating.session_id)
        ).all()
    )  # fmt: skip
    return {
        "total": total,
        "items": [
            {
                "id": s.id,
                "user": _user_label(s.user),
                "user_id": s.user_id,
                "status": s.status,
                "started_at": s.started_at,
                "finished_at": s.finished_at,
                "is_free": s.is_free,
                "scores": ({k: getattr(s.score, k) for k in (*CRITERIA, "overall")} if s.score else None),
                "cost_usd": round(costs.get(s.id, 0) or 0, 4),
                "human_ratings": rated.get(s.id, 0),
            }
            for s in rows
        ],
    }


@router.get("/mocks/{session_id}", dependencies=admin_only)
def mock_detail(session_id: str, db: Session = Depends(get_db)) -> dict:
    s = db.get(MockSession, session_id)
    if s is None:
        raise HTTPException(404, "not_found")
    sc: Score | None = s.score
    ratings = db.scalars(
        select(HumanRating).where(HumanRating.session_id == s.id).order_by(HumanRating.created_at)
    )
    return {
        "id": s.id,
        "user": _user_label(s.user),
        "user_id": s.user_id,
        "status": s.status,
        "error": s.error,
        "started_at": s.started_at,
        "part2_notes": s.part2_notes,
        "answers": [
            {
                "id": a.id,
                "part": a.part,
                "order": a.order,
                "question": a.question_text,
                "is_followup": a.is_followup,
                "duration_sec": a.duration_sec,
                "repeat_used": a.repeat_used,
                "transcript": a.transcript,
                "audio_url": storage.presigned_url(a.audio_key) if a.audio_key else None,
            }
            for a in s.answers
        ],
        "score": (
            {
                **{k: getattr(sc, k) for k in (*CRITERIA, "overall")},
                "model_version": sc.model_version,
                "criteria": sc.report_json.get("criteria"),
                "llm_bands": sc.llm_raw_json.get("llm_bands"),
                "metrics": sc.report_json.get("metrics"),
            }
            if sc
            else None
        ),
        "ratings": [
            {
                "id": r.id,
                "rater_name": r.rater_name,
                **{k: getattr(r, k) for k in (*CRITERIA, "overall")},
                "comment": r.comment,
                "created_at": r.created_at,
            }
            for r in ratings
        ],
    }


def _check_band(v: float | None) -> float | None:
    if v is not None and (v < 0 or v > 9 or v * 2 != int(v * 2)):
        raise ValueError("band must be 0..9 with step 0.5")
    return v


class RatingIn(BaseModel):
    rater_name: str = Field(min_length=1, max_length=100)
    fluency: float
    lexical: float
    grammar: float
    pronunciation: float
    overall: float | None = None  # не указали — посчитаем по правилам IELTS
    comment: str | None = None

    _bands = field_validator("fluency", "lexical", "grammar", "pronunciation", "overall")(_check_band)


@router.post("/mocks/{session_id}/ratings", dependencies=admin_only)
def add_rating(session_id: str, body: RatingIn, db: Session = Depends(get_db)) -> dict:
    if db.get(MockSession, session_id) is None:
        raise HTTPException(404, "not_found")
    overall = (
        body.overall
        if body.overall is not None
        else ielts_overall(body.fluency, body.lexical, body.grammar, body.pronunciation)
    )
    r = HumanRating(session_id=session_id, **body.model_dump(exclude={"overall"}), overall=overall)
    db.add(r)
    db.commit()
    return {"id": r.id, "overall": overall}


@router.post("/mocks/{session_id}/rescore", dependencies=admin_only)
def rescore(session_id: str, db: Session = Depends(get_db)) -> dict:
    """Повторная оценка (после смены промпта/модели или если мок упал в failed)."""
    from app.worker import enqueue_scoring

    s = db.get(MockSession, session_id)
    if s is None or s.status == "in_progress":
        raise HTTPException(400, "cannot_rescore")
    s.status, s.error = "submitted", None
    db.commit()
    enqueue_scoring(s)
    return {"status": "queued"}


@router.get("/metrics", dependencies=admin_only)
def accuracy_metrics(db: Session = Depends(get_db)) -> dict:
    """Сравнение наших баллов с разметкой преподавателей (каждая оценка человека — отдельная пара)."""
    pairs = db.execute(
        select(HumanRating, Score).join(Score, Score.session_id == HumanRating.session_id)
    ).all()
    out = {}
    for k in (*CRITERIA, "overall"):
        ours = [getattr(sc, k) for _, sc in pairs]
        human = [getattr(hr, k) for hr, _ in pairs]
        bias = round(sum(o - h for o, h in zip(ours, human, strict=True)) / len(ours), 3) if ours else None
        out[k] = {"n": len(ours), "mae": mae(ours, human), "qwk": qwk(ours, human), "bias": bias}
    # Реальные экзамены: последний оценённый мок пользователя до даты экзамена vs реальный overall
    real = []
    for ex in db.scalars(select(RealExamResult)):
        sc = db.scalar(
            select(Score)
            .join(MockSession, MockSession.id == Score.session_id)
            .where(
                MockSession.user_id == ex.user_id, MockSession.started_at <= ex.exam_date + timedelta(days=1)
            )
            .order_by(MockSession.started_at.desc())
        )
        if sc:
            real.append((sc.overall, ex.overall))
    real_out = {
        "n": len(real),
        "mae": mae([a for a, _ in real], [b for _, b in real]),
        "qwk": qwk([a for a, _ in real], [b for _, b in real]),
    }
    return {
        "human": out,
        "real_exam_overall": real_out,
        "sessions_rated": len({hr.session_id for hr, _ in pairs}),
    }


@router.get("/costs", dependencies=admin_only)
def costs(date_from: str | None = None, date_to: str | None = None, db: Session = Depends(get_db)) -> dict:
    """Себестоимость за период (даты YYYY-MM-DD, по умолчанию — последние 30 дней)."""
    now = datetime.now(UTC)
    start = datetime.fromisoformat(date_from).replace(tzinfo=UTC) if date_from else now - timedelta(days=30)
    end = (
        (datetime.fromisoformat(date_to).replace(tzinfo=UTC) + timedelta(days=1))
        if date_to
        else now + timedelta(seconds=1)
    )
    cond = (UsageEvent.created_at >= start, UsageEvent.created_at < end)
    by_op = db.execute(
        select(
            UsageEvent.provider, UsageEvent.operation, func.count(), func.sum(UsageEvent.cost_usd),
            func.sum(UsageEvent.input_tokens), func.sum(UsageEvent.output_tokens), func.sum(UsageEvent.audio_sec),
            func.sum(UsageEvent.characters),
        ).where(*cond).group_by(UsageEvent.provider, UsageEvent.operation)
    ).all()  # fmt: skip
    total = sum(r[3] or 0 for r in by_op)
    mocks_scored = db.scalar(
        select(func.count()).select_from(Score).where(Score.created_at >= start, Score.created_at < end)
    )
    return {
        "from": start.date().isoformat(),
        "to": (end - timedelta(days=1)).date().isoformat(),
        "total_usd": round(total, 4),
        "mocks_scored": mocks_scored,
        "avg_per_mock_usd": round(total / mocks_scored, 4) if mocks_scored else None,
        "by_operation": [
            {
                "provider": p, "operation": op, "calls": n, "cost_usd": round(c or 0, 4), "input_tokens": it or 0,
                "output_tokens": ot or 0, "audio_sec": round(a or 0, 1), "characters": ch or 0,
            }
            for p, op, n, c, it, ot, a, ch in by_op
        ],
    }  # fmt: skip


@router.get("/orders", dependencies=admin_only)
def list_orders(db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(Order).order_by(Order.created_at.desc()).limit(300))
    return [
        {
            "id": o.id, "user": _user_label(o.user), "user_id": o.user_id, "package_code": o.package_code, "mocks_count": o.mocks_count,
            "amount": o.amount, "currency": o.currency, "status": o.status, "provider": o.provider, "contact": o.contact,
            "created_at": o.created_at, "paid_at": o.paid_at,
        }
        for o in rows
    ]  # fmt: skip


@router.post("/orders/{order_id}/confirm", dependencies=admin_only)
def confirm_order(order_id: int, db: Session = Depends(get_db)) -> dict:
    """Ручное подтверждение оплаты (ManualProvider). Повторное нажатие ничего не начислит."""
    try:
        granted = grant_paid(db, order_id, f"manual-{order_id}")
    except PaymentError as e:
        raise HTTPException(400, str(e)) from e
    return {"granted": granted}


@router.post("/orders/{order_id}/cancel", dependencies=admin_only)
def cancel_order(order_id: int, db: Session = Depends(get_db)) -> dict:
    """Отмена заказа. Если он уже оплачен (например, подтвердили по ошибке) — моки снимаются обратно."""
    o = db.get(Order, order_id)
    if o is None:
        raise HTTPException(404, "not_found")
    if o.status not in ("created", "paid"):
        raise HTTPException(400, f"order_in_status_{o.status}")
    revoked = revoke_paid(db, o)
    o.status = "cancelled"
    db.commit()
    return {"status": o.status, "revoked_mocks": revoked}


@router.delete("/orders/{order_id}", dependencies=admin_only)
def delete_order(order_id: int, db: Session = Depends(get_db)) -> dict:
    """Удаление заказа совсем. Оплаченный заказ сначала откатывается, как при отмене."""
    o = db.get(Order, order_id)
    if o is None:
        raise HTTPException(404, "not_found")
    revoked = revoke_paid(db, o)
    db.delete(o)
    db.commit()
    return {"deleted": True, "revoked_mocks": revoked}


# --- Пользователи и вход под пользователем ------------------------------------------------------


@router.get("/users", dependencies=admin_only)
def list_users(q: str | None = None, limit: int = 100, db: Session = Depends(get_db)) -> list[dict]:
    query = select(User).order_by(User.created_at.desc())
    if q and q.strip():
        like = f"%{q.strip().lstrip('@')}%"
        cond = User.email.ilike(like) | User.name.ilike(like) | User.telegram_username.ilike(like)
        if q.strip().isdigit():
            cond = cond | (User.id == int(q.strip())) | (User.telegram_id == int(q.strip()))
        query = query.where(cond)
    users = list(db.scalars(query.limit(min(limit, 500))))
    ids = [u.id for u in users]
    mocks = dict(
        db.execute(select(MockSession.user_id, func.count()).where(MockSession.user_id.in_(ids)).group_by(MockSession.user_id)).all()
    )  # fmt: skip
    return [
        {
            "id": u.id, "label": _user_label(u), "name": u.name, "created_at": u.created_at,
            "mocks": mocks.get(u.id, 0), **_balance(u),
        }
        for u in users
    ]  # fmt: skip


def _balance(u: User) -> dict:
    # Сгоревшие платные моки не показываем — их всё равно нельзя потратить
    return {"free_mocks_left": u.free_mocks_left, "paid_mocks_left": paid_mocks_available(u)}


class BalanceIn(BaseModel):
    kind: str = Field(pattern="^(free|paid)$")
    delta: int = Field(ge=-100, le=100)


@router.post("/users/{user_id}/balance", dependencies=admin_only)
def change_balance(user_id: int, body: BalanceIn, db: Session = Depends(get_db)) -> dict:
    """Ручное начисление/снятие моков (попыток). Баланс не уходит ниже нуля.
    Платные: если остатка не было (или он сгорел), начисление открывает новый срок MOCKS_VALID_DAYS."""
    u = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if u is None:
        raise HTTPException(404, "not_found")
    if body.kind == "free":
        u.free_mocks_left = max(0, u.free_mocks_left + body.delta)
    else:
        now = datetime.now(UTC)
        left = paid_mocks_available(u, now)
        if body.delta > 0 and left == 0:
            u.paid_mocks_expire_at = now + timedelta(days=MOCKS_VALID_DAYS)
        u.paid_mocks_left = max(0, left + body.delta)
    db.commit()
    return _balance(u)


@router.post("/users/{user_id}/impersonate", dependencies=admin_only)
def impersonate(user_id: int, db: Session = Depends(get_db)) -> dict:
    """Одноразовая ссылка входа в аккаунт пользователя (как handoff, но сессия живёт IMPERSONATE_TTL)."""
    u = db.get(User, user_id)
    if u is None or u.deleted_at is not None:
        raise HTTPException(404, "not_found")
    token = tokens.sign("handoff", {"uid": user_id, "sess_ttl": tokens.IMPERSONATE_TTL}, tokens.HANDOFF_TTL)
    return {"url": f"/auth/handoff?token={token}&next=/dashboard"}
