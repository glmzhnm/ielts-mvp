"""Озвучить заранее все реплики Listening, чтобы первый слушатель не ждал синтеза.

Запуск в проде после выкатки: `podman exec ielts-prod_backend_1 python -m app.practice.warm`.
Уже озвученное лежит в S3 и повторно не синтезируется.
"""

import logging

from app.practice import content
from app.services.speech import voice_item


def warm() -> tuple[int, int]:
    ok = failed = 0
    for t in content.tests("listening").values():
        for p in t["parts"]:
            for line in p["script"]:
                try:
                    item = voice_item(line["t"], t["voices"][line["v"]])
                    ok += bool(item.get("url"))
                except RuntimeError:
                    failed += 1
    return ok, failed


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    ok, failed = warm()
    print(f"listening audio: {ok} lines ready, {failed} failed")
