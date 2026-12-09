#!/usr/bin/env bash
# Runs the whole app on this computer with made-up demo data, so you can try
# every role. Nothing here touches the college's real database.
#
#   bash scripts/run-demo.sh            # fresh demo data, then start
#   bash scripts/run-demo.sh --rebuild  # also rebuild the website first
#
# Then open http://localhost:8098 . Accounts: docs/demo-accounts.md
# Sign-up codes (OTPs) are printed in this terminal instead of being emailed.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
WEB_PORT=8098
API_PORT=8080

export TURSO_DATABASE_URL="file:$ROOT/backend/demo.db"
export TURSO_AUTH_TOKEN=""
export NODE_ENV=development
export PORT=$API_PORT
export OTP_PROVIDER=console
export CORS_ORIGINS="http://localhost:$WEB_PORT,http://127.0.0.1:$WEB_PORT"

echo "Resetting demo database..."
rm -f "$ROOT/backend/demo.db"
(cd backend && npm run -s db:migrate && npm run -s demo:seed)

if [[ "${1:-}" == "--rebuild" || ! -f build/web-demo/index.html ]]; then
  echo "Building the website for local use (about a minute)..."
  flutter build web --profile --dart-define=API_BASE_URL=http://localhost:$API_PORT --output build/web-demo
fi

echo "Starting the API on port $API_PORT..."
(cd backend && npx tsx src/index.ts) &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT

echo ""
echo "Open http://localhost:$WEB_PORT  (press Ctrl+C to stop)"
python3 -m http.server $WEB_PORT --bind 127.0.0.1 --directory build/web-demo
