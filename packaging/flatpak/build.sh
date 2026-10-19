#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
# Reject runtime drift instead of silently changing the packaged dependency set.
while read -r ref commit; do
    actual=$(flatpak info --user --show-commit "$ref")
    if [[ "$actual" != "$commit" ]]; then
        echo "Expected $ref commit $commit; found $actual. See packaging/README.md." >&2
        exit 1
    fi
done < packaging/flatpak/runtime.lock
mkdir -p dist
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/dekki-flatpak.XXXXXXXX")
trap 'rm -rf "$build_dir"' EXIT
flatpak-builder --user --force-clean --disable-updates --repo=dist/flatpak-repo \
    "$build_dir" packaging/flatpak/io.github.LyKhoris.Dekki.json
flatpak build-bundle dist/flatpak-repo dist/Dekki.flatpak io.github.LyKhoris.Dekki
