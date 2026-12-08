#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
cc=${CC:-cc}
"$cc" -O3 -pthread -Wall -Wextra -Werror -c linux.c -o build/linux.o
# Upstream Nelua recognizes gcc and clang by name. Keep its C semantics
# when the system provides the same compiler through a generic cc symlink.
"${NELUA:-nelua}" --no-cache --binary --release --cc="$cc" \
  --cflags="-I. -fwrapv -fno-strict-aliasing -ffp-contract=off" \
  --ldflags="build/linux.o -pthread -lcrypto -lm" -o build/hellcasino server.nelua
