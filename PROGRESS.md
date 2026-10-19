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

## Этап 1 — проверка записи ✅

**Сделано**
- `frontend/src/lib/recorder.ts`: `Mic` (один getUserMedia на весь экзамен) + `Recording` (MediaRecorder + VAD).
  VAD: автостоп после 2.5 с тишины после начала речи, лимит 60 с, стоп через 10 с, если речи не было.
- Страница `/mic-test`: запись, индикатор громкости, кнопка «Закончил», загрузка, показ размера, формата,
  длины по серверу и по браузеру, причины остановки и прослушивание.
- `POST /api/mic-test/upload` → кладёт файл в S3 (`mic-test/<uuid>.<ext>`), считает длину через ffprobe.
  Для webm от MediaRecorder (в заголовке нет длительности) — фолбэк через декодирование ffmpeg.
- Если микрофон недоступен (нет API или запрещён) — плашка с кнопкой «Открыть во внешнем браузере»
  (`Telegram.WebApp.openLink`). На этапе 3 эта ссылка будет переносить и логин.

**Проверить руками (веб)**
1. http://localhost:3000/mic-test → «Начать запись» → разрешить микрофон → сказать фразу → замолчать.
2. Через ~2.5 с запись остановится сама, появится зелёная плашка «Файл дошёл до сервера» и плеер.
3. Файл виден в S3: `podman exec ielts_s3_1 weed shell` или любым S3-клиентом на localhost:8333.

**Как открыть как Telegram Mini App и проверить микрофон на iOS и Android**
Telegram требует HTTPS-адрес. Для локальной проверки нужен туннель:
1. Запусти стек (`./scripts/dev.sh`) и туннель на порт 3000, например
   `cloudflared tunnel --url http://localhost:3000` (бесплатно, без аккаунта) или `ngrok http 3000`.
   Получишь адрес вида `https://xxxx.trycloudflare.com`.
2. В @BotFather: `/newbot` (если бота ещё нет) → `/mybots` → бот → *Bot Settings* → *Configure Mini App* →
   *Enable Mini App* → вставь `https://xxxx.trycloudflare.com/mic-test`.
   (Альтернатива: *Menu Button* → тот же URL.)
3. Открой бота на телефоне → кнопка Mini App (или меню) → откроется страница проверки.
4. **iOS** (Telegram ≥ 10, iOS ≥ 15): при первом нажатии «Начать запись» Telegram спросит доступ
   к микрофону. Если отказал раньше: Настройки iOS → Telegram → Микрофон. Проверь, что запись
   останавливается сама и что «Формат» = `audio/mp4` (Safari/WKWebView не умеет webm — это нормально,
   сервер принимает оба формата).
5. **Android**: формат будет `audio/webm;codecs=opus`. Если разрешение не спрашивается —
   Настройки → Приложения → Telegram → Разрешения → Микрофон.
6. Если на каком-то устройстве появилась плашка «Открыть во внешнем браузере» — нажми её и проверь
   там; запиши модель телефона и версию Telegram — это кейс для TODO.
- В `.env` для туннеля поставь `APP_BASE_URL` и `TELEGRAM_WEBAPP_URL` = адрес туннеля.

**Решения**
- **Свой энергетический VAD вместо `@ricky0123/vad-web`.** Тот тянет onnxruntime-web + wasm/onnx-модель,
  которые нужно отдельно раздавать и которые нестабильны во встроенном WebView Telegram на iOS.
  Для задачи «понять, что человек замолчал на 2–3 с» хватает RMS-энергии с адаптивным порогом шума.
  Если в шумной обстановке будет срабатывать плохо — заменить реализацию `detectLoop()`.
- Цикл VAD на `setInterval(50 мс)`, а не `requestAnimationFrame`: rAF замирает, когда WebView свёрнут.
- Формат записи выбирается по `MediaRecorder.isTypeSupported`: webm/opus → mp4 → ogg.
- Длину считает сервер (ffprobe), браузерная оценка присылается для сравнения/фолбэка.

## Этап 2 — авторизация и модели ✅

