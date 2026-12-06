#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/signal-drift/node/bin:$PATH"
npm ci --no-audit --no-fund
mkdir -p build
../node_modules/.bin/imbac --platform node -o build frames.imba game.imba location.imba
../node_modules/.bin/esbuild build/game.js build/location.js --bundle --minify --platform=node \
  --target=node22 --format=esm --external:node-datachannel --external:ws --outdir=build --out-extension:.js=.mjs
