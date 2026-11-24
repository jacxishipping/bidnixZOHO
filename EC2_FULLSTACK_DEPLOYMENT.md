# AWS EC2 Full-Stack Deployment (External PostgreSQL)

This setup deploys the **entire web stack** onto a single Ubuntu EC2 instance using Docker Compose, while connecting to an **external PostgreSQL** database (AWS RDS, Neon, Supabase, etc.):

- **Caddy** terminates HTTPS (automatic Let's Encrypt TLS) on ports `80`/`443` and routes:
  - `/api/*`, `/socket.io/*`, `/live-bidding/*` -> `backend:4000` (with WebSocket upgrades)
  - `/*` -> `frontend:3000`
- **Next.js (`frontend`)** serves the web app on the same origin as the API (no cross-site CORS/cookie issues).
- **NestJS (`backend`)** serves the REST API, Socket.IO, and authenticated viewer/proxy routes.
- **Worker (`worker`)** runs BullMQ job consumers and `@nestjs/schedule` cron jobs.
- **Redis (`redis`)** and **Browserless Chromium (`browserless`)** run privately on the Docker bridge network with no public ports.
- **PostgreSQL** stays external via `DATABASE_URL`.

## 1. Provision the EC2 Instance

### Recommended specs

- **OS:** Ubuntu 24.04 LTS (`x86_64` — recommended for Chromium/Browserless + Puppeteer compatibility)
- **Instance type:**
  - **Production (steady CPU):** `c7i.xlarge` (4 vCPU, 8 GB RAM) or `m7i-flex.xlarge` (4 vCPU, 16 GB RAM)
  - **Lower traffic / budget:** `t3.xlarge` (4 vCPU, 16 GB RAM) or `t3.large` (2 vCPU, 8 GB RAM)
    > Note: `t3`/`t3a` instances default to **unlimited** CPU credit mode and will bill surplus credits if sustained CPU exceeds baseline (e.g., heavy Chromium scraping). Switch to `standard` mode or use `c7i`/`m7i` if CPU stays consistently high.
- **Storage:** 50 GB **encrypted `gp3`** EBS root volume (never store Docker/Redis/Caddy data on ephemeral instance-store disks).
- **Static IP:** Allocate and associate an **Elastic IP (EIP)** so your DNS record and external Postgres allowlist don't change on stop/start.
- **Metadata (IMDSv2):** Require IMDSv2 (`HttpTokens=required`) and set **`HttpPutResponseHopLimit=2`** so Docker bridge containers can reach IMDS if needed.
- **Access:** Attach an IAM Instance Profile with `AmazonSSMManagedInstanceCore` to connect via **AWS Systems Manager Session Manager** without opening port `22`. If you use SSH, restrict TCP `22` to your IP only.

### Security Group inbound rules

| Port              | Protocol | Source        | Purpose                                     |
| ----------------- | -------- | ------------- | ------------------------------------------- |
| `80`              | TCP      | `0.0.0.0/0`   | HTTP -> HTTPS redirect & Let's Encrypt ACME |
| `443`             | TCP      | `0.0.0.0/0`   | HTTPS + WebSockets via Caddy                |
| `22` _(optional)_ | TCP      | Your IP `/32` | SSH (omit if using SSM Session Manager)     |

Do **not** expose `3000`, `4000`, `5432`, `6379`, or `3100`.

### External PostgreSQL connectivity

- **If using AWS RDS in the same VPC:** Allow inbound TCP `5432` on the RDS security group from the **EC2 instance's security group** (no public RDS access needed).
- **If using Neon / Supabase / external Postgres:** Allowlist the EC2 instance's **Elastic IP** and keep `sslmode=require` in `DATABASE_URL`.

### DNS

Create an `A` record pointing your domain (e.g., `app.example.com`) to the EC2 Elastic IP **before** starting Caddy so TLS certificate issuance succeeds immediately.

## 2. Prepare Ubuntu & Install Docker

Connect to the EC2 instance (SSM Session Manager or SSH) and install Docker + the Compose plugin:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
```

Reconnect (or run `newgrp docker`) and verify:

```bash
docker version
docker compose version
```

_(Optional, recommended on 8 GB RAM instances)_ Add a 4 GB swap file so concurrent Next.js + NestJS Docker builds never OOM:

```bash
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 3. Configure Environment Variables

Clone the repository and create `.env.ec2`:

```bash
git clone YOUR_REPOSITORY_URL ~/bidnix
cd ~/bidnix
cp .env.ec2.example .env.ec2
chmod 600 .env.ec2
```

Generate secrets for any new deployment:

```bash
openssl rand -hex 32
```

Edit `.env.ec2` and fill in:

- `DOMAIN` and `ACME_EMAIL`
- `APP_BASE_URL`, `CORS_ORIGINS`, `NEXT_PUBLIC_WEB_URL` (all `https://<DOMAIN>`)
- `DATABASE_URL` (your external PostgreSQL URL)
- `JWT_SECRET`, `AUCTION_CREDENTIALS_ENCRYPTION_KEY`, `BROWSERLESS_TOKEN`

> Take a verified backup of your external PostgreSQL database before the first startup. The `backend` container runs `prisma migrate deploy` automatically on boot.

## 4. Validate, Build, and Start

From `~/bidnix`:

```bash
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml config >/dev/null
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml up -d --build
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml ps
```

Follow startup logs:

```bash
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml logs -f browserless backend worker frontend caddy
```

Verify health:

```bash
curl -f "https://YOUR_DOMAIN/api/health/ready"
curl -fI "https://YOUR_DOMAIN/"
```

## 5. Updates & Rollback

Deploy a new commit:

```bash
cd ~/bidnix
git pull --ff-only
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml up -d --build --remove-orphans
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml ps
```

Roll back to a previous commit:

```bash
git log --oneline -5
git checkout LAST_GOOD_COMMIT
docker compose --env-file .env.ec2 -f docker-compose.ec2.yml up -d --build --remove-orphans
```

## Operational Notes

- **Never run `docker compose down -v`** in production — that deletes `caddy_data` (TLS certificates) and `redis_data` (queued jobs).
- Log rotation is configured (`20m` x `5` files per container) so Docker logs won't exhaust EBS disk space.
- If you later put **Cloudflare** in front of the domain, set Cloudflare SSL/TLS mode to **Full (strict)**.

## 6. Auto-Deploy with GitHub Actions

The workflow [`.github/workflows/deploy-ec2-fullstack.yml`](.github/workflows/deploy-ec2-fullstack.yml) automatically deploys on every push to `main` (when frontend, backend, Prisma, or Docker files change) and can also be triggered manually via **Actions -> Deploy Full Stack to EC2 -> Run workflow**.

Create a GitHub repository **Environment** named `ec2-production` (`Settings -> Environments -> New environment`) and add these secrets:

| Secret                | Required | Value                                                                                                     |
| --------------------- | -------- | --------------------------------------------------------------------------------------------------------- |
| `EC2_HOST`            | Yes      | EC2 public Elastic IP (e.g. `52.14.246.218`)                                                              |
| `EC2_SSH_USER`        | Yes      | `ubuntu`                                                                                                  |
| `EC2_SSH_PRIVATE_KEY` | Yes      | Full contents of your EC2 SSH `.pem` private key                                                          |
| `EC2_SSH_KNOWN_HOSTS` | Yes      | Output of `ssh-keyscan -t ed25519 -H <EC2_HOST>`                                                          |
| `EC2_ENV_FILE`        | Optional | Entire `.env.ec2` file. If omitted, the workflow preserves the existing `~/bidnix/.env.ec2` on the server |
| `EC2_SSH_PORT`        | Optional | SSH port (defaults to `22`)                                                                               |

> Note: Keep your EC2 Security Group open on TCP `22` for GitHub Actions runners (or use a self-hosted runner / SSM if you lock down port `22`).