**Сделано**
- Все таблицы ТЗ + миграция Alembic (`backend/alembic/versions/*_initial_schema.py`).
- Вход:
  - **Telegram Mini App**: `POST /api/auth/telegram` — проверка подписи initData по алгоритму Telegram
    (HMAC "WebAppData" → bot token), отказ для initData старше 24 ч. Фронт логинится автоматически.
  - **Email magic link**: `POST /api/auth/email/request` → ссылка `/auth/magic?token=…` (15 мин).
    Без SMTP письмо пишется в лог backend, а в dev ссылка ещё и возвращается в ответе (`dev_link`)
    и показывается на странице входа. Если задать `SMTP_*` — уходит настоящее письмо.
  - **Google**: кнопка Google Identity Services → `POST /api/auth/google` (проверка ID token через
    tokeninfo, `aud` = `GOOGLE_CLIENT_ID`). Кнопка появляется, только если задан `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
  - **Перенос сессии во внешний браузер** (`/api/auth/handoff`): токен на 3 минуты для случая,
    когда в WebView Telegram нет микрофона.
- Сидинг `seed/questions.json` (10 вопросов: 4 × Part 1, 1 карточка Part 2, 5 × Part 3 по той же теме),
  идемпотентный по полю `code`; запускается при старте backend. Реплики экзаменатора — `seed/examiner_script.json`.
- Экран согласия `/consent` (галочка, сохраняем `consent_at`). `RequireAuth consent` не пускает дальше без него.
- Кабинет `/dashboard` (сколько моков осталось). Rate limiting на логин/magic link/загрузку (Redis, фолбэк в памяти).
- e2e-сценарий в настоящем Chromium: `e2e/auth.mjs` (вход → кабинет → согласие).

**Проверить руками**
1. http://localhost:3000/login → ввести email → нажать ссылку из зелёной плашки → кабинет «Доступно моков: 1».
2. http://localhost:3000/consent → галочка → «Продолжить».
3. Telegram: открой Mini App (см. этап 1) — вход без формы, в кабинете имя из Telegram.
   Нужен `TELEGRAM_BOT_TOKEN` в `.env` (иначе бэкенд ответит 401 — подпись не проверить).
4. Тесты: `cd backend && uv run pytest -q`; e2e: `cd e2e && npm i && node auth.mjs`.

**Решения**
- Таблицы, которых не было в ТЗ, и новые поля помечены в `models.py` словом «ДОБАВЛЕНО». Главное:
  - `mock_sessions.id` — uuid, а не число: id светится в ссылке на отчёт, перебирать его не должно быть возможно;
  - `mock_sessions.plan_json` — план вопросов фиксируется при старте мока (повторяемость, отладка);
  - `answers.mime_type`, `repeat_used`, `stt_meta_json`, `pron_json`; `questions.code` для идемпотентного сидинга;
  - `orders.mocks_count`, `orders.contact`, уникальность `(provider, provider_payment_id)` — защита от двойного начисления;
  - новая таблица `usage_events` — себестоимость по каждому вызову платного API.
- Свои подписанные токены (HMAC-SHA256, stdlib) вместо JWT-библиотеки: одна функция, поле `purpose` не даёт
  использовать magic-токен как сессионный. Сессия — 30 дней, хранится в localStorage (работает и в Mini App,
  где cookies в WebView ведут себя непредсказуемо).
- Google ID token проверяется через `oauth2.googleapis.com/tokeninfo`, без google-auth библиотеки.
- Один бесплатный мок на аккаунт; аккаунт уникален по `telegram_id` или `email`. Склейка Telegram+email — в TODO.
- Query-параметры на клиенте читаются через `useSyncExternalStore` (у `useSearchParams` в Next 16 нужен Suspense).

## Этап 3 — полный мок без оценки ✅

**Сделано**
- `backend/app/mock/flow.py` — сценарий: план (4 вопроса Part 1 из 1–2 тем, карточка Part 2,
  слоты Part 3 `bank, followup, bank, followup`), текущий шаг, приём ответов, завершение → `submitted`.
- API: `POST /api/mocks` (старт/продолжение), `GET /api/mocks/{id}/state`, `POST /api/mocks/{id}/answers`,
  `GET /api/mocks` (история), `GET /api/mocks/{id}/answers/{aid}/audio` (presigned URL только владельцу).
- TTS-адаптер (`providers/tts.py`: OpenAI / мок) + кеш озвучки в S3 по хешу (голос+модель+текст),
  ключ вопроса из банка дополнительно пишется в `questions.audio_key`.
- Экран экзамена `/mock/[id]`: экзаменатор говорит → запись с VAD → «Экзаменатор думает…» → следующий вопрос.
  Part 2: карточка, 60 с подготовки с заметками (можно начать раньше), до 120 с речи, карточка видна во время ответа.
  «Повторить вопрос» — один раз на вопрос (запись сбрасывается, вопрос звучит снова). Текст вопросов не показывается.
  Ретрай загрузки ×3, затем кнопка «Отправить ещё раз». Предупреждение при закрытии вкладки.
- Кабинет: «Начать пробный экзамен» / «Продолжить экзамен», история моков.
- e2e `e2e/mock.mjs`: настоящий Chromium, микрофон = WAV (2.5 с «речи» + 6 с тишины по кругу),
  весь экзамен проходит сам за ~75 с, включая подготовку Part 2 и повтор вопроса.

**Проверить руками**
1. Кабинет → «Начать пробный экзамен» → «Начать экзамен» → отвечать вслух, молчать 2–3 с после ответа.
2. Без ключа OpenAI вопросы озвучивает браузер (speechSynthesis) — только в dev. С ключом — голос OpenAI.
3. После последнего ответа — «Экзамен завершён». В БД: `select status from mock_sessions` → `submitted`.
4. e2e: `cd e2e && node mock.mjs` (если упирается в rate limit после многих прогонов —
   `podman exec ielts_redis_1 sh -c "redis-cli --scan --pattern 'rl:*' | xargs -r redis-cli del"`).

**Решения**
- Мок списывается при старте (атомарный `UPDATE … WHERE остаток > 0`), незаконченный мок в течение 3 ч
  продолжается без нового списания. Так нельзя «бесконечно начинать бесплатный».
- Порядок шагов строго последовательный, сервер принимает только ожидаемый шаг (409 на чужой);
  повторная отправка уже принятого ответа идемпотентна (ретраи после обрыва сети).
- Решение по каждому слоту Part 3 (follow-up или вопрос из банка) сохраняется в `plan_json.resolved` —
  обновление страницы не меняет вопрос.
- Текст вопроса отдаётся клиенту только при мок-TTS (чтобы браузер его озвучил). В реальном режиме — только аудио.
- Без мок-TTS в prod: провайдер «mock» в `APP_ENV=prod` падает при выборе (`providers/base.py`).
- Тишина = конец ответа: Part 1 — 2.5 с, Part 2 — 5 с (люди дольше думают в монологе), Part 3 — 3 с.
  Лимиты длины: 60 / 120 / 90 с. Если речи нет 10–20 с — ответ закрывается (пустой ответ тоже сохраняется).
- Реплики экзаменатора (приветствие, вступление к Part 2/3, финал) — в `seed/examiner_script.json`.
