#!/bin/sh
set -eu

repo_dir=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT HUP INT TERM
go_tool=${GO:-go}
wix_tool=${WIXL:-wixl}
build_dir="$repo_dir/build"
output="$build_dir/Kitchen-Hardware-Maker-x64.msi"

mkdir -p "$build_dir"
cd "$repo_dir"
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 "$go_tool" build -trimpath \
  -ldflags='-s -w -H=windowsgui' -o "$stage/Kitchen Hardware Maker.exe" .
cp packaging/installer.wxs packaging/app.ico "$stage/"
{
  cat packaging/desktop-licenses.txt web/vendor/ocr/Tesseract-js-LICENSE.md \
    web/vendor/ocr/Tesseract-core-LICENSE.txt web/vendor/ocr/Tessdata-LICENSE.txt \
    web/vendor/ocr/THIRD-PARTY-NOTICES.txt
  printf '\nPDF.js 6.5.438 (Mozilla Foundation)\n\n'
  cat web/vendor/pdf/LICENSE
} > "$stage/Third-party licenses.txt"
cd "$stage"
"$wix_tool" -a x64 -o Kitchen-Hardware-Maker-x64.msi installer.wxs
mv Kitchen-Hardware-Maker-x64.msi "$output"
printf '%s\n' "$output"
