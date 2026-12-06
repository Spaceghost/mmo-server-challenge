#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export PORT="${PORT:-7000}" HOTSPOT_SEED="${HOTSPOT_SEED:-1}"
threads=${THREADS:-$(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN)}
if [[ -z ${THREADS:-} && $threads -gt 8 ]]; then threads=8; fi
case "${BACKEND:-cpu}" in
  cpu) exec ./build/server +RTS --threads "$threads" --gpu off ;;
  gpu)
    if [[ ! -f build/server.gpu ]]; then
      echo "GPU mode requires a native build with CUDA or Metal available" >&2
      exit 1
    fi
    exec ./build/server +RTS --threads "$threads" --gpu "${GPU_HEAP:-1GB}" ;;
  js) exec "${BUN:-./node_modules/@oven/bun-linux-x64/bin/bun}" ./build/server.min.cjs ;;
  *) echo "BACKEND must be cpu, gpu or js" >&2; exit 2 ;;
esac

