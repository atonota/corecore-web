#!/usr/bin/env bash
set -euo pipefail
cd "${PROPR_WORKSPACE:-$(dirname "$0")/..}"
npm ci
npx playwright install chromium webkit
