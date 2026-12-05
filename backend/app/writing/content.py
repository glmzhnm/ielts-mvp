"""Задания Writing из seed/practice/writing/tasks.json (формат — seed/practice/README.md).

Вид задания (task): academic1 — график/таблица, general1 — письмо, task2 — эссе. У academic1 есть visual
с выдуманными данными: фронт рисует его, а в LLM он уходит таблицей.
"""

import json
import re
from functools import lru_cache

from app.config import get_settings

TASKS = ("academic1", "general1", "task2")
MIN_WORDS = {"academic1": 150, "general1": 150, "task2": 250}
MINUTES = {"academic1": 20, "general1": 20, "task2": 40}
TASK_NAMES = {
    "academic1": "Academic Writing Task 1 (describe visual information)",
    "general1": "General Training Writing Task 1 (letter)",
    "task2": "Writing Task 2 (essay)",
}
# Стандартный хвост задания, как в экзамене. Сам prompt его не содержит
TAILS = {
    "academic1": "Write at least 150 words.",
    "general1": "Write at least 150 words. You do NOT need to write any addresses.",
    "task2": "Give reasons for your answer and include any relevant examples from your own knowledge or "
    "experience.\n\nWrite at least 250 words.",
}

_WORD = re.compile(r"[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*")


@lru_cache
def tasks() -> dict[str, dict]:
    path = get_settings().seed_dir / "practice" / "writing" / "tasks.json"
    return {t["code"]: t for t in json.loads(path.read_text(encoding="utf-8"))["tasks"]}


def get_task(code: str) -> dict | None:
    return tasks().get(code)


def count_words(text: str) -> int:
    return len(_WORD.findall(text))


def full_prompt(task: str, prompt: str) -> str:
    """Текст задания целиком, как его видит кандидат (без графика)."""
    return f"{prompt.strip()}\n\n{TAILS[task]}"


def visual_as_text(v: dict) -> str:
    """График/таблица — таблицей в markdown: так LLM видит те же данные, что кандидат на рисунке."""
    head = (
        f"{v['title']}\n\n| | " + " | ".join(v["categories"]) + " |\n|" + "---|" * (len(v["categories"]) + 1)
    )
    rows = [f"| {s['name']} | " + " | ".join(str(x) for x in s["values"]) + " |" for s in v["series"]]
    return "\n".join([head, *rows])


def task_for_llm(task: str, prompt: str, visual: dict | None) -> str:
    text = full_prompt(task, prompt)
    if visual:
        text += f"\n\nData shown in the {v_kind(visual)}:\n{visual_as_text(visual)}"
    return text


def v_kind(visual: dict) -> str:
    return {"bar": "bar chart", "line": "line graph", "table": "table"}.get(visual["type"], "chart")
