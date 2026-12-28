# Al Ramlah Travels — Droplet Production Deployment (`/opt/alramlah`)

Isolated Docker Compose deployment for `https://alramlahtravels.com` on the shared `moja-prod` DigitalOcean droplet (`167.99.192.191`), built in GitHub Actions and pushed to GHCR (`ghcr.io/alramlahtravels/al-ramlah-travels-web`) so zero Docker build load runs on the droplet.

## Architecture

- **Container**: `alramlah-web` (Node 22 standalone Next.js 16), bound strictly to `127.0.0.1:3010:3000`
- **Resource Caps**: `memory: 1536M`, `cpus: 1.0`, JSON logs capped at `10m × 3`
- **Reverse Proxy**: Existing `moja-buss-caddy-1` (`:80` / `:443`) dynamically imports `/etc/caddy/sites.d/*.caddy`; Al Ramlah owns and syncs [alramlahtravels.caddy](./alramlahtravels.caddy) → `/etc/caddy/sites.d/alramlahtravels.caddy` (zero cross-repo coupling with `moja-buss`)
- **CDN & Edge**: Cloudflare Free in front (`TRUSTED_PROXY_MODE=cloudflare`, SSL/TLS = **Full (Strict)**, Bot Fight Mode enabled)
- **Database**: Existing Neon PostgreSQL (`DATABASE_URL` / `DATABASE_URL_POOLED`)

## One-Time Droplet Bootstrap

```bash
# 1. Create isolated directories on droplet
ssh moja-prod "mkdir -p /opt/alramlah /etc/caddy/sites.d && chmod 750 /opt/alramlah"

# 2. Copy compose.yml + Caddy vhost and populate /opt/alramlah/.env (chmod 600)
scp web/ops/droplet/compose.yml moja-prod:/opt/alramlah/compose.yml
scp web/ops/droplet/alramlahtravels.caddy moja-prod:/etc/caddy/sites.d/alramlahtravels.caddy
ssh moja-prod "touch /opt/alramlah/.env && chmod 600 /opt/alramlah/.env"
# Paste production env vars from Vercel into /opt/alramlah/.env with TRUSTED_PROXY_MODE=cloudflare and PG_POOL_MAX=10

# 3. If GitHub repo is private, log Docker in to GHCR once with a read:packages PAT
ssh moja-prod "echo 'YOUR_GHCR_READ_PAT' | docker login ghcr.io -u YOUR_GITHUB_USER --password-stdin"
```

## GitHub Actions Secrets & Variables (`alramlahtravels/al-ramlah-travels`)

Add under **Repository Settings → Secrets and variables → Actions**:

- **Secrets**:
  - `DROPLET_HOST`: `167.99.192.191`
  - `DROPLET_USER`: `root`
  - `DROPLET_SSH_KEY`: contents of your `~/.ssh/moja_prod` private key
  - `GHCR_READ_USER` *(only if private repo)*: GitHub username
  - `GHCR_READ_TOKEN` *(only if private repo)*: PAT with `read:packages`
- **Variables (optional, for client analytics/verification baked at build time)**:
  - `R2_PUBLIC_URL` (default `https://assets.alramlahtravels.com`)
  - `NEXT_PUBLIC_POSTHOG_KEY`
  - `NEXT_PUBLIC_POSTHOG_REGION` (default `us`)
  - `NEXT_PUBLIC_SENTRY_DSN`
  - `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`
  - `NEXT_PUBLIC_BING_SITE_VERIFICATION`

## Apply `sites.d` Mount on `moja-prod` (One-Time)

After updating `C:\dev\moja-buss\compose.yml` and `C:\dev\moja-buss\deploy\caddy\Caddyfile` with the generic `/etc/caddy/sites.d` mount + `import /etc/caddy/sites.d/*.caddy`, recreate the `caddy` container once so the new volume mount is attached:

```bash
ssh moja-prod "mkdir -p /etc/caddy/sites.d && cd /moja-bus && docker compose up -d caddy && docker compose exec caddy caddy validate --config /etc/caddy/Caddyfile"
```

After that one-time mount, `deploy-droplet.yml` automatically syncs `alramlahtravels.caddy` to `/etc/caddy/sites.d/` and reloads Caddy in-place without touching `moja-buss`.

## Smoke Verification

```bash
ssh moja-prod "curl -fsS http://127.0.0.1:3010/api/health"
curl -i -sS https://alramlahtravels.com/api/health
```
