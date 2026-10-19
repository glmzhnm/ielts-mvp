#!/bin/sh
# Бэкап Postgres: сжатый дамп в /backups, удаление копий старше KEEP_DAYS дней.
# В проде запускается сервисом backup из docker-compose.prod.yml раз в сутки.
# Восстановление: gunzip -c backups/ielts-YYYY-mm-dd_HHMM.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U $POSTGRES_USER $POSTGRES_DB
set -eu
TS=$(date +%Y-%m-%d_%H%M)
OUT="/backups/ielts-$TS.sql.gz"
pg_dump --no-owner --clean --if-exists | gzip > "$OUT.tmp"
mv "$OUT.tmp" "$OUT"
find /backups -name 'ielts-*.sql.gz' -mtime +"${KEEP_DAYS:-14}" -delete
echo "backup ok: $OUT ($(du -h "$OUT" | cut -f1))"
