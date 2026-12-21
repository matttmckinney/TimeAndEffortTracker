#!/usr/bin/env bash
# Builds the browser-only preview (sample data in localStorage, no database) into ./preview.
# Pages are flat files with relative links (print/report -> print-report.html), so the folder
# works from any web address. The API routes are set aside during the build.
set -euo pipefail
cd "$(dirname "$0")/.."
mv src/app/api /tmp/tet-api-aside
trap 'mv /tmp/tet-api-aside src/app/api' EXIT
rm -rf .next out preview
NEXT_PUBLIC_DEMO=1 npx next build
python3 scripts/preview_flatten.py out
mv out preview
echo "Preview built in ./preview"
