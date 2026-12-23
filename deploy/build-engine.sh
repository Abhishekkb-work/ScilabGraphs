#!/bin/bash
# Builds the engine image. Run as root inside Ubuntu: bash deploy/build-engine.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"; ROOT=/opt/scilab-web; F=scilab-2026.1.0.bin.x86_64-linux-gnu.tar.xz
SUM=967727d6be507f13b52acb368e3fd401f0abecc29f2c920094cb3a99a040bdc9
mkdir -p $ROOT/engine-download $ROOT/build
if [ ! -d $ROOT/build/scilab ]; then
  [ -f $ROOT/engine-download/$F ] || curl -fL -o $ROOT/engine-download/$F https://www.scilab.org/download/2026.1.0/$F
  echo "$SUM  $ROOT/engine-download/$F" | sha256sum -c -
  mkdir -p $ROOT/build/scilab.tmp && tar -xJf $ROOT/engine-download/$F -C $ROOT/build/scilab.tmp --strip-components=1
  mv $ROOT/build/scilab.tmp $ROOT/build/scilab
fi
rm -rf $ROOT/build/sw; cp -r "$SRC/engine/sw" $ROOT/build/sw; cp "$SRC/engine/agent.py" "$SRC/engine/halt.c" "$SRC/engine/Dockerfile" $ROOT/build/
printf 'scilab/thirdparty/java/man\n' > $ROOT/build/.dockerignore
docker build -q -t scilab-web-engine:2026.1.0 $ROOT/build
