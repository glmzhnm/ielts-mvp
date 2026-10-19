# Деплой на один VPS (nginx + HTTPS)

Схема: VPS (Ubuntu 24.04 / AlmaLinux 10, 2 vCPU, 4 ГБ RAM хватит на старт) → nginx на хосте с сертификатом
Let's Encrypt → docker compose (`docker-compose.prod.yml`): postgres, redis, backend, worker, bot, frontend, backup.
Аудио хранится в Cloudflare R2. Порты приложений слушают только `127.0.0.1`, наружу — только nginx (80/443).

> Деплой выполняешь ты сам: в этом репозитории ничего не деплоится автоматически.

## 1. Подготовка
1. Домен: A-запись `ielts.example.kz` → IP сервера.
2. На сервере: Docker + compose plugin (`curl -fsSL https://get.docker.com | sh`), nginx, certbot, git.
3. Файрвол: открыть только 22, 80, 443.

## 2. Cloudflare R2
1. Создай бакет (например `ielts-audio`), **публичный доступ не включай** — аудио отдаётся только по
   presigned URL на 10 минут.
2. R2 → Manage API tokens → токен с правами Object Read & Write на этот бакет.
3. В `.env`:
   ```
   S3_ENDPOINT_URL=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_PUBLIC_ENDPOINT_URL=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_ACCESS_KEY=...  S3_SECRET_KEY=...  S3_BUCKET=ielts-audio  S3_REGION=auto
   ```
   CORS для бакета не нужен: аудио проигрывается тегом `<audio>`, а не через fetch.

## 3. Код и `.env`
```bash
git clone <repo> /opt/ielts && cd /opt/ielts
cp .env.example .env && nano .env
```
Обязательно в проде:
- `APP_ENV=prod` (тогда моки AI-провайдеров запрещены, а backend откажется стартовать с небезопасными настройками);
- `APP_BASE_URL=https://ielts.example.kz`, `TELEGRAM_WEBAPP_URL=https://ielts.example.kz`;
- `SECRET_KEY` — `openssl rand -hex 32`; `ADMIN_PASSWORD` — 12+ символов; `BOT_INTERNAL_TOKEN` — `openssl rand -hex 16`;
- `POSTGRES_PASSWORD` — свой, длинный;
- ключи `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AZURE_SPEECH_KEY`/`AZURE_SPEECH_REGION`, `TELEGRAM_BOT_TOKEN`/`TELEGRAM_BOT_USERNAME`,
  `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`, Google (`GOOGLE_CLIENT_ID` и `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, в Google Console
  добавь `https://ielts.example.kz` в Authorized JavaScript origins);
- SMTP для magic link (`SMTP_*`), иначе вход по email в проде не работает (ссылка только в логах);
- `SENTRY_DSN` — по желанию (ошибки backend и воркера).

## 4. Запуск
```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f backend   # миграции и сидинг выполняются при старте
curl -s http://127.0.0.1:8000/api/health
```

## 5. nginx и HTTPS
```bash
sudo cp infra/nginx.conf /etc/nginx/conf.d/ielts.conf      # замени ielts.example.kz на свой домен
# сначала получи сертификат: временно оставь только server на 80 порту или используй
sudo certbot certonly --nginx -d ielts.example.kz
sudo nginx -t && sudo systemctl reload nginx
```
Certbot сам ставит таймер продления. Важные моменты конфига: `client_max_body_size 20m` (ответы до 2 минут),
`X-Forwarded-For $remote_addr` (перезапись, а не дописывание — иначе rate limit можно обойти),
`Permissions-Policy: microphone=(self)`. `X-Frame-Options` намеренно не ставим — Telegram Web открывает Mini App во фрейме.

## 6. Telegram
1. @BotFather → бот → Bot Settings → Configure Mini App → URL `https://ielts.example.kz/dashboard`.
2. Бот сам ставит кнопку меню при старте, если `TELEGRAM_WEBAPP_URL` — https.

## 7. Бэкапы
- Сервис `backup` раз в сутки делает `pg_dump` в `./backups` (хранит 14 дней).
- **Копируй бэкапы с сервера** (сервер может умереть целиком), например cron на хосте:
  `rclone copy /opt/ielts/backups r2:ielts-backups` (отдельный приватный бакет R2).
- Восстановление:
  ```bash
  gunzip -c backups/ielts-2026-10-19_0300.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U $POSTGRES_USER $POSTGRES_DB
  ```
- Аудио живёт в R2 — отдельно бэкапить не нужно (при желании — версионирование бакета).

## 8. Обновление
```bash
cd /opt/ielts && git pull
docker compose -f docker-compose.prod.yml up -d --build    # миграции применятся при старте backend
```
Перед обновлением со сменой схемы БД сделай ручной бэкап: `docker compose -f docker-compose.prod.yml exec backup sh /backup.sh`.

## 9. Проверка после деплоя
- `https://ielts.example.kz` — лендинг; `/api/health` — `{"status":"ok"}`.
- Пройти мок с телефона в Telegram и в браузере; отчёт приходит за 30–90 с, в Telegram — уведомление.
- `/admin` → «Себестоимость» — видны реальные расходы по провайдерам.

## Self-host без root (текущий прод: 192.241.120.201, rootless podman)
Вместо nginx+certbot — Caddy, вместо R2 — SeaweedFS (`docker-compose.selfhost.yml`).
- Код: `~/ielts-prod` — клон `~/ielts-mvp`. Обновление: `cd ~/ielts-prod && git pull && uvx podman-compose -f docker-compose.prod.yml -f docker-compose.selfhost.yml up -d --build`.
- Домен `192-241-120-201.sslip.io` (DNS указывает на IP сам), аудио — `s3.<DOMAIN>`. В `.env`: `DOMAIN=...`,
  `S3_PUBLIC_ENDPOINT_URL=https://s3.<DOMAIN>`; ключи S3 те же, что в `infra/seaweedfs-s3.prod.json` (в .gitignore).
- Один раз под root (rootless не может слушать 80/443):
  `echo 'net.ipv4.ip_unprivileged_port_start=80' > /etc/sysctl.d/90-ports.conf && sysctl --system`,
  `firewall-cmd --permanent --add-service=http --add-service=https && firewall-cmd --reload`.
- Автозапуск: `systemctl --user enable ielts-prod.service` (`~/.config/systemd/user/`, нужен linger).
