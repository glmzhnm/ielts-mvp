#!/usr/bin/env bash
# Поднять всё dev-окружение. Работает и с docker, и с podman.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { cp .env.example .env; echo "Создан .env из .env.example"; }
if command -v docker >/dev/null && docker compose version >/dev/null 2>&1; then
  exec docker compose up --build "$@"
elif command -v podman-compose >/dev/null; then
  exec podman-compose up --build "$@"
else
  exec uvx podman-compose up --build "$@"
fi
