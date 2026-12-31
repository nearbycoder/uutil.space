#!/bin/sh
# Installs the pinned Blood toolchain into ~/.blood. Linux only; elsewhere see https://blood-lang.org.
set -eu
version=0.0.28
case "$(uname -m)" in
	x86_64) arch=x86_64 sum=6722f48ec0407017595c0539682077132385607710f1657e3766884a6483365b ;;
	aarch64 | arm64) arch=arm64 sum=657610f36a2c0b04148a651f2f1308f58ef304e11f2991a4b7e0ad2207db1bce ;;
	*) echo "unsupported machine: $(uname -m)" >&2; exit 1 ;;
esac
dir="$HOME/.blood/toolchains/v$version"
if [ ! -x "$dir/blood" ]; then
	file=$(mktemp)
	curl -fsSL --retry 3 -o "$file" "https://github.com/anomalyco/blood/releases/download/v$version/blood-$version-linux-$arch.tar.gz"
	echo "$sum  $file" | sha256sum -c - > /dev/null
	mkdir -p "$dir"
	tar xzf "$file" -C "$dir"
	unlink "$file"
fi
mkdir -p "$HOME/.blood/bin"
ln -sfn "toolchains/v$version" "$HOME/.blood/default"
ln -sfn ../default/blood "$HOME/.blood/bin/blood"
"$HOME/.blood/bin/blood" --version
