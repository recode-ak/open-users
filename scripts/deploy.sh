#!/usr/bin/env bash
# Выкатка сервиса: снимок → код → зависимости → перезапуск → проверка.
# Запускается в каталоге сервиса, только с «да» владельца.
#
#   bash scripts/deploy.sh <хеш коммита main>
#
# Тег и ветка не годятся: в теге только состав пакета, а локальный main после
# клонирования не двигается.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
export PATH="${HOME}/.bun/bin:${PATH}"
PEOPLE="data/user.user.json"
HEALTH="http://127.0.0.1:4519/health"
LOST="docs/guides/deploy.md, «Людей не стало»"

fail() {
  echo "❌ $*" >&2
  exit 1
}

# Перезапуск снял бы защиту сервиса: сколько людей было, помнит только процесс.
refuse_lost() {
  # Работал ли здесь сервис: журнал операций или снимки людей.
  if [ ! -e "$PEOPLE" ] && { [ -e data/oplog ] || compgen -G "db-backups/*/$PEOPLE" >/dev/null; }; then
    fail "сервис здесь работал, а файла людей нет — $LOST"
  fi
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$HEALTH" || true)"
  if [ "$code" = 503 ]; then
    fail "сервис не отдаёт людей; не перезапускай его — $LOST"
  fi
}

checkout() {
  local commit="$1" previous
  [[ "$commit" =~ ^[0-9a-f]{7,40}$ ]] || fail "нужен хеш коммита main: $commit"
  refuse_lost
  if [ -e "$PEOPLE" ]; then
    bash scripts/backup.sh pre-deploy --force
  fi
  previous="$(git rev-parse HEAD)"
  git fetch origin main
  git merge-base --is-ancestor "$commit" origin/main || fail "коммит не из main: $commit"
  git checkout --detach "$commit"
  # Дальше — шаги новой версии, а не той, с которой начали.
  exec bash scripts/deploy.sh --install "$previous"
}

# Свой Bun в каталоге сервиса, версия — .bun-version: обновление общего Bun
# сервис не задевает. Bun старше 1.4 не ставит dmg-core: ищет его в npm.
dependencies() {
  local version bun="$PWD/.tools/node_modules/.bin/bun"
  version="$(cat .bun-version)"
  if [ "$("$bun" --version 2>/dev/null)" != "$version" ]; then
    mkdir -p .tools
    echo '{"private":true}' > .tools/package.json
    (cd .tools && bun add "bun@${version}")
  fi
  # Без --production: dmg-core стоит в devDependencies.
  "$bun" install --frozen-lockfile
}

# Не «кто-то ответил на порту», а «ответил наш процесс».
healthy() {
  [ "$(curl -sf --max-time 2 "$HEALTH")" = "жив" ] && [ "$(status_of open-users)" = online ]
}

status_of() {
  pm2 jlist 2>/dev/null | python3 -c '
import json, sys
apps = json.loads(sys.stdin.read().strip().splitlines()[-1])
print(next((a["pm2_env"]["status"] for a in apps if a["name"] == sys.argv[1]), ""))
' "$1"
}

# pm2 save запоминает всех: остановленный сосед после перезагрузки не поднялся бы.
save_processes() {
  local stopped
  stopped="$(pm2 jlist 2>/dev/null | python3 -c '
import json, sys
apps = json.loads(sys.stdin.read().strip().splitlines()[-1])
print(", ".join(a["name"] for a in apps if a["pm2_env"]["status"] != "online"))
')"
  if [ -z "$stopped" ]; then
    pm2 save >/dev/null
  else
    echo "⚠️  pm2 save не сделан, остановлены: $stopped. Сделай сам, когда все нужные работают"
  fi
}

install() {
  local previous="$1"
  # Отдельным процессом: внутри `if` bash не остановился бы на первой ошибке.
  if ! bash scripts/deploy.sh --dependencies; then
    echo "Зависимости не встали — возвращаю $previous" >&2
    git checkout --detach "$previous"
    bash scripts/deploy.sh --dependencies || fail "прежние зависимости тоже не встали: сервис не перезапускай, повтори bash scripts/deploy.sh $previous"
    fail "выкатка отменена, работает прежняя версия"
  fi
  if [ ! -e "$PEOPLE" ]; then
    echo "Код на месте, людей нет: сначала приём (docs/guides/deploy.md), затем pm2 startOrRestart pm2.config.cjs"
    return
  fi
  pm2 startOrRestart pm2.config.cjs --update-env
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    sleep 1
    if healthy; then
      save_processes
      echo "✅ open-users: $(git log --oneline -1)"
      return
    fi
  done
  echo "Журнал: pm2 logs open-users --lines 50. Вернуть прежнюю версию: bash scripts/deploy.sh $previous" >&2
  fail "сервис не поднялся"
}

case "${1:-}" in
  --install) install "$2" ;;
  --dependencies) dependencies ;;
  *) checkout "${1:-}" ;;
esac
