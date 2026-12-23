#!/bin/bash
# Installs packages, prepares the Xcos palette and pictures, and builds the browser app. Run inside Ubuntu.
set -euo pipefail
APP=/opt/scilab-web/app; X=/opt/scilab-web/xcos; IMG=/opt/scilab-web/build/scilab/share/scilab/modules/xcos/images
cd $APP; npm install --no-audit --no-fund --silent
if [ ! -s $X/palettes.json ] || [ "${1:-}" = palettes ]; then
  T=$(mktemp -d); chmod 777 $T
  docker run --rm --network none -v $T:/out -v $APP/engine/gen-palette.sce:/gen.sce:ro --tmpfs /home/user:uid=10001 --entrypoint bash scilab-web-engine:2026.1.0 \
    -c 'Xvfb :9 >/dev/null 2>&1 & sleep 1; DISPLAY=:9 /opt/scilab/bin/scilab -nw -nb -f /gen.sce </dev/null'
  mkdir -p $X/blocks; rm -rf "$X/blocks"; mkdir -p $X/blocks; cp $IMG/palettes/*.{svg,png} $IMG/blocks/*.svg $X/blocks/
  # Each block is listed with the picture that exists for it, vector first.
  node -e 'const fs=require("fs"),[t,x]=process.argv.slice(1),p=JSON.parse(fs.readFileSync(t+"/palettes.json"));p.pictures={};for(const f of fs.readdirSync(x+"/blocks").sort().reverse()){const m=/^(.+)\.(svg|png)$/.exec(f);if(m&&(!p.pictures[m[1]]||m[2]==="svg"))p.pictures[m[1]]=f}fs.writeFileSync(x+"/palettes.json",JSON.stringify(p))' $T $X
  rm -rf "$T"
fi
if [ ! -s web/public/icon-512.png ]; then node deploy/icons.ts; fi
npx vite build web
