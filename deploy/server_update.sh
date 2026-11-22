#!/usr/bin/env bash
# Installs Python packages and restarts the app. Run by deploy.ps1 after every upload.
# Logs, recordings, backend/.env and the Google sign-in files are never touched.
set -euo pipefail

APP="$HOME/study"
cd "$APP/backend"

if [ ! -d .venv ]; then
  python3 -m venv .venv
fi
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r requirements.txt

if [ ! -f .env ]; then
  echo "!! backend/.env is missing: upload it with  deploy.ps1 -Secrets"
fi
if [ ! -f "$APP/frontend/dist/index.html" ]; then
  echo "!! frontend/dist is missing: the upload did not include the built website"
fi

mkdir -p "$APP/logs"
sudo systemctl daemon-reload
sudo systemctl restart study

# Wait for the app to answer, then show its status.
for _ in $(seq 1 20); do
  if curl -s http://127.0.0.1:8765/api/health > /tmp/health.json; then
    echo "App is running: $(cat /tmp/health.json)"
    exit 0
  fi
  sleep 1
done
echo "!! The app did not start. Its last messages:"
sudo journalctl -u study -n 30 --no-pager
exit 1
