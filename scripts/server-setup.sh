#!/bin/bash
# JXbidding - First-time Server Setup for DigitalOcean Droplet
# Run this script once on a fresh Ubuntu 22.04+ droplet:
#   curl -sSL https://raw.githubusercontent.com/jacxi-shipping/JXbidding/main/scripts/server-setup.sh | bash
# Or: scp scripts/server-setup.sh root@YOUR_DROPLET_IP:~ && ssh root@YOUR_DROPLET_IP 'bash server-setup.sh'

set -euo pipefail

APP_DIR="/opt/jxbidding"
DOMAIN="${DOMAIN:-}"

echo "=== JXbidding Server Setup ==="

# 1. System updates
echo ">>> Updating system packages..."
apt-get update -qq && apt-get upgrade -y -qq

# 2. Install Docker
if ! command -v docker &>/dev/null; then
  echo ">>> Installing Docker..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable docker
  systemctl start docker
else
  echo ">>> Docker already installed"
fi

# 3. Install Docker Compose plugin (if not present)
if ! docker compose version &>/dev/null; then
  echo ">>> Installing Docker Compose plugin..."
  apt-get install -y -qq docker-compose-plugin
fi

# 4. Install Nginx as reverse proxy
if ! command -v nginx &>/dev/null; then
  echo ">>> Installing Nginx..."
  apt-get install -y -qq nginx
  systemctl enable nginx
fi

# 5. Set up firewall
echo ">>> Configuring firewall..."
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

# 6. Create app directory
echo ">>> Setting up application directory..."
mkdir -p "${APP_DIR}"
cd "${APP_DIR}"

# 7. Clone repository (or pull if exists)
if [ -d "${APP_DIR}/.git" ]; then
  echo ">>> Pulling latest code..."
  git pull origin main
else
  echo ">>> Cloning repository..."
  # Try SSH first, fall back to HTTPS with token
  if ssh -T git@github.com 2>&1 | grep -q "successfully authenticated"; then
    git clone git@github.com:jacxi-shipping/JXbidding.git .
  else
    echo "SSH key not configured for GitHub."
    echo "Enter a GitHub Personal Access Token (create one at https://github.com/settings/tokens):"
    read -r GITHUB_TOKEN
    git clone "https://${GITHUB_TOKEN}@github.com/jacxi-shipping/JXbidding.git" .
  fi
fi

# 8. Create .env.docker if it doesn't exist
if [ ! -f "${APP_DIR}/.env.docker" ]; then
  echo ">>> Creating .env.docker — YOU MUST EDIT THIS FILE!"
  cp "${APP_DIR}/.env.docker.example" "${APP_DIR}/.env.docker"
  echo ""
  echo "!!! IMPORTANT: Edit ${APP_DIR}/.env.docker with your production values !!!"
  echo "    Set NEXT_PUBLIC_API_URL=/api when serving the app behind Nginx on this droplet."
  echo "    Set CORS_ORIGINS to your public site origin (for example https://your-domain.com)."
  echo "    nano ${APP_DIR}/.env.docker"
  echo ""
fi

# 9. Configure Nginx reverse proxy with WebSocket support
DROPLET_IP=$(curl -s http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address 2>/dev/null || hostname -I | awk '{print $1}')

cat > /etc/nginx/sites-available/jxbidding << NGINX_CONF
# JXbidding — Nginx Reverse Proxy with WebSocket Support
upstream frontend {
    server 127.0.0.1:3000;
}

upstream backend {
    server 127.0.0.1:4000;
}

server {
    listen 80;
    server_name ${DOMAIN:-${DROPLET_IP}};

    # Frontend (Next.js)
    location / {
        proxy_pass http://frontend;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    # Copart live proxy websocket upgrades
    location /api/auction-accounts/copart-live/proxy-ws/ {
      proxy_pass http://backend;
      proxy_http_version 1.1;
      proxy_set_header Upgrade \$http_upgrade;
      proxy_set_header Connection "upgrade";
      proxy_set_header Host \$host;
      proxy_set_header X-Real-IP \$remote_addr;
      proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto \$scheme;

      proxy_read_timeout 86400s;
      proxy_send_timeout 86400s;
    }

    # Browserless DevTools websocket upgrades
    location /api/auction-accounts/copart-live/browserless-viewer-ws/ {
      proxy_pass http://backend;
      proxy_http_version 1.1;
      proxy_set_header Upgrade \$http_upgrade;
      proxy_set_header Connection "upgrade";
      proxy_set_header Host \$host;
      proxy_set_header X-Real-IP \$remote_addr;
      proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto \$scheme;

      proxy_read_timeout 86400s;
      proxy_send_timeout 86400s;
    }

    # Backend API
    location /api/ {
        proxy_pass http://backend;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;

        # Timeouts for long-running scraper requests
        proxy_read_timeout 300s;
        proxy_connect_timeout 60s;
    }

    # WebSocket — Socket.IO for live bidding
    location /live-bidding/ {
        proxy_pass http://backend/live-bidding/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;

        # WebSocket timeouts
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }

    # Socket.IO polling fallback
    location /socket.io/ {
        proxy_pass http://backend/socket.io/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
NGINX_CONF

ln -sf /etc/nginx/sites-available/jxbidding /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

echo ""
echo "=== Setup Complete ==="
echo ""
echo "Next steps:"
echo "  1. Edit your env file:  nano ${APP_DIR}/.env.docker"
echo "  2. Validate config:     cd ${APP_DIR} && docker compose --env-file .env.docker config >/dev/null"
echo "  3. Build and start:     cd ${APP_DIR} && docker compose --env-file .env.docker up -d --build"
echo "  4. Check logs:          docker compose --env-file .env.docker logs -f"
echo "  5. Health check:        curl http://localhost:4000/api/health"
echo ""
echo "Your app will be available at: http://${DROPLET_IP}"
echo ""
echo "For SSL (HTTPS), install Certbot:"
echo "  apt install certbot python3-certbot-nginx"
echo "  certbot --nginx -d yourdomain.com"
echo ""
echo "WebSocket endpoint: ws://${DROPLET_IP}/live-bidding/"
echo "Cron jobs: Auction sync runs every 15 minutes automatically"
echo ""
