#!/usr/bin/env bash
# One-time set-up of a fresh Ubuntu 24.04 server for the study.
# Run on the server, after the first upload:   bash ~/study/deploy/server_setup.sh
#
# Installs Python and Caddy (which gets a free HTTPS certificate), and runs the app
# as a service that starts on boot and restarts if it stops. The web address is
# <public-ip-with-dashes>.sslip.io unless DOMAIN is set, e.g. DOMAIN=study.example.org.
set -euo pipefail

APP="$HOME/study"

echo "== Swap space (small servers have 1 GB of memory; installing pandas can need more)"
if [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab > /dev/null
fi

echo "== Installing system packages"
sudo apt-get update -q
sudo apt-get install -y -q python3 python3-venv python3-pip caddy curl

echo "== Working out the web address"
if [ -z "${DOMAIN:-}" ]; then
  IP=$(curl -s -H Metadata:true --max-time 5 \
    "http://169.254.169.254/metadata/instance/network/interface/0/ipv4/ipAddress/0/publicIpAddress?api-version=2021-02-01&format=text" || true)
  [ -n "$IP" ] || IP=$(curl -s --max-time 5 https://api.ipify.org)
  DOMAIN="${IP//./-}.sslip.io"
fi
echo "   $DOMAIN"

echo "== App service"
sudo tee /etc/systemd/system/study.service > /dev/null <<EOF
[Unit]
Description=Dashboard Assistant Study
After=network-online.target

[Service]
User=$USER
WorkingDirectory=$APP/backend
# One worker only: the code assignment and recording uploads use in-process locks.
# No access log: it would record participants' IP addresses, and logs hold codes only.
ExecStart=$APP/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8765 --workers 1 --no-access-log
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

echo "== HTTPS (Caddy)"
sudo tee /etc/caddy/Caddyfile > /dev/null <<EOF
$DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:8765
}
EOF

bash "$APP/deploy/server_update.sh"
sudo systemctl enable study
sudo systemctl restart caddy

echo
echo "Done. The study is at:  https://$DOMAIN"
echo "(The HTTPS certificate can take a minute to arrive the first time.)"
