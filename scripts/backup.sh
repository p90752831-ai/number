#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PGSERVICE:?Use a private PostgreSQL service file with TLS verification}"
: "${AGE_RECIPIENT:?Set the public age recipient}"
: "${BACKUP_DIR:?Use a protected directory outside the web root and repository}"
test -d "$BACKUP_DIR"
out=$(mktemp "$BACKUP_DIR/number-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
trap 'rm -f -- "$out"' EXIT
pg_dump --format=custom --no-owner --no-acl --schema=public --schema=number_internal --schema=auth | age -r "$AGE_RECIPIENT" > "$out"
test -s "$out"
mv "$out" "$out.dump.age"
trap - EXIT
