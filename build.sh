#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

VERSION=$(grep -m1 '"version"' manifest.json | sed -E 's/.*"version": "([^"]+)".*/\1/')
ZIP_NAME="reddit-snap-scroll-v${VERSION}.zip"
XPI_NAME="reddit-snap-scroll.xpi"

rm -f reddit-snap-scroll-v*.zip reddit-snap-scroll.xpi

zip -r -FS "$ZIP_NAME" manifest.json content.js popup.html popup.css popup.js icons/
cp "$ZIP_NAME" "$XPI_NAME"

echo "AMO ZIP ready: $ZIP_NAME"
echo "XPI ready: $XPI_NAME"
