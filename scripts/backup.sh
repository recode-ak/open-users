#!/usr/bin/env bash
# Снимок людей сервиса — контракт бэкапа (backup.contract), SDK — server-ops.
#
# Сервис заменяет файл людей целиком (rename), поэтому копия файла при
# работающем сервисе — всегда целый снимок. Журнал операций в снимок не входит.
#
#   bash scripts/backup.sh [причина] [--force] [--fewer]   # scheduled, pre-deploy, manual…
#   bash scripts/backup.sh --verify <снимок>
#
# --fewer — людей меньше, чем в прошлом снимке, и это верно: после восстановления.
# Коды: 0 — снимок создан, 10 — данные не менялись или людей ещё не принимали, 1 — ошибка.
set -euo pipefail
umask 077

cd "$(dirname "${BASH_SOURCE[0]}")/.."
SDK_DIR="${BACKUP_SDK_DIR:-${HOME}/server-ops}"
# shellcheck source=/dev/null
source "${SDK_DIR}/lib/backup-contract.sh"

SOURCE="data/user.user.json"

# Проверка переписывает манифест; дату вернуть, иначе старый снимок станет
# «свежим» и плановый пропустит час.
verify() {
  local manifest="${1%/}/manifest.json" stamp code=0
  stamp="$(mktemp)"
  if [ -f "$manifest" ]; then touch -r "$manifest" "$stamp"; fi
  bc_verify_snapshot "$1" || code=$?
  if [ -f "$manifest" ]; then touch -r "$stamp" "$manifest"; fi
  rm -f "$stamp"
  return "$code"
}

# Сколько людей в файле; не список — ошибка.
people() {
  python3 -c 'import json,sys
rows = json.load(open(sys.argv[1]))
assert isinstance(rows, list)
print(len(rows))' "$1" 2>/dev/null
}

REASON="manual"
FORCE=0
FEWER=0
while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1 ;;
    --fewer) FEWER=1 ;;
    --verify) verify "${2:?укажи каталог снимка}"; exit ;;
    -*) echo "неизвестная опция: $1" >&2; exit 1 ;;
    *) REASON="$1" ;;
  esac
  shift
done

# Ни журнала операций, ни снимков — сервис здесь ещё не работал.
if [ ! -e "$SOURCE" ] && [ ! -e data/oplog ] && ! compgen -G "db-backups/*/$SOURCE" >/dev/null; then
  echo "⏭️  Людей ещё не принимали"
  exit 10
fi
# Пропавший, пустой или похудевший файл — потеря людей (их не удаляют): снимок
# с него вытеснил бы целые.
NOW="$(people "$SOURCE" || true)"
if [ "${NOW:-0}" = 0 ]; then
  echo "❌ людей нет или файл не читается: $SOURCE" >&2
  exit 1
fi
# По имени каталога, то есть по времени снимка.
mkdir -p db-backups
LAST="$(find db-backups -mindepth 3 -maxdepth 3 -path "*/$SOURCE" | sort | tail -1)"
BEFORE="$([ -z "$LAST" ] || people "$LAST" || true)"
if [ "$FEWER" = 0 ] && [ "$NOW" -lt "${BEFORE:-0}" ]; then
  echo "❌ людей стало меньше: $NOW, в снимке ${LAST%%/data/*} — $BEFORE. docs/guides/deploy.md, «Людей не стало»" >&2
  exit 1
fi

bc_begin --service open-users --type files --backup-dir db-backups \
  --source "$SOURCE" --reason "$REASON" --trigger "${BC_TRIGGER:-service}" \
  --max-age-hours 26 --min-interval-min 60
if [ "$BC_STATE" = skip ] && [ "$FORCE" = 0 ]; then
  echo "⏭️  Пропуск: люди не менялись или снимок свежий"
  exit 10
fi

SNAP="$(bc_new_snapshot)"
# Состояние источника SDK запоминает после копирования: правка между ними не
# попала бы ни в этот снимок, ни в следующий.
for _ in 1 2 3 4 5; do
  cp -p "$SOURCE" "${SNAP}/data/"
  bc_finalize "$SNAP" >/dev/null
  if cmp -s "$SOURCE" "${SNAP}/$SOURCE"; then break; fi
done
bc_verify_snapshot "$SNAP" || { echo "❌ снимок не прошёл проверку: $SNAP" >&2; exit 1; }
echo "✅ Снимок: $SNAP"
