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
COMMIT="${1:?укажи коммит main}"

PEOPLE=0
if [ -e data/user.user.json ]; then
  bash scripts/backup.sh pre-deploy --force
  PEOPLE=1
fi

git fetch origin main
git merge-base --is-ancestor "$COMMIT" origin/main || {
  echo "❌ коммит не из main: $COMMIT" >&2
  exit 1
}
git checkout --detach "$COMMIT"

# Bun сервера старше разработческого и не читает его bun.lock. Без --production:
# dmg-core стоит в devDependencies.
rm -f bun.lock
trap 'git checkout -q -- bun.lock' EXIT
bun install --no-save

if [ "$PEOPLE" = 0 ]; then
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
