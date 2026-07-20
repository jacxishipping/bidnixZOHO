# GCloud Ubuntu Deployment

This deployment uses one Docker Compose stack for the JXBidding backend:

- Caddy provides HTTPS and reverse-proxies the API, Socket.IO, and authenticated viewer WebSockets.
- The Next.js frontend remains deployed on Vercel; no frontend container is built or run on the VM.
- Redis runs privately on the VM's Docker network with persistent queue data; it has no public port.
- Browserless runs privately on the VM's Docker network for Chromium/CDP sessions; it has no public port.
- A dedicated worker runs BullMQ jobs and scheduled auction syncs.
- PostgreSQL remains external: the API and worker use the existing URL you provide.

Only ports `80` and `443` are publicly exposed. Do not use the legacy `docker-compose.yml` for this GCloud deployment.

## 1. Create The VM And DNS

Use an Ubuntu 22.04 or newer Compute Engine VM with a reserved external IP. Start with at least 4 vCPUs and 8 GB RAM; Chromium sessions run locally alongside the API, worker, and HTTPS proxy.

1. Assign a network tag such as `jxbidding` to the VM.
2. Create a DNS `A` record from your domain, for example `app.example.com`, to the VM's reserved external IP.
3. Allow web traffic to that tag. Replace the placeholders before running these commands from a machine with `gcloud` access:

```bash
gcloud compute firewall-rules create jxbidding-web \
  --project YOUR_PROJECT_ID \
  --network default \
  --direction INGRESS \
  --action ALLOW \
  --rules tcp:80,tcp:443 \
  --target-tags jxbidding
```

Keep SSH restricted to your administrative IPs through the GCloud firewall. Do not expose ports `3000`, `4000`, `5432`, `6379`, or `3100`.

Caddy obtains the TLS certificate automatically, so DNS must resolve before the stack starts.

## 2. Install Docker On Ubuntu

SSH to the VM, then install Docker and the Compose plugin:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
exit
```

Reconnect to the VM so the new Docker group membership applies. Confirm the installation:

```bash
docker version
docker compose version
```

## 3. Configure The Stack

Clone the repository into a protected application directory:

```bash
sudo mkdir -p /opt/jxbidding
sudo chown "$USER":"$USER" /opt/jxbidding
git clone YOUR_REPOSITORY_URL /opt/jxbidding
cd /opt/jxbidding
cp .env.gcloud.example .env.gcloud
chmod 600 .env.gcloud
```

Copy the real values from the existing private `.env` into `.env.gcloud`, then add the API DNS values below. Do not commit either file. Generate a replacement JWT secret or credential-encryption key only when intentionally rotating secrets:

```bash
openssl rand -hex 32
```

Keep the existing `DATABASE_URL`, `BROWSERLESS_TOKEN`, `JWT_SECRET`, and `AUCTION_CREDENTIALS_ENCRYPTION_KEY` values. PostgreSQL must be reachable from the GCloud VM. The Compose stack sets `REDIS_URL=redis://redis:6379` and `BROWSERLESS_URL=ws://browserless:3000` itself, so do not add a hosted Redis or Browserless URL. Preserve provider-required SSL settings in the database URL, for example `sslmode=require`.

```dotenv
DOMAIN=api.example.com
ACME_EMAIL=ops@example.com
APP_BASE_URL=https://j-xbidding.vercel.app
CORS_ORIGINS=https://j-xbidding.vercel.app
```

Allow inbound PostgreSQL access from the VM's reserved external IP in the database provider's firewall or authorized-network settings. Do not expose the database publicly to all IP addresses. Redis and Browserless have no published VM ports and are reachable only by the backend and worker over the Docker network.

The VM does not create or host a database. The backend applies `prisma migrate deploy` to the external database at startup. Take a verified database backup first. If the database has no Prisma migration history, startup refuses to modify it automatically; review it and baseline it deliberately only when appropriate.

Never enable `ALLOW_LEGACY_DB_BASELINE` by default. A non-empty legacy database should be backed up and reviewed before any migration history is baselined.

## 4. Configure Vercel

The Vercel frontend should keep browser requests on `/api`, but Vercel must proxy that path to the API VM during its build. In the Vercel project environment variables, set:

