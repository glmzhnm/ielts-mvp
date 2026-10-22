#!/usr/bin/env bash
# Выкатка в прод на этой машине: ~/ielts-prod = клон ~/ielts-mvp.
# Использование: scripts/deploy-prod.sh [сервисы...]   (по умолчанию backend worker bot frontend)
# Миграции применяет сам backend при старте (alembic upgrade head в CMD).
set -euo pipefail

PROD="${IELTS_PROD_DIR:-$HOME/ielts-prod}"
SERVICES=("$@")
[ ${#SERVICES[@]} -eq 0 ] && SERVICES=(backend worker bot frontend)

cd "$PROD"
git pull --ff-only
# up -d --build без --force-recreate не пересоздаёт контейнеры — поэтому флаг обязателен
uvx podman-compose -f docker-compose.prod.yml -f docker-compose.selfhost.yml \
  up -d --build --force-recreate --no-deps "${SERVICES[@]}"
git log --oneline -1
