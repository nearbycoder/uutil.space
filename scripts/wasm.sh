#!/bin/sh
# Builds one WASM bundle per tool into target/wasm and prints raw and Brotli sizes.
# Usage: scripts/wasm.sh [tool-id...]   (every tool and the dialog by default, JOBS at a time)
set -eu
cd "$(dirname "$0")/.."
mkdir -p target/wasm
if [ $# -eq 0 ]; then
	for f in wasm/*.blood; do
		name=$(basename "$f" .blood)
		[ "$name" = package ] || set -- "$@" "$name"
	done
fi
printf '%s\n' "$@" | tr - _ | xargs -P "${JOBS:-$(getconf _NPROCESSORS_ONLN)}" -I{} sh -eu -c '
	t={}
	blood build "wasm.$t.bw_call" -o "target/wasm/$t.wasm" --emit cdylib --target wasm32-unknown-unknown --opt z --lto full ${WASM_FLAGS:-} >&2
	br=0
	if command -v brotli > /dev/null; then br=$(brotli -q 11 -c "target/wasm/$t.wasm" | wc -c); fi
	printf "%-28s %8d raw %8d br\n" "$t" "$(wc -c < "target/wasm/$t.wasm")" "$br"'
