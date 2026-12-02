"""Тесты Reading/Listening из seed/practice/<kind>/*.json.

Формат теста (см. seed/practice/README.md): parts → groups → questions. У вопроса номер n (1–40 сквозной),
правильный ответ answer, объяснение explanation и цитата evidence из текста или записи. В mcq_multi («выбери ДВА»)
вместо n — список ns, answer — список букв. Ответы, объяснения и скрипт записи на фронт до сдачи не отдаём.
"""

import json
from functools import lru_cache

from app.config import get_settings

KINDS = ("reading", "listening")
# Поля, которые видны только после сдачи
HIDDEN_FIELDS = ("answer", "explanation", "evidence")


@lru_cache
def tests(kind: str) -> dict[str, dict]:
    """code → тест, в порядке имён файлов (academic-1, academic-2, …, general-1, …)."""
    folder = get_settings().seed_dir / "practice" / kind
    out: dict[str, dict] = {}
    for path in sorted(folder.glob("*.json")):
        t = json.loads(path.read_text(encoding="utf-8"))
        if kind == "reading":
            t.setdefault("variant", "academic")
            for p in t["parts"]:
                # Один текст — passage, несколько (секции 1–2 General Training) — passages; дальше везде список
                if "passage" in p:
                    p["passages"] = [p.pop("passage")]
        out[t["code"]] = t
    return out


def get_test(kind: str, code: str) -> dict | None:
    return tests(kind).get(code) if kind in KINDS else None


def question_numbers(q: dict) -> list[int]:
    return q.get("ns") or [q["n"]]


def part_numbers(part: dict) -> list[int]:
    return [n for g in part["groups"] for q in g["questions"] for n in question_numbers(q)]


def _public_group(g: dict) -> dict:
    return {
        **g,
        "questions": [{k: v for k, v in q.items() if k not in HIDDEN_FIELDS} for q in g["questions"]],
    }


def public_part(kind: str, part: dict) -> dict:
    out = {k: v for k, v in part.items() if k not in ("groups", "script")}
    out["groups"] = [_public_group(g) for g in part["groups"]]
    out["questions"] = len(part_numbers(part))
    if kind == "listening":
        out["lines"] = len(part["script"])  # сам текст записи — только после сдачи
    return out


def public_test(kind: str, t: dict) -> dict:
    return {
        "code": t["code"], "kind": kind, "title": t["title"], "variant": t.get("variant"), "free": t.get("free", False),
        "minutes": t["minutes"], "parts": [public_part(kind, p) for p in t["parts"]],
    }  # fmt: skip
