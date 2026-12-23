#!/bin/bash
# Copies the source into Ubuntu, where packages live, so OneDrive never syncs node_modules.
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"; APP=/opt/scilab-web/app; mkdir -p $APP
cd "$SRC"; tar -cf - --exclude=node_modules --exclude=dist package.json package-lock.json tsconfig.json server verify inventory web engine deploy docs 2>/dev/null | tar -xf - -C $APP || true
