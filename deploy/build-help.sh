#!/bin/bash
# Builds the manual pages and their search from the copy inside the Scilab download. Run after build-app.sh.
# Usage: bash deploy/build-help.sh [output folder]
set -euo pipefail
cd "$(dirname "$0")/.."; OUT=${1:-/opt/scilab-web/help}; J=/opt/scilab-web/build/scilab/share/scilab/modules/helptools
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
unpack() { python3 -I -m zipfile -e "$(find $J -name "$1" | head -1)" "$T/$2"; }
unpack scilab_en_US_help.jar text; unpack scilab_images.jar img
SRC=$(dirname "$(find "$T/text" -name jhelptoc.xml | head -1)"); IMG=$(dirname "$(find "$T/img" -name '*.png' | head -1)")
node inventory/build-help.ts "$SRC" "$IMG" "$T/out"
[ -s "$T/out/help.db" ] || { echo "The manual could not be built."; exit 1; }
chmod -R a+rX "$T/out"; rm -rf "$OUT.new"; mv "$T/out" "$OUT.new"; rm -rf "$OUT"; mv "$OUT.new" "$OUT"
