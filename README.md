# GuildChat — Self-Hosted Discord Alternative



Security-first community platform: **Next.js**, **Argon2id**, **E2E DMs**, **LiveKit voice**, **PostgreSQL**, **Garage**.



## Quick start (local dev)



### Prerequisites



- Node.js 24+ (see `.nvmrc`)

- pnpm 9+

- **PostgreSQL** (local install or free hosted — Docker not required)



### Setup



```bash

# 1. Copy env

cp .env.example .env

# Edit AUTH_SECRET: openssl rand -hex 32



# 2. PostgreSQL (pick one)



# A) Local install (Windows example)

winget install PostgreSQL.PostgreSQL.17

# Set a password for the postgres user during install, then:

# psql -U postgres -c "CREATE DATABASE guildchat;"

# Update DATABASE_URL in .env if your user/password differ



# B) Hosted (zero install) — Neon, Supabase, etc.

# Create a free database and paste the connection string into DATABASE_URL in .env



# 3. Install, migrate & seed

pnpm install

pnpm db:setup



# 4. Verify database connectivity (optional)

pnpm db:check



# 5. Run dev (web + gateway)

pnpm dev

```



- Web: http://localhost:3000

- Gateway health: http://localhost:4000/health

- API health: http://localhost:3000/api/health



**Default admin (after `pnpm db:seed`):** sign in with email `admin@admin.local` and password `admin`.



### Docker (optional — staging / production scaling)



When you want containerized Postgres, Redis, etc.:



```bash

docker compose -f infrastructure/docker-compose.yml up -d

```



See `infrastructure/docker-compose.yml`. Local dev does not require this.



## Project structure



```

apps/web       Next.js UI + API (Auth.js, Argon2 via @repo/server)

apps/gateway   WebSocket server (WSS in production)

apps/worker    Background jobs (stub)

packages/db    Prisma schema + client

packages/server Domain logic + Argon2id

packages/crypto E2E crypto (libsodium)

packages/shared Zod schemas + gateway types

packages/permissions Bitflag permissions

```



## Security



- Passwords hashed with **Argon2id**

- Security headers (HSTS, CSP baseline, X-Frame-Options)

- E2E crypto package ready for Phase 2 DMs

- See `docs/security.md`



## Production



Point your **existing reverse proxy** at:



| Route | Upstream |

|-------|----------|

| `https://yourdomain.com` | web:3000 |

| `wss://yourdomain.com/gateway` | gateway:4000 |

| LiveKit UDP | host ports 50000–50100 |



See `docs/external-proxy.md`. VM deploy installs **Traefik** (`scripts/setup-https.sh`) with HTTPS on `:443` and LiveKit WSS on `:7443`.



## License



AGPL-3.0 or MIT — choose before public release.


