# PROGRESS

Журнал этапов: что сделано, как проверить руками, какие решения приняты.

## Что нужно от владельца (сводка)
- [ ] Ключи в `.env`: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AZURE_SPEECH_KEY`(+регион), `TELEGRAM_BOT_TOKEN`(+username), `GOOGLE_CLIENT_ID` (+`NEXT_PUBLIC_GOOGLE_CLIENT_ID`). Без них работают моки.
- [ ] Официальный текст band descriptors → `prompts/descriptors.md` (сейчас там рабочая выжимка).

---

## Этап 0 — каркас ✅

**Сделано**
- Монорепо: `frontend/` (Next.js 16 + TS + Tailwind 4), `backend/` (FastAPI, uv), `bot/` (aiogram, uv), `prompts/`, `seed/`, `scripts/`, `infra/`.
- `docker-compose.yml`: postgres, redis, s3, backend, worker, bot, frontend. Код монтируется томами (hot reload).
- Healthcheck `GET /api/health` (проверяет БД).
- Линтеры: ruff (backend, bot), eslint + tsc (frontend). CI-скрипт `scripts/ci.sh`.
- `CLAUDE.md`, `TODO.md`, `.env.example`.

**Проверить руками**
1. `./scripts/dev.sh` (или `docker compose up --build`).
2. http://localhost:8000/api/health → `{"status":"ok","db":"ok"}`; http://localhost:3000 → «Бэкенд на связи».
3. `./scripts/ci.sh` → `CI OK`.

**Решения**
- **SeaweedFS вместо MinIO в dev.** MinIO перестал публиковать образы (docker.io и quay.io отдают access denied). SeaweedFS — Apache 2.0, S3 API, проверены put/get/presigned URL. В проде всё равно R2, код работает через обычный boto3, так что замена прозрачна.
- **uv** для Python-зависимостей (lock-файл, быстрые сборки). Python 3.12 по ТЗ.
- **Next.js 16**: выключил `cacheComponents`/`partialPrefetching` из шаблона — приложение в основном клиентское (запись звука, токен в localStorage), серверный кеш тут только мешает. Включил `output: "standalone"` для компактного прод-образа.
- `/api/*` на фронте проксируется в backend через `rewrites` — один origin, нет CORS, и Mini App, и веб ходят на один домен.
- Шрифты — системные (без загрузки Google Fonts при сборке; Geist из шаблона без кириллицы).
- Node.js на этой машине стоит в `.tools/node` внутри проекта (gitignore), а не глобально.
- Комментарии в `.env.example` — отдельными строками: inline-комментарии по-разному парсят docker compose / podman-compose / dotenv.
