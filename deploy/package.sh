#!/bin/sh
set -eu
out=serialink-docker
mkdir -p "$out/node_modules"
rm -rf "$out/dist" "$out/node_modules/ws"
cp -R dist "$out/"
cp -R node_modules/ws "$out/node_modules/"
cp deploy/Dockerfile deploy/server.mjs deploy/start.sh deploy/docker-compose.yaml README.md "$out/"
