#!/usr/bin/env bash
# Выкатка сервиса: снимок → код → зависимости → перезапуск → проверка.
# Запускается в каталоге сервиса, только с «да» владельца.
#
#   bash scripts/deploy.sh <коммит main>
#
# Тег не годится: в нём только состав пакета, без раннера и скриптов.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
export PATH="${HOME}/.bun/bin:${PATH}"

if [ "${1:-}" != --install ]; then
  COMMIT="${1:?укажи коммит main}"
  if [ -e data/user.user.json ]; then
    bash scripts/backup.sh pre-deploy --force
  fi
  git fetch origin main
  git merge-base --is-ancestor "$COMMIT" origin/main || {
    echo "❌ коммит не из main: $COMMIT" >&2
    exit 1
  }
  git checkout --detach "$COMMIT"
  # Дальше — шаги новой версии, а не той, с которой начали.
  exec bash scripts/deploy.sh --install
fi

# Свой Bun в каталоге сервиса, версия — .bun-version: общий Bun сервера старше,
# не читает bun.lock и не ставит dmg-core (ищет его в npm). Соседей не трогает.
VERSION="$(cat .bun-version)"
BUN="$PWD/.tools/node_modules/.bin/bun"
if [ "$("$BUN" --version 2>/dev/null)" != "$VERSION" ]; then
  mkdir -p .tools
  echo '{"private":true}' > .tools/package.json
  (cd .tools && bun add "bun@${VERSION}")
fi
# Без --production: dmg-core стоит в devDependencies.
"$BUN" install --frozen-lockfile

if [ ! -e data/user.user.json ]; then
  echo "Код на месте, людей нет: сначала приём (docs/guides/deploy.md), затем pm2 startOrRestart pm2.config.cjs"
  exit 0
fi

pm2 startOrRestart pm2.config.cjs --update-env
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf --max-time 2 "http://127.0.0.1:4519/health" >/dev/null; then
    echo "✅ open-users: $(git log --oneline -1)"
    exit 0
  fi
  sleep 1
done
echo "❌ сервис не ответил: pm2 logs open-users" >&2
exit 1
