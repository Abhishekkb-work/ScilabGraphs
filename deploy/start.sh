#!/bin/bash
# Starts the session manager (root) and the app server (an unprivileged user id) and stops both together.
# Local use:  bash deploy/start.sh      then open http://localhost:8470 on this computer.
set -euo pipefail
cd "$(dirname "$0")/.."
export SW_DATA=${SW_DATA:-/opt/scilab-web/data} SW_STATE=${SW_STATE:-/opt/scilab-web/state} SW_SOCKET=${SW_SOCKET:-/run/scilab-web/manager.sock}
APP_ID=10002; export SW_SOCKET_GID=$APP_ID
mkdir -p "$SW_DATA" "$SW_STATE"; chmod 711 "$SW_DATA"; chown $APP_ID:$APP_ID "$SW_STATE"; chmod 700 "$SW_STATE"
docker info >/dev/null 2>&1 || service docker start >/dev/null
node server/manager.ts & M=$!
for _ in $(seq 50); do [ -S "$SW_SOCKET" ] && break; sleep .1; done
setpriv --reuid $APP_ID --regid $APP_ID --clear-groups --no-new-privs env HOME=/tmp node server/app.ts & A=$!
trap 'kill $A $M 2>/dev/null; wait' EXIT INT TERM
wait -n $M $A
