import pytest

from app.config import get_settings
from app.providers.llm import AnthropicLlm, MockLlm, OpenAiLlm, get_llm


@pytest.fixture
def settings(monkeypatch):
    s = get_settings()
    for k in ("llm_provider", "anthropic_api_key", "openai_api_key"):
        monkeypatch.setattr(s, k, getattr(s, k))
    return s


@pytest.mark.parametrize(
    ("provider", "anthropic_key", "openai_key", "expected"),
    [
        ("auto", "", "", MockLlm),
        ("auto", "", "sk-x", OpenAiLlm),
        ("auto", "sk-ant", "sk-x", AnthropicLlm),
        ("openai", "sk-ant", "sk-x", OpenAiLlm),
        ("mock", "", "sk-x", MockLlm),
    ],
)
def test_get_llm_selection(settings, provider, anthropic_key, openai_key, expected):
    settings.llm_provider, settings.anthropic_api_key, settings.openai_api_key = (
        provider,
        anthropic_key,
        openai_key,
    )
    assert isinstance(get_llm(), expected)


def test_openai_without_key_fails(settings):
    from app.providers.base import ProviderConfigError

    settings.llm_provider, settings.openai_api_key = "openai", ""
    with pytest.raises(ProviderConfigError):
        get_llm()
