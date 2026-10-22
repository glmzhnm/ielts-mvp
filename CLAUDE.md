# CLAUDE.md — AI IELTS Speaking Examiner (MVP)

Полное ТЗ: `ielts-mvp-claude-code-prompt.md`. Журнал этапов и решений: `PROGRESS.md`. Отложенное: `TODO.md`.

## Текущий этап
Все этапы 0–8 готовы (MVP). Дальше — задачи из TODO.md. Деплой — DEPLOY.md (только по команде владельца).

## Архитектура
```
frontend/  Next.js 16 (App Router, TS, Tailwind 4). Веб + Telegram Mini App в одном приложении.
           /api/* проксируется на backend (rewrites в dev, nginx в проде).
backend/   FastAPI + SQLAlchemy 2 + Alembic + Pydantic v2. Все роуты под /api.
           Тот же образ запускает RQ-воркер оценки (очередь "scoring").
bot/       aiogram 3: /start с кнопкой Mini App. Уведомления "отчёт готов" шлёт воркер через Bot API.
prompts/   Все промпты LLM отдельными файлами (descriptors.md — официальные дескрипторы, вставляет владелец).
seed/      questions.json — банк вопросов.
scripts/   ci.sh (линтеры+тесты), dev.sh (поднять всё).
e2e/       сценарии Playwright против запущенного стека.
infra/     конфиги инфраструктуры (dev S3).
```
Инфраструктура в docker-compose: postgres, redis, s3 (SeaweedFS, S3-совместимый), backend, worker, bot, frontend.

## Команды
- Всё поднять: `./scripts/dev.sh` (docker compose или podman-compose; создаст .env из .env.example).
  Фронт: http://localhost:3000, API: http://localhost:8000/api/docs, S3: http://localhost:8333.
- CI локально: `./scripts/ci.sh`.
- e2e в Chromium (микрофон подменяется WAV): `cd e2e && npm i && npx playwright install chromium && node auth.mjs`.
  На этой машине браузеры лежат в `.tools/pw-browsers` (`PLAYWRIGHT_BROWSERS_PATH`).
- Backend локально: `cd backend && uv sync && uv run pytest`, `uv run ruff check . && uv run ruff format .`.
- Оценить папку с аудио без фронта: `cd backend && uv run python scripts/score_folder.py <папка>`.
- Воркер не перезагружается сам: после правок пайплайна `podman restart ielts_worker_1`.
- Прод (на этой машине): `scripts/deploy-prod.sh [сервисы]` — git pull в ~/ielts-prod + пересборка с --force-recreate. Подробности в DEPLOY.md.
- Новая миграция: `cd backend && uv run alembic revision --autogenerate -m "..."` (нужен доступный Postgres в DATABASE_URL).
- Frontend: `cd frontend && npm install && npm run dev`. Node в этой машине лежит в `.tools/node/bin` (не глобально):
  `export PATH=$PWD/.tools/node/bin:$PATH`.

## Пайплайн оценки
`backend/app/scoring/pipeline.py` — STT → признаки (`features.py`, `lexical.py`) → LLM грамматика →
LLM баллы → калибровка (`calibration.py`) → округление (`rounding.py`) → LLM отчёт. Не знает про БД.
Воркер `worker.py` грузит ответы из БД/S3 и сохраняет `scores`. Схемы ответов LLM — `scoring/schemas.py`.

## Соглашения
- Секреты только в `.env`; список переменных — `.env.example`. Пустой ключ провайдера = мок (запрещено в prod).
- Внешние AI-сервисы — за адаптерами в `backend/app/providers/`, выбор через `*_PROVIDER` в .env.
- Промпты не в коде, а в `prompts/*.md`.
- Тексты интерфейса только через `t("ключ")` из `frontend/src/i18n` (ru.ts — источник ключей; kk.ts и en.ts обязаны
  содержать все ключи — иначе tsc упадёт). Язык — cookie `lang` (иначе Accept-Language), переключатель в шапке.
  Серверные компоненты берут переводчик через `await getT()` из `@/i18n/server`, клиентские — глобальный `t()`.
- Next.js 16 отличается от старых версий: перед изменениями смотри `frontend/node_modules/next/dist/docs/`.
- После каждого этапа: тесты, `./scripts/ci.sh`, git commit, запись в PROGRESS.md.
- Не делать git push / деплой без команды владельца.
