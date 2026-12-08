#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p build
"${CC:-cc}" -O3 -pthread -Wall -Wextra -Werror -c linux.c -o build/linux.o
"${NELUA:-nelua}" --no-cache --binary --release --cflags="-I. -ffp-contract=off" --ldflags="build/linux.o -pthread -lcrypto -lm" -o build/hellcasino server.nelua
