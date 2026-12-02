"""Примерные цены провайдеров для учёта себестоимости (USD). ПРОВЕРЬ актуальные цены и поправь.

Цена хранится здесь, а не в .env: это не секрет, и её удобно видеть рядом с расчётом.
"""

# LLM: цена за 1M токенов (input, output)
LLM_PRICES = {
    "claude-opus-5-5": (4.00, 20.00),
    "claude-sonnet-5-5": (2.00, 10.00),
    "claude-haiku-4-5": (1.00, 5.00),
    # OpenAI: цены не сверены с прайсом — ПРОВЕРЬ на openai.com/api/pricing
    "gpt-5.5": (1.25, 10.00),
    "gpt-5.4-mini": (0.25, 2.00),
}
STT_PER_MIN = {"whisper-1": 0.006}
TTS_PER_1M_CHARS = {"tts-1": 15.0, "tts-1-hd": 30.0}
AZURE_PRON_PER_HOUR = 1.30  # распознавание + pronunciation assessment, стандартный тариф
AZURE_TTS_PER_1M_CHARS = 16.0  # нейронные голоса, стандартный тариф


def llm_cost(model: str, input_tokens: int, output_tokens: int) -> float:
    pin, pout = LLM_PRICES.get(model, (4.00, 20.00))
    return (input_tokens * pin + output_tokens * pout) / 1_000_000


def stt_cost(model: str, seconds: float) -> float:
    return STT_PER_MIN.get(model, 0.006) * seconds / 60


def tts_cost(model: str, chars: int) -> float:
    return TTS_PER_1M_CHARS.get(model, 15.0) * chars / 1_000_000


def azure_pron_cost(seconds: float) -> float:
    return AZURE_PRON_PER_HOUR * seconds / 3600


def azure_tts_cost(chars: int) -> float:
    return AZURE_TTS_PER_1M_CHARS * chars / 1_000_000
