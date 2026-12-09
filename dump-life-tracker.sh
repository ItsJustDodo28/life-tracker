#!/usr/bin/env bash
set -euo pipefail
umask 077

cnf=$(mktemp)
tmp=/backup-dump/dump.sql.tmp
trap 'rm -f -- "$cnf" "$tmp"' EXIT

password=$(< /run/secrets/mysql-root-password)
password=${password//\\/\\\\}
password=${password//\"/\\\"}
printf '[client]\nuser=root\npassword="%s"\n' "$password" > "$cnf"

mysqldump --defaults-extra-file="$cnf" --protocol=socket \
  --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF \
  --routines --events --triggers --databases "${MYSQL_DATABASE:?MYSQL_DATABASE is unset}" \
  > "$tmp"

mv -f -- "$tmp" /backup-dump/dump.sql
