"""LLM-адаптер. Реализации: Anthropic Claude, OpenAI (обе — structured outputs) и мок.

Единственный метод: complete(prompt, schema) -> экземпляр Pydantic-схемы. JSON проверяется по схеме;
если ответ не прошёл валидацию — один повтор (как требует ТЗ), затем ошибка.

Про temperature 0 из ТЗ: у текущих моделей Claude (Opus 5.5) параметры сэмплирования убраны
(temperature даёт 400). Стабильность обеспечиваем строгой схемой ответа и фиксированным промптом.
"""

import logging
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from app import pricing
from app.config import get_settings
from app.providers.base import resolve
from app.services import usage

log = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class LlmError(RuntimeError):
    pass


class LlmProvider:
    name = "base"

    def complete(
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        operation: str,
        session_id: str | None = None,
        fast: bool = False,
        max_tokens: int = 16000,
        timeout: float | None = None,
    ) -> T:
        raise NotImplementedError

    def model_id(self, fast: bool = False) -> str:
        return "mock"


class AnthropicLlm(LlmProvider):
    name = "anthropic"

    def __init__(self):
        import anthropic

        s = get_settings()
        self.s = s
        self.client = anthropic.Anthropic(
            api_key=s.anthropic_api_key, max_retries=1, timeout=s.llm_timeout_sec
        )

    def model_id(self, fast: bool = False) -> str:
        return self.s.llm_fast_model if fast else self.s.llm_model

    def complete(self, *, system, user, schema, operation, session_id=None, fast=False, max_tokens=16000,
                 timeout=None):  # fmt: skip
        import anthropic

        model = self.model_id(fast)
        effort = self.s.llm_fast_effort if fast else self.s.llm_effort
        kwargs: dict = {}
        # effort поддерживают Opus/Sonnet; Haiku 4.5 отвечает на него ошибкой — для него не передаём
        if not model.startswith("claude-haiku"):
            kwargs["output_config"] = {"effort": effort}
        if self.s.llm_fallbacks:
            # Если классификатор безопасности отклонит запрос, API сам повторит его на другой модели
            kwargs |= {"betas": ["server-side-fallback-2026-07-01"], "fallbacks": self.s.llm_fallbacks}
        client = self.client.with_options(timeout=timeout) if timeout else self.client
        last_err: Exception | None = None
        for attempt in range(2):  # первый запрос + один повтор при невалидном JSON
            try:
                resp = client.beta.messages.parse(
                    model=model,
                    max_tokens=max_tokens,
                    system=system,
                    messages=[{"role": "user", "content": user}],
                    output_format=schema,
                    **kwargs,
                )
            except anthropic.APIStatusError as e:
                raise LlmError(f"anthropic {e.status_code}: {e.message}") from e
            except anthropic.APIConnectionError as e:
                raise LlmError(f"anthropic connection: {e}") from e
            except ValidationError as e:  # SDK валидирует JSON по схеме при parse
                last_err = e
                log.warning("LLM %s: invalid JSON (attempt %s): %s", operation, attempt + 1, e)
                continue
            usage.record(
                provider="anthropic",
                operation=operation,
                session_id=session_id,
                model=model,
                input_tokens=resp.usage.input_tokens,
                output_tokens=resp.usage.output_tokens,
                cost_usd=pricing.llm_cost(model, resp.usage.input_tokens, resp.usage.output_tokens),
            )
            if resp.stop_reason == "refusal":
                raise LlmError("refusal")
            if resp.stop_reason == "max_tokens":
                last_err = LlmError("max_tokens")
                continue
            if resp.parsed_output is None:
                last_err = LlmError("empty parsed output")
                continue
            return resp.parsed_output
        raise LlmError(f"LLM {operation} failed after retry: {last_err}")


class OpenAiLlm(LlmProvider):
    """OpenAI Responses API со structured outputs (strict JSON Schema строится SDK из Pydantic)."""

    name = "openai"

    def __init__(self):
        import openai

        s = get_settings()
        self.s = s
        self.client = openai.OpenAI(api_key=s.openai_api_key, max_retries=1, timeout=s.llm_timeout_sec)

    def model_id(self, fast: bool = False) -> str:
        return self.s.openai_llm_fast_model if fast else self.s.openai_llm_model

    def complete(self, *, system, user, schema, operation, session_id=None, fast=False, max_tokens=16000,
                 timeout=None):  # fmt: skip
        import openai

        model = self.model_id(fast)
        effort = self.s.llm_fast_effort if fast else self.s.llm_effort
        client = self.client.with_options(timeout=timeout) if timeout else self.client
        last_err: Exception | None = None
        for attempt in range(2):  # первый запрос + один повтор при невалидном JSON
            try:
                resp = client.responses.parse(
                    model=model,
                    instructions=system,
                    input=user,
                    text_format=schema,
                    reasoning={"effort": effort},
                    max_output_tokens=max_tokens,
                )
            except openai.APIStatusError as e:
                raise LlmError(f"openai {e.status_code}: {e.message}") from e
            except openai.APIConnectionError as e:
                raise LlmError(f"openai connection: {e}") from e
            except ValidationError as e:
                last_err = e
                log.warning("LLM %s: invalid JSON (attempt %s): %s", operation, attempt + 1, e)
                continue
            if resp.usage:
                usage.record(
                    provider="openai",
                    operation=operation,
                    session_id=session_id,
                    model=model,
                    input_tokens=resp.usage.input_tokens,
                    output_tokens=resp.usage.output_tokens,
                    cost_usd=pricing.llm_cost(model, resp.usage.input_tokens, resp.usage.output_tokens),
                )
            if resp.status == "incomplete":
                reason = resp.incomplete_details.reason if resp.incomplete_details else "unknown"
                if reason == "content_filter":
                    raise LlmError("refusal")
                last_err = LlmError(f"incomplete: {reason}")
                continue
            if resp.output_parsed is None:  # отказ модели тоже приходит без parsed
                last_err = LlmError("empty parsed output")
                continue
            return resp.output_parsed
        raise LlmError(f"LLM {operation} failed after retry: {last_err}")


class MockLlm(LlmProvider):
    """Детерминированные ответы без сети — чтобы весь пайплайн работал в dev без ключа.

    Логика мок-ответов — в app/scoring/mock_llm.py (там же видно, какие поля ждёт пайплайн).
    """

    name = "mock"

    def complete(self, *, system, user, schema, operation, session_id=None, fast=False, max_tokens=16000,
                 timeout=None):  # fmt: skip
        from app.scoring.mock_llm import mock_response

        return schema.model_validate(mock_response(schema.__name__, user))


def get_llm() -> LlmProvider:
    s = get_settings()
    choice = s.llm_provider
    if choice == "auto":
        # Claude, если есть его ключ; иначе OpenAI; иначе мок (resolve запретит мок в prod)
        choice = "anthropic" if s.anthropic_api_key else "openai" if s.openai_api_key else "auto"
    if choice == "openai":
        resolve("llm", choice, "openai", bool(s.openai_api_key))
        return OpenAiLlm()
    name = resolve("llm", choice, "anthropic", bool(s.anthropic_api_key))
    return AnthropicLlm() if name == "anthropic" else MockLlm()
