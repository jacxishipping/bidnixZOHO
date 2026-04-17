#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────
# JXBidding — Full Environment Setup Script
# Run on a fresh Ubuntu 22.04+ / Debian 12+ server.
# Usage: chmod +x setup.sh && sudo ./setup.sh
# ─────────────────────────────────────────────────────────
set -euo pipefail

# ── Colors ───────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
info()  { echo -e "${GREEN}[INFO]${NC}  $*"; }
warn()  { echo -e "${YELLOW}[WARN]${NC}  $*"; }
error() { echo -e "${RED}[ERROR]${NC} $*"; exit 1; }

# ── Must run as root ─────────────────────────────────────
[[ $EUID -eq 0 ]] || error "Run this script with sudo or as root."

APP_USER="${APP_USER:-jxbidding}"
APP_DIR="${APP_DIR:-/opt/jxbidding}"
NODE_VERSION="20"

# ─────────────────────────────────────────────────────────
# 1. System packages
# ─────────────────────────────────────────────────────────
info "Updating system packages..."
apt-get update -qq && apt-get upgrade -y -qq

info "Installing base dependencies..."
apt-get install -y -qq \
  curl git build-essential ca-certificates gnupg lsb-release \
  openssl jq unzip wget

# ─────────────────────────────────────────────────────────
# 2. Node.js (via NodeSource)
# ─────────────────────────────────────────────────────────
if ! command -v node &>/dev/null; then
  info "Installing Node.js ${NODE_VERSION}..."
  curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash -
  apt-get install -y -qq nodejs
fi
info "Node $(node -v) / npm $(npm -v)"

# ─────────────────────────────────────────────────────────
# 3. Docker & Docker Compose
# ─────────────────────────────────────────────────────────
if ! command -v docker &>/dev/null; then
  info "Installing Docker..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi
info "Docker $(docker --version)"

# ─────────────────────────────────────────────────────────
# 4. Create app user & directory
# ─────────────────────────────────────────────────────────
if ! id "$APP_USER" &>/dev/null; then
  info "Creating user ${APP_USER}..."
  useradd -m -s /bin/bash "$APP_USER"
  usermod -aG docker "$APP_USER"
fi

mkdir -p "$APP_DIR"
chown "$APP_USER":"$APP_USER" "$APP_DIR"

# ─────────────────────────────────────────────────────────
# 5. Clone / copy project
# ─────────────────────────────────────────────────────────
info "Place your project files in ${APP_DIR}"
info "(clone your repo or scp the project folder there)"
echo ""
echo "  Example:  git clone <your-repo-url> ${APP_DIR}"
echo ""

# ─────────────────────────────────────────────────────────
# 6. Generate .env if missing
# ─────────────────────────────────────────────────────────
ENV_FILE="${APP_DIR}/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  info "Generating .env from template..."

  JWT_SECRET=$(openssl rand -base64 48)
  ENCRYPTION_KEY=$(openssl rand -hex 32)

  cat > "$ENV_FILE" <<ENVEOF
# ── Generated on $(date -u +"%Y-%m-%dT%H:%M:%SZ") ──

NODE_ENV=production
PORT=4000
NEXT_PUBLIC_API_URL="http://localhost:4000/api"

# ── Database ─────────────────────────────────────
# IMPORTANT: Replace with your actual PostgreSQL connection string.
DATABASE_URL="postgres://jxbidding:CHANGE_ME@localhost:5432/jxbidding?sslmode=require"

# ── Auth ─────────────────────────────────────────
JWT_SECRET="${JWT_SECRET}"
JWT_EXPIRES_IN="1d"

# ── Encryption ───────────────────────────────────
AUCTION_CREDENTIALS_ENCRYPTION_KEY="${ENCRYPTION_KEY}"

# ── Proxy (required for Copart scraping) ─────────
PROXY_SERVER="dc.oxylabs.io:8001"
PROXY_USERNAME="CHANGE_ME"
PROXY_PASSWORD="CHANGE_ME"
SCRAPER_USE_PROXY="true"

# ── Redis & Browserless (set by docker-compose) ──
REDIS_URL="redis://localhost:6379"
BROWSERLESS_URL="ws://localhost:3100"
BROWSERLESS_TOKEN="jxbidding-scraper"
AUCTION_SYNC_CRON="*/5 * * * *"

