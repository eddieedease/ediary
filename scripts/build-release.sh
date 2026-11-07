#!/usr/bin/env bash
# Builds an upload-ready folder (and zip) for shared hosting:
#
#   release/
#     index.html, *.js, *.css   ← Angular app
#     .htaccess                 ← SPA routing + caching
#     api/                      ← PHP API + web installer
#
# Usage:  ./scripts/build-release.sh            (app at the domain root)
#         ./scripts/build-release.sh /ediary/   (app in a subfolder)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE_HREF="${1:-/}"
OUT="$ROOT/release"

echo "→ Building Angular (base href: $BASE_HREF)"
cd "$ROOT/web"
npm ci --no-audit --no-fund
npx ng build --configuration production --base-href "$BASE_HREF"

echo "→ Assembling $OUT"
rm -rf "$OUT"
mkdir -p "$OUT"
cp -r "$ROOT/web/dist/web/browser/." "$OUT/"
cp "$ROOT/scripts/htaccess-root" "$OUT/.htaccess"

rsync -a \
  --exclude 'config.php' \
  --exclude 'storage/uploads/*' \
  --exclude 'bin/' \
  "$ROOT/api/" "$OUT/api/"
mkdir -p "$OUT/api/storage/uploads"
touch "$OUT/api/storage/uploads/.gitkeep"

echo "→ Zipping"
cd "$ROOT"
rm -f ediary-release.zip
(cd "$OUT" && zip -qr "$ROOT/ediary-release.zip" .)

echo
echo "✓ Done: release/ and ediary-release.zip"
echo "  Upload the contents to your web root, then open https://your-domain${BASE_HREF}api/install/"
