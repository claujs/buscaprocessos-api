#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out="$PWD/public/downloads/sdk"
mkdir -p "$out"
export SOURCE_DATE_EPOCH=1704067200
npm pack ./packages/sdk-js --pack-destination "$out" --silent
uv build --wheel packages/sdk-python --out-dir "$out"
printf '%s\n' '!*.tgz' '!*.whl' '!SHA256SUMS' > "$out/.gitignore"
(cd "$out" && shasum -a 256 *.whl *.tgz > SHA256SUMS)
