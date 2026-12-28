#!/bin/sh
# Starts Chromium as a user who cannot read the database or the settings of AuditLens.
# Chromium's own sandbox needs rights that containers do not have, so this takes its place.
for arg in "$@"; do
  case "$arg" in
    --user-data-dir=/tmp/*) chown -R chrome:chrome "${arg#*=}" ;;
  esac
done
exec setpriv --reuid=chrome --regid=chrome --clear-groups --no-new-privs --bounding-set=-all \
  env -i PATH="$PATH" HOME=/home/chrome \
  chromium --no-sandbox --disable-dev-shm-usage "$@"