```dotenv
NEXT_PUBLIC_API_URL=/api
INTERNAL_API_URL=https://api.example.com/api
```

Redeploy Vercel after changing `INTERNAL_API_URL`. The existing Next.js rewrite then sends `/api/*` requests to the VM while preserving the Vercel origin for authentication cookies. Do not put database, Redis, Browserless, JWT, or encryption secrets in Vercel.

## 5. Validate And Start

Run this from `/opt/jxbidding`:

```bash
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml config >/dev/null
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml up -d --build
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml ps
```

The first build can take several minutes. Monitor startup:

```bash
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml logs -f browserless backend worker caddy
```

Verify the public endpoints after every deployment:

```bash
curl -f https://api.example.com/api/health/ready
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml exec -T browserless \
  wget -qO- "http://localhost:3000/json/version?token=$BROWSERLESS_TOKEN"
```

The backend applies Prisma migrations before it becomes healthy. Browserless starts before the backend and worker, and the worker waits for the backend health check before it begins processing queues or cron-driven syncs.

## 6. Updates And Rollback

For a normal release:

```bash
cd /opt/jxbidding
git pull --ff-only
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml up -d --build --remove-orphans
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml ps
```

If a release fails, return to the last known-good Git revision and rebuild:

```bash
git log --oneline -5
git checkout YOUR_LAST_GOOD_COMMIT
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml up -d --build --remove-orphans
```

## 7. Backup And Recovery

The database is not stored in Docker. Use your database provider's backup, point-in-time recovery, and authorized-network controls. Take a verified backup before each migration and test restores into a separate non-production database. Redis queue data is stored in the `jxbidding_redis_data` Docker volume; do not run `docker compose down -v` unless intentionally deleting it.

## Operational Commands

```bash
# View all service status
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml ps

# Tail sync worker logs
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml logs -f worker

# Restart only the worker after changing worker settings
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml up -d --force-recreate worker

# Stop the application without deleting data volumes
docker compose --env-file .env.gcloud -f docker-compose.gcloud.yml down
```

Do not run `docker compose down -v` on the production VM: it deletes the Caddy certificate volumes.

## 8. Deploy With GitHub Actions

The workflow [`.github/workflows/deploy-gcloud-backend.yml`](.github/workflows/deploy-gcloud-backend.yml) uploads only the backend build context, writes `.env.gcloud` from an encrypted GitHub Environment secret, then runs the backend-only Compose stack. It does not upload or build the Vercel frontend, and it does not create a database container. It pulls and runs private Redis and Browserless containers on the VM.

Prepare the VM once after installing Docker. Run this as the same user configured for GitHub Actions SSH:

```bash
sudo mkdir -p /opt/jxbidding
sudo chown "$USER":"$USER" /opt/jxbidding
```

In the GitHub repository, create an Environment named `gcloud-production` and add these Environment secrets:

| Secret                   | Value                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `GCLOUD_HOST`            | VM public IP address or API DNS name.                                                                         |
| `GCLOUD_SSH_USER`        | Ubuntu user allowed to run Docker.                                                                            |
| `GCLOUD_SSH_PRIVATE_KEY` | Complete private SSH deployment key.                                                                          |
| `GCLOUD_SSH_KNOWN_HOSTS` | Trusted `known_hosts` entry for the VM.                                                                       |
| `GCLOUD_ENV_FILE`        | Entire production `.env.gcloud` file, including database, Browserless token, domain, and application secrets. |
| `GCLOUD_SSH_PORT`        | Optional SSH port; defaults to `22`.                                                                          |

Create the `GCLOUD_SSH_KNOWN_HOSTS` value from a trusted machine after verifying the VM fingerprint:

```bash
ssh-keyscan -H -p 22 api.example.com
```

Paste the resulting full line into the secret. The workflow refuses unknown hosts and does not use `StrictHostKeyChecking=no`.

Run the workflow manually from the Actions tab for the first deployment. Later, a push to `main` that changes backend, Prisma, Docker, or GCloud deployment files triggers it automatically. Vercel remains a separate deployment; it only needs the `INTERNAL_API_URL` setting described above.
