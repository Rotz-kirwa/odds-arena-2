#!/usr/bin/env bash
# Start the existing private Linux development database, API and frontend.
set -euo pipefail
cd "$(dirname "$0")/.."
dbroot="$HOME/.local/share/odds-arena-2"
pgbin="$(pg_config --bindir)"
py="$PWD/backend/.venv/bin/python"
node="$(command -v node)"

if [[ ! -s "$dbroot/pg/PG_VERSION" || ! -x "$py" || ! -f frontend/node_modules/.bin/craco ]]; then
  echo "This launcher needs the existing local PostgreSQL cluster, backend virtualenv and frontend dependencies." >&2
  exit 1
fi

start_unit() {
  local unit="odds-arena-$1"
  shift
  if ! systemctl --user is-active --quiet "$unit"; then
    systemd-run --user --collect --unit="$unit" --property=Restart=on-failure --property=RestartSec=3 "$@"
  fi
}

wait_for() {
  local name="$1"
  shift
  for ((i=0; i<60; i++)); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "Check journalctl --user -u odds-arena-$name" >&2
  exit 1
}

if ! "$pgbin/pg_ctl" -D "$dbroot/pg" status >/dev/null; then
  start_unit db --working-directory="$dbroot" --property=KillSignal=SIGINT --property=KillMode=mixed \
    "$pgbin/postgres" -D "$dbroot/pg" -k "$dbroot" -c listen_addresses= -p 5432
fi
wait_for db "$pgbin/pg_isready" -h "$dbroot" -d postgres
start_unit api --working-directory="$PWD/backend" --setenv=RUN_WORKER=1 \
  --setenv="DATABASE_URL=postgresql:///postgres?host=$dbroot" \
  "$py" -m uvicorn server:app --host 127.0.0.1 --port 8000 --no-access-log
wait_for api curl -fsS --max-time 2 http://127.0.0.1:8000/api/ready
start_unit web --working-directory="$PWD/frontend" --setenv=HOST=127.0.0.1 --setenv=PORT=3000 \
  --setenv=BROWSER=none --setenv=DISABLE_EMERGENT_OVERLAY=true \
  "$node" "$PWD/frontend/node_modules/.bin/craco" start
wait_for web curl -fsS --max-time 2 http://127.0.0.1:3000/api/ready
wait_for web curl -fsS --max-time 3 http://127.0.0.1:3000/
echo "Odds Arena is ready at http://localhost:3000"
