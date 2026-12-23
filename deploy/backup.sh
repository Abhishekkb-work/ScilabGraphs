#!/bin/bash
# Copies the accounts and every user's files, and keeps the last 7 days. Works while the site is running.
# The copies are on the same server, so they help with mistakes, not with losing the server itself.
set -euo pipefail
DATA=${SW_DATA:-/opt/scilab-web/data}; STATE=${SW_STATE:-/opt/scilab-web/state}; OUT=${SW_BACKUPS:-/opt/scilab-web/backups}
umask 077; mkdir -p "$OUT"
[ "$(df -BM --output=avail "$OUT" | tail -1 | tr -dc 0-9)" -ge 4000 ] || { echo "Not enough free disk space for a backup." >&2; exit 1; }
D="$OUT/$(date +%F)"; T=$(mktemp -d "$OUT/.part.XXXX")
trap 'umount "$T/m" 2>/dev/null || true; rm -rf "$T"' EXIT
mkdir "$T/m" "$T/out"
[ ! -f "$STATE/accounts.db" ] || node -e 'const{DatabaseSync}=require("node:sqlite");new DatabaseSync(process.argv[1]).prepare("VACUUM INTO ?").run(process.argv[2])' "$STATE/accounts.db" "$T/out/accounts.db"
bad=0
for img in "$DATA"/users/*.img; do
  [ -e "$img" ] || continue; u=$(basename "$img" .img); from="$DATA/mnt/$u"; f="$T/out/$u.tar.gz"
  # An image that is not in use is copied first, so the original is never mounted twice.
  if ! mountpoint -q "$from"; then cp --sparse=always "$img" "$T/copy.img"; mount -o loop,nodev,nosuid,noexec "$T/copy.img" "$T/m" || { bad=1; continue; }; from="$T/m"; fi
  # tar reports 1 when a file changed while it was being read, which is fine here.
  tar -czf "$f" -C "$from" --exclude=./lost+found . 2>/dev/null || [ $? = 1 ] || bad=1
  if [ "$from" = "$T/m" ]; then umount "$T/m"; fi
done
rm -rf "$D"; mv "$T/out" "$D"
find "$OUT" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | head -n -7 | xargs -r rm -rf
echo "Backup saved: $D ($(du -sh "$D" | cut -f1))"; exit $bad
