#!/bin/sh
# Builds WASM bundles into target/wasm and prints raw and Brotli sizes.
# Usage: scripts/wasm.sh [bundle...]   (all bundles by default, JOBS at a time)
set -eu
cd "$(dirname "$0")/.."
mkdir -p target/wasm
[ $# -gt 0 ] || set -- $(ls wasm)
printf '%s\n' "$@" | xargs -P "${JOBS:-4}" -I{} sh -eu -c '
	b={}
	blood build "wasm_$b.bw_call" -o "target/wasm/$b.wasm" --emit cdylib --target wasm32-unknown-unknown --opt z --lto full ${WASM_FLAGS:-} >&2
	br=0
	if command -v brotli > /dev/null; then br=$(brotli -q 11 -c "target/wasm/$b.wasm" | wc -c); fi
	printf "%-14s %8d raw %8d br\n" "$b" "$(wc -c < "target/wasm/$b.wasm")" "$br"'
