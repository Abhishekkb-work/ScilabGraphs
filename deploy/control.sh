#!/bin/bash
# Everyday controls for the server, installed as "scilabgraphs".
set -euo pipefail
CONF=${SW_CONF:-/etc/scilabgraphs.env}; ROOT=/opt/scilab-web
help() { cat <<'H'
sudo scilabgraphs status           is it running, and who is using it
sudo scilabgraphs stop             ends every session and takes the site down until "start"
sudo scilabgraphs start
sudo scilabgraphs signup open      lets new people create accounts
sudo scilabgraphs signup closed    existing accounts still work
sudo scilabgraphs backup           makes a backup now
sudo scilabgraphs update           installs the newest version from GitHub
sudo scilabgraphs logs
H
}
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
case "${1:-} ${2:-}" in
  "status ") echo "Service: $(systemctl is-active scilabgraphs || true)"; grep -E '^SW_(ORIGIN|SIGNUP|MAX_SESSIONS)=' $CONF
    echo "Sessions open: $(docker ps -q --filter label=scilab-web=session | wc -l)"; free -h | sed -n 1,2p; df -h --output=avail,pcent / ;;
  "stop ") systemctl disable -q --now scilabgraphs; echo "Stopped. Every session has ended. Files are kept." ;;
  "start ") systemctl enable -q --now scilabgraphs; echo "Started." ;;
  "signup open"|"signup closed") sed -i '/^SW_SIGNUP=/d' $CONF; echo "SW_SIGNUP=$2" >> $CONF; systemctl restart scilabgraphs; echo "New accounts are $2. Open sessions were restarted." ;;
  "backup ") bash $ROOT/app/deploy/backup.sh ;;
  "update ") S=$(cat $ROOT/source); git -C "$S" pull --ff-only; bash "$S/deploy/sync.sh"; bash "$S/deploy/build-engine.sh"; bash $ROOT/app/deploy/build-app.sh
    install -m 755 $ROOT/app/deploy/control.sh /usr/local/bin/scilabgraphs; systemctl restart scilabgraphs; echo "Updated." ;;
  "logs ") journalctl -u scilabgraphs -n 60 --no-pager ;;
  *) help ;;
esac
