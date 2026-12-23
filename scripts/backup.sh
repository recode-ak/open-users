#!/usr/bin/env bash
# Снимок людей сервиса — контракт бэкапа (backup.contract), SDK — server-ops.
#
# Сервис заменяет файл людей целиком (rename), поэтому копия файла при
# работающем сервисе — всегда целый снимок. Журнал операций в снимок не входит.
#
#   bash scripts/backup.sh [причина] [--force]   # scheduled, pre-deploy, manual…
#   bash scripts/backup.sh --verify <снимок>
#
# Коды: 0 — снимок создан, 10 — данные не менялись, 1 — ошибка.
set -euo pipefail
umask 077

cd "$(dirname "${BASH_SOURCE[0]}")/.."
SDK_DIR="${BACKUP_SDK_DIR:-${HOME}/server-ops}"
# shellcheck source=/dev/null
source "${SDK_DIR}/lib/backup-contract.sh"

SOURCE="data/user.user.json"
REASON="manual"
FORCE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --force) FORCE=1 ;;
    --verify) bc_verify_snapshot "${2:?укажи каталог снимка}"; exit ;;
    -*) echo "неизвестная опция: $1" >&2; exit 1 ;;
    *) REASON="$1" ;;
  esac
  shift
done

# Пропавший или пустой файл — потеря людей: снимок с него вытеснил бы целые.
if ! python3 -c 'import json,sys; sys.exit(not json.load(open(sys.argv[1])))' "$SOURCE" 2>/dev/null; then
  echo "❌ людей нет или файл не читается: $SOURCE" >&2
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
cp -p "$SOURCE" "${SNAP}/data/"
bc_finalize "$SNAP" >/dev/null
bc_verify_snapshot "$SNAP" || { echo "❌ снимок не прошёл проверку: $SNAP" >&2; exit 1; }
echo "✅ Снимок: $SNAP"
