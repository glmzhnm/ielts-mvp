# Образ backend + worker (одна кодовая база, разные команды запуска).
# Контекст сборки — корень репо: нужны prompts/ и seed/.
FROM docker.io/library/python:3.12-slim

# ffmpeg: определение длины аудио и конвертация в WAV для Azure
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.12 /uv /usr/local/bin/uv

WORKDIR /app/backend
ENV UV_PROJECT_ENVIRONMENT=/opt/venv UV_COMPILE_BYTECODE=1 PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1
COPY backend/pyproject.toml backend/uv.lock backend/.python-version ./
RUN uv sync --frozen --no-dev

COPY backend/ ./
COPY prompts/ /app/prompts/
COPY seed/ /app/seed/

# Не root: если процесс скомпрометируют, у него меньше прав в контейнере
RUN useradd --create-home --uid 10001 app
USER app

EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && python -m app.seed && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2"]