# ── Copart ───────────────────────────────────────
TARGET_LOGIN_URL=https://www.copart.com/login
DASHBOARD_URL=https://www.copart.com/dashboard

# ── Scraper ──────────────────────────────────────
SCRAPER_HEADLESS="true"
SCRAPER_EXTRACTION_SELECTOR=".currencyAmount"
SCRAPER_USERNAME_SELECTOR="input#username||input[name='username']||input[type='email']||input[autocomplete='username']||input[name*='user']||input[type='text']"
SCRAPER_PASSWORD_SELECTOR="input#password||input[name='password']||input[type='password']"
SCRAPER_LOGIN_BUTTON_SELECTOR="button[data-uname='loginSigninmemberbutton']||button[type='submit']"
ENVEOF

  chown "$APP_USER":"$APP_USER" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  warn ".env created at ${ENV_FILE} — edit it with your real credentials!"
else
  info ".env already exists at ${ENV_FILE}"
fi

# ─────────────────────────────────────────────────────────
# 7. Start infrastructure (Redis + Browserless)
# ─────────────────────────────────────────────────────────
info "Starting Redis and Browserless via Docker Compose..."
cd "$APP_DIR"
if [[ -f docker-compose.yml ]]; then
  sudo -u "$APP_USER" docker compose up -d redis browserless
  info "Waiting for containers to become healthy..."
  sleep 5
  docker compose ps
fi

# ─────────────────────────────────────────────────────────
# 8. Install dependencies & build
# ─────────────────────────────────────────────────────────
info "Installing npm dependencies..."
cd "$APP_DIR"
sudo -u "$APP_USER" npm ci

info "Generating Prisma client..."
sudo -u "$APP_USER" npx prisma generate

info "Running database migrations..."
sudo -u "$APP_USER" npx prisma migrate deploy

info "Building frontend..."
sudo -u "$APP_USER" npm run build

info "Building backend..."
sudo -u "$APP_USER" npm run backend:build

# ─────────────────────────────────────────────────────────
# 9. Optional: seed database
# ─────────────────────────────────────────────────────────
read -rp "Seed the database with initial data? [y/N] " SEED_ANSWER
if [[ "${SEED_ANSWER,,}" == "y" ]]; then
  info "Seeding database..."
  sudo -u "$APP_USER" npx prisma db seed
fi

# ─────────────────────────────────────────────────────────
# 10. Create systemd services
# ─────────────────────────────────────────────────────────
info "Creating systemd service for the backend..."
cat > /etc/systemd/system/jxbidding-backend.service <<EOF
[Unit]
Description=JXBidding NestJS Backend
After=network.target docker.service
Requires=docker.service

[Service]
Type=simple
User=${APP_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=/usr/bin/node dist/src/main.js
Restart=on-failure
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

info "Creating systemd service for the frontend..."
cat > /etc/systemd/system/jxbidding-frontend.service <<EOF
[Unit]
Description=JXBidding Next.js Frontend
After=jxbidding-backend.service

[Service]
Type=simple
User=${APP_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=/usr/bin/npx next start -p 3000
Restart=on-failure
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable jxbidding-backend jxbidding-frontend

# ─────────────────────────────────────────────────────────
# 11. Start services
# ─────────────────────────────────────────────────────────
info "Starting JXBidding services..."
systemctl start jxbidding-backend
sleep 3
systemctl start jxbidding-frontend

# ─────────────────────────────────────────────────────────
# Done
# ─────────────────────────────────────────────────────────
echo ""
echo "════════════════════════════════════════════════════════"
echo -e "${GREEN} JXBidding setup complete!${NC}"
echo "════════════════════════════════════════════════════════"
echo ""
echo "  Frontend:  http://<server-ip>:3000"
echo "  Backend:   http://<server-ip>:4000/api/health"
echo ""
echo "  Manage services:"
echo "    systemctl status  jxbidding-backend"
echo "    systemctl status  jxbidding-frontend"
echo "    journalctl -u jxbidding-backend -f"
echo ""
echo "  IMPORTANT — before first use:"
echo "    1. Edit ${APP_DIR}/.env with your real DATABASE_URL and proxy credentials"
echo "    2. Restart:  systemctl restart jxbidding-backend jxbidding-frontend"
echo ""
