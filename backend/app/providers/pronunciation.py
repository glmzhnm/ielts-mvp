"""Оценка произношения. Сейчас — заглушка «нет провайдера»; Azure подключается на этапе 5.

Формат результата для одного ответа:
  {"pron_score", "accuracy", "fluency", "prosody": 0-100, "word_count": int,
   "problem_words": [{"index": позиция слова в расшифровке, "word", "accuracy", "error_type"}]}
"""


class PronunciationProvider:
    name = "none"

    def assess(self, answer, session_id: str | None) -> dict | None:
        return None


def get_pronunciation() -> PronunciationProvider:
    return PronunciationProvider()
