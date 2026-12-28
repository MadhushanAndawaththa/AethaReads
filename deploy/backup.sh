#!/bin/sh
# Writes one database dump and one archive of uploaded covers a day to /backups,
# and removes its own files after BACKUP_KEEP_DAYS. `backup.sh once` makes one now.
set -eu

backup() {
	stamp=$(date +%Y-%m-%d_%H%M)
	# Written under another name first, so a half-finished dump never looks complete.
	pg_dump --format=custom --file="/backups/.partial" && mv /backups/.partial "/backups/db_$stamp.dump"
	tar -czf /backups/.partial -C /uploads . && mv /backups/.partial "/backups/uploads_$stamp.tar.gz"
	find /backups -maxdepth 1 \( -name 'db_*.dump' -o -name 'uploads_*.tar.gz' \) -mtime "+${BACKUP_KEEP_DAYS:-14}" -delete
	echo "backup $stamp done"
}

if [ "${1:-}" = once ]; then
	backup
	exit
fi
while true; do
	# In a condition `set -e` is off, so test each run in its own shell.
	sh "$0" once || echo "BACKUP FAILED" >&2
	sleep 86400
done
