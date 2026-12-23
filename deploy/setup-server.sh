#!/bin/bash
# Turns a new Ubuntu 24.04 server into a public ScilabGraphs website with sign-in and https.
# Usage: sudo bash deploy/setup-server.sh your-address.example.com
# Safe to run again: it keeps accounts, files and settings.
set -euo pipefail
say() { printf '\n== %s\n' "$*"; }; die() { echo "Stopped: $*" >&2; exit 1; }
ADDR=${1:-}; ROOT=/opt/scilab-web; APP=$ROOT/app; SRC="$(cd "$(dirname "$0")/.." && pwd)"; CONF=/etc/scilabgraphs.env
[ "$(id -u)" = 0 ] || die "run this with sudo."
[[ "$ADDR" =~ ^[a-z0-9]([a-z0-9-]*\.)+[a-z]{2,}$ ]] || die "give the server's address in small letters, for example: sudo bash deploy/setup-server.sh myapp.centralindia.cloudapp.azure.com"
. /etc/os-release; [ "$ID $VERSION_ID" = "ubuntu 24.04" ] || die "this needs Ubuntu 24.04, and this server has $PRETTY_NAME."
[ "$(uname -m)" = x86_64 ] || die "Scilab's Linux download needs an Intel or AMD (x64) server, not Arm."
grep -qi microsoft /proc/version && die "this is your own computer (WSL). Use deploy/start.sh here instead."
MEM=$(free -m | awk '/^Mem:/{print $2}'); [ "$MEM" -ge 3500 ] || die "the server needs at least 4 GB of memory, and 8 GB is better."
[ -d $ROOT/build/scilab ] || [ "$(df -BG --output=avail /opt | tail -1 | tr -dc 0-9)" -ge 20 ] || die "20 GB of free disk space is needed."

say "1/6 Installing system packages"
export DEBIAN_FRONTEND=noninteractive; K=/usr/share/keyrings
apt-get update -qq; apt-get install -y -qq curl gpg ca-certificates git python3 xz-utils unattended-upgrades docker.io >/dev/null
key() { curl -fsSL "$1" | gpg --dearmor --yes -o "$K/$2.gpg"; chmod a+r "$K/$2.gpg"; }
key https://deb.nodesource.com/gpgkey/nodesource.gpg.key nodesource
key https://gvisor.dev/archive.key gvisor
key https://dl.cloudsmith.io/public/caddy/stable/gpg.key caddy-stable-archive-keyring
echo "deb [arch=amd64 signed-by=$K/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
echo "deb [arch=amd64 signed-by=$K/gvisor.gpg] https://storage.googleapis.com/gvisor/releases release main" > /etc/apt/sources.list.d/gvisor.list
echo "deb [signed-by=$K/caddy-stable-archive-keyring.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" > /etc/apt/sources.list.d/caddy-stable.list
apt-get update -qq; apt-get install -y -qq nodejs runsc caddy >/dev/null
if ! docker info --format '{{json .Runtimes}}' | grep -q runsc; then runsc install; systemctl restart docker; fi
systemctl enable -q docker

say "2/6 Building the Scilab engine (a 626 MB download, the longest step)"
bash "$SRC/deploy/sync.sh"; bash "$SRC/deploy/build-engine.sh"
rm -f $ROOT/engine-download/*.tar.xz # verified and unpacked by now

say "3/6 Building the app"
bash $APP/deploy/build-app.sh
[ -s $ROOT/help/help.db ] || bash $APP/deploy/build-help.sh

say "4/6 Checking that sessions are sealed off"
# gVisor reports its own kernel, so this proves the isolation layer is really in use.
docker run --rm --runtime runsc --network none --entrypoint cat scilab-web-engine:2026.1.0 /proc/version | grep -qi gvisor || die "the isolation layer (gVisor) is not working, so the site was not started."

say "5/6 Starting the service"
MAX=$(( (MEM - 1500) / 2048 )); [ $MAX -ge 1 ] || MAX=1
[ -f $CONF ] || cat > $CONF <<C
SW_MODE=accounts
SW_BEHIND_PROXY=1
SW_SIGNUP=closed
SW_MAX_SESSIONS=$MAX
SW_MAX_USERS=100
C
sed -i '/^SW_ORIGIN=/d' $CONF; echo "SW_ORIGIN=https://$ADDR" >> $CONF; echo "$SRC" > $ROOT/source
cat > /etc/systemd/system/scilabgraphs.service <<C
[Unit]
Description=ScilabGraphs
After=docker.service network-online.target
Requires=docker.service
Wants=network-online.target
[Service]
EnvironmentFile=$CONF
ExecStart=/bin/bash $APP/deploy/start.sh
Restart=always
RestartSec=5
KillMode=mixed
TimeoutStopSec=60
[Install]
WantedBy=multi-user.target
C
cat > /etc/systemd/system/scilabgraphs-backup.service <<C
[Unit]
Description=Daily ScilabGraphs backup
[Service]
Type=oneshot
ExecStart=/bin/bash $APP/deploy/backup.sh
C
cat > /etc/systemd/system/scilabgraphs-backup.timer <<C
[Unit]
Description=Daily ScilabGraphs backup
[Timer]
OnCalendar=daily
Persistent=true
[Install]
WantedBy=timers.target
C
printf '%s {\n\tencode zstd gzip\n\treverse_proxy 127.0.0.1:8470\n}\n' "$ADDR" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || die "the https settings are not valid."
install -m 755 $APP/deploy/control.sh /usr/local/bin/scilabgraphs
systemctl daemon-reload; systemctl enable -q scilabgraphs scilabgraphs-backup.timer caddy
systemctl restart scilabgraphs scilabgraphs-backup.timer caddy

say "6/6 Waiting for the website"
for _ in $(seq 45); do curl -fsS -m 5 -o /dev/null "https://$ADDR/" 2>/dev/null && OK=1 && break; sleep 2; done
if [ -z "${OK:-}" ]; then
  echo "The app is installed, but https://$ADDR does not answer yet. Check that the address points to this server and that"
  echo "ports 80 and 443 are open in the cloud firewall, then run this script again. Details: journalctl -u caddy -n 30"; exit 1
fi
echo "Ready: https://$ADDR   (up to $(sed -n 's/^SW_MAX_SESSIONS=//p' $CONF) people running code at once)"
echo "New accounts are closed. To let people join:  sudo scilabgraphs signup open"
