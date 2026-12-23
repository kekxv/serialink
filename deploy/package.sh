#!/bin/sh
set -eu
out=serialink-docker
rm -rf "$out"
mkdir "$out"
cp -R webroot "$out/"
cp deploy/start.sh deploy/docker-compose.yaml README.md "$out/"
esbuild deploy/server.mjs --bundle --platform=node --target=node22 --format=esm \
  --banner:js='import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' \
  --footer:js="/* ws license
$(cat node_modules/ws/LICENSE)
*/" --outfile="$out/server.mjs"
