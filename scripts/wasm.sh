#!/bin/sh
# Builds WASM bundles into target/wasm and prints raw and Brotli sizes.
# Usage: scripts/wasm.sh [bundle...]   (all bundles by default)
set -eu
cd "$(dirname "$0")/.."
mkdir -p target/wasm
[ $# -gt 0 ] || set -- $(ls wasm)
for b in "$@"; do
	blood build "wasm_$b.bw_call" -o "target/wasm/$b.wasm" --emit cdylib --target wasm32-unknown-unknown --opt z --lto full ${WASM_FLAGS:-} >&2
	printf '%-12s %8d raw' "$b" "$(wc -c < "target/wasm/$b.wasm")"
	if command -v brotli > /dev/null; then printf ' %8d br' "$(brotli -q 11 -c "target/wasm/$b.wasm" | wc -c)"; fi
	printf '\n'
done
