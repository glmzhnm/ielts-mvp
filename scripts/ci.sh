#!/usr/bin/env bash
# Базовый CI: линтеры + тесты всех частей. Запуск: ./scripts/ci.sh
# Ничего не требует, кроме uv и node (node можно положить в .tools/node — см. CLAUDE.md).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ -d "$ROOT/.tools/node/bin" ] && export PATH="$ROOT/.tools/node/bin:$PATH"

echo "== backend: ruff + pytest"
(cd "$ROOT/backend" && uv run ruff check . && uv run ruff format --check . && uv run pytest -q)

echo "== bot: ruff + pytest"
(cd "$ROOT/bot" && uv run ruff check . && uv run ruff format --check . && uv run pytest -q)

echo "== frontend: eslint + tsc"
(cd "$ROOT/frontend" && npx eslint . && npx tsc --noEmit)

echo "CI OK"
