#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/signal-drift/bend/bin:/opt/signal-drift/node/bin:$PATH"
mkdir -p build web
npm ci --no-audit --no-fund
bend src/server.bend -o build/server
bend src/server.bend -o build/server.js
bend src/client.bend -o build/client.mjs
bend src/felt.bend -o build/felt.mjs
node --input-type=module <<'JS'
import { writeFileSync } from 'node:fs';
import felt from './build/felt.mjs';
const sources = Object.fromEntries(['vertex','fragment','patron_vertex','patron_fragment','dealer_fragment'].map(k => [k, felt[k]()]));
writeFileSync('build/material.mjs', 'export default ' + JSON.stringify(sources));
JS
./node_modules/.bin/imbac --platform browser -o build src/display.imba src/dealer.imba src/stream.imba src/rtc.imba src/console.imba
./node_modules/.bin/esbuild build/console.js --bundle --minify --target=es2020 --format=esm --outfile=web/casino.js
./node_modules/.bin/esbuild build/server.js --minify --platform=node --target=es2020 --outfile=build/server.min.cjs

