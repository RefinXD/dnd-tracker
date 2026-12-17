#!/bin/sh
# Nightly consistent copy of the SQLite database; keeps the newest 14.
set -eu
stamp=$(date -u +%Y-%m-%d)
sqlite3 /data/ledger.db ".backup '/backups/ledger-$stamp.db'"
ls -1t /backups/ledger-*.db | tail -n +15 | xargs -r rm -f
echo "backup ledger-$stamp.db done"
# Copy /backups off this machine too (rclone, rsync, or your cloud drive's sync).
