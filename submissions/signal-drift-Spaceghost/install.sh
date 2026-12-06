#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends ca-certificates curl xz-utils clang libc6-dev

# The official scoring machine is Ubuntu 24.04 on x86-64.
prefix=/opt/signal-drift
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
curl -fsSL --retry 3 -o bend.tgz https://github.com/bendlang/bend/releases/download/v2.0.40/bend-2.0.40-linux-x64.tar.gz
curl -fsSL --retry 3 -o node.tar.xz https://nodejs.org/dist/v22.23.5/node-v22.23.5-linux-x64.tar.xz
sha256sum -c <<'CHECKSUMS'
c9ff8d67bd903fb6ad9a26b43d8a62c01021de82a44d55ce4a3dcd4732113d6b  bend.tgz
cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8  node.tar.xz
CHECKSUMS
install -d "$prefix/bend" "$prefix/node"
tar -xzf bend.tgz --strip-components=1 -C "$prefix/bend"
tar -xJf node.tar.xz --strip-components=1 -C "$prefix/node"

