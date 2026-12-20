#!/data/data/com.termux/files/usr/bin/env bash
# One command to run VIRAL BOOST locally in Termux:  bash scripts/termux-dev.sh
set -e
cd "$(dirname "$0")/.."
say() { printf '\n== %s\n' "$1"; }

say "Checking Node"
command -v node >/dev/null || { echo "Node is missing. Run:  pkg install nodejs-lts"; exit 1; }
node -e "const v=+process.versions.node.split('.')[0]; if(v<22){console.error('Node '+process.version+' is too old (need 22+). Run: pkg upgrade nodejs-lts');process.exit(1)}"
node -e "require('node:sqlite')" 2>/dev/null || { echo "This Node has no built-in SQLite. Run:  pkg upgrade nodejs-lts   (or pkg install nodejs)"; exit 1; }
echo "Node $(node -v) OK"

if [ ! -d node_modules ]; then
  say "Installing packages (first time only, a few minutes)"
  npm install --ignore-scripts --no-audit --no-fund
fi

if [ ! -f apps/api/.dev.vars ]; then
  say "First-time setup"
  read -r -p "Your email (this account becomes the admin): " EM
  SALT=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
  KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")
  sed -e "s|ADMIN_EMAILS=.*|ADMIN_EMAILS=$EM|" -e "s|IP_HASH_SALT=.*|IP_HASH_SALT=$SALT|" -e "s|SOCIAL_TOKEN_KEY=.*|SOCIAL_TOKEN_KEY=$KEY|" apps/api/.dev.vars.example > apps/api/.dev.vars
fi

mkdir -p .logs
say "Starting"
(cd apps/api && exec npx tsx dev/server.ts) > .logs/api.log 2>&1 &
API=$!
(cd apps/web && exec npx vite --port 5173 --strictPort) > .logs/web.log 2>&1 &
WEB=$!
trap 'kill $API $WEB 2>/dev/null; exit 0' EXIT INT TERM

for i in $(seq 1 90); do
  node -e "fetch('http://127.0.0.1:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && A=1 || A=0
  node -e "fetch('http://127.0.0.1:5173/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null && W=1 || W=0
  [ "$A$W" = "11" ] && break
  kill -0 $API 2>/dev/null || { echo "API stopped. Last lines:"; tail -n 25 .logs/api.log; exit 1; }
  kill -0 $WEB 2>/dev/null || { echo "Web server stopped. Last lines:"; tail -n 25 .logs/web.log; exit 1; }
  sleep 1
done
[ "$A$W" = "11" ] || { echo "Timed out. API log:"; tail -n 20 .logs/api.log; echo "Web log:"; tail -n 20 .logs/web.log; exit 1; }

cat <<MSG

  READY. Open these in your phone browser:
    App ............ http://localhost:5173
    Dev tools ...... http://localhost:5173/dev   (inbox, fake LivePay, test coins)

  Leave this window open. Press Ctrl+C here to stop.
  Showing the API log (errors appear here):

MSG
tail -f .logs/api.log
