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

# Сколько людей в файле; не список — ошибка.
people() {
  python3 -c 'import json,sys
rows = json.load(open(sys.argv[1]))
assert isinstance(rows, list)
print(len(rows))' "$1" 2>/dev/null
}

# Манифест читается и называет файл людей: на битом SDK отвечает «цел».
listed() {
  python3 -c 'import json,sys
files = json.load(open(sys.argv[1] + "/manifest.json"))["files"]
assert any(f["path"] == sys.argv[2] for f in files)' "${1%/}" "$SOURCE" 2>/dev/null
}

# Проверка переписывает манифест; дату вернуть, иначе старый снимок станет
# «свежим» и плановый пропустит час.
verify() {
  local snap="${1%/}" stamp code=0 count
  listed "$snap" || { echo "❌ манифест не читается или без людей: $snap" >&2; return 1; }
  stamp="$(mktemp)"
  touch -r "$snap/manifest.json" "$stamp"
  bc_verify_snapshot "$snap" || code=$?
  touch -r "$stamp" "$snap/manifest.json"
  rm -f "$stamp"
  if [ "$code" != 0 ]; then return "$code"; fi
  count="$(people "$snap/$SOURCE")" || { echo "❌ люди в снимке не читаются: $snap" >&2; return 1; }
  echo "Снимок цел, людей: $count"
}

# Сколько людей в последнем снимке, который читается; каталоги — по времени.
last_count() {
  local file
  while IFS= read -r file; do
    if people "$file"; then return; fi
  done < <(find db-backups -mindepth 3 -maxdepth 3 -path "*/$SOURCE" | sort -r)
  echo 0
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
BEFORE="$(last_count)"
refuse_fewer() {
  if [ "$FEWER" = 0 ] && [ "$1" -lt "$BEFORE" ]; then
    echo "❌ людей стало меньше: $1, в прошлом снимке — $BEFORE. docs/guides/deploy.md, «Людей не стало»" >&2
    exit 1
  fi
}
refuse_fewer "$NOW"
# По имени видно: снимки до него старше исправления.
if [ "$FEWER" = 1 ]; then REASON="${REASON}-fewer"; fi

bc_begin --service open-users --type files --backup-dir db-backups \
  --source "$SOURCE" --reason "$REASON" --trigger "${BC_TRIGGER:-service}" \
  --max-age-hours 26 --min-interval-min 60
if [ "$BC_STATE" = skip ] && [ "$FORCE" = 0 ]; then
  echo "⏭️  Пропуск: люди не менялись или снимок свежий"
  exit 10
fi

SNAP="$(bc_new_snapshot)"
# Недоделанный снимок не остаётся: его приняли бы за настоящий.
trap 'rm -rf "$SNAP"' EXIT
# Состояние источника SDK запоминает после копирования: правка между ними не
# попала бы ни в этот снимок, ни в следующий.
for _ in 1 2 3 4 5; do
  cp -p "$SOURCE" "${SNAP}/data/"
  bc_finalize "$SNAP" >/dev/null
  if cmp -s "$SOURCE" "${SNAP}/$SOURCE"; then break; fi
done
cmp -s "$SOURCE" "${SNAP}/$SOURCE" || { echo "❌ людей правят без остановки, снимок не снять: повтори" >&2; exit 1; }
verify "$SNAP" || { echo "❌ снимок не прошёл проверку: $SNAP" >&2; exit 1; }
refuse_fewer "$(people "${SNAP}/$SOURCE")"
trap - EXIT
echo "✅ Снимок: $SNAP"
