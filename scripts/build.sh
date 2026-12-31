#!/bin/sh
# Production build: WASM bundles, prerendered pages in dist/, compressed copies, native server.
# Needs only the Blood toolchain, its C linker, and the brotli and gzip commands.
set -eu
cd "$(dirname "$0")/.."
scripts/wasm.sh
blood run site.main
for f in dist/tools/*/; do
	id=$(basename "$f")
	[ -f "dist/cards/$id.png" ] || { echo "No social card for $id. Run: node scripts/cards/cards.mjs $id"; exit 1; }
done
find dist -type f -size +255c \( -name '*.html' -o -name '*.js' -o -name '*.wasm' -o -name '*.json' -o -name '*.svg' -o -name '*.txt' -o -name '*.xml' -o -name '*.ico' \) -print0 |
	xargs -0 -P "$(getconf _NPROCESSORS_ONLN)" -n 16 sh -c 'brotli -q 11 -k -f "$@"; gzip -9 -k -n -f "$@"' sh
# This binary may move to another machine. Only here: the setting doubles the size of the WASM bundles.
BLOOD_CPU=generic blood build server.main -o target/uutil-server --release --opt s
echo "dist: $(find dist -type f | wc -l) files. Start with: PORT=3000 target/uutil-server"
