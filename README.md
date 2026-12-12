# PageScope

Languages: [English](README.md) | [简体中文](README.zh-CN.md)

PageScope is a self-hosted web analytics and revenue attribution platform. It combines website
analytics, session replay, funnels, user journeys, shared dashboards, import/export, and customer
revenue from Stripe, LemonSqueezy, Polar, Dodo, Yolfi, or the Manual Payment API.

This is an independently maintained project based on the open-source edition of
[Talivia](https://github.com/talivia-group/talivia). Original copyright and MIT license notices are
preserved in [LICENSE](LICENSE). The PageScope repository is
[qrzmvp666666/PageScope](https://github.com/qrzmvp666666/PageScope).

![PageScope dashboard](./public/talivia-gh-main.png)

## Documentation

Start with the setup instructions below. The [upstream Talivia documentation](https://talivia.com/docs)
can be used as a reference for inherited integrations; hosted Talivia services are separate from
PageScope and are not provided by this repository.

## Local development

Requirements: Node.js 22 LTS or 24 LTS, pnpm 10+, and an empty PostgreSQL database.

```bash
cp .env.example .env
openssl rand -hex 32
```

Put the generated value in `APP_SECRET`, then install, migrate, and start PageScope:

```bash
pnpm install --frozen-lockfile
pnpm exec prisma migrate deploy
pnpm dev
```

Open `http://localhost:3000` and sign in with:

- Username: `admin`
- Password: `admin`

Change this bootstrap password immediately under **Settings → Account**.
Administrators can create additional username/password accounts and change their roles on the same
Account page. Password hashes are never shown; every user changes their own password.

Useful checks:

```bash
pnpm lint
pnpm test
pnpm build
```

The baseline migration is for an empty database only. There is no migration path from a hosted
Talivia database.

## Configuration

PageScope has two required settings and one optional integration:

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Connection string for the PostgreSQL database. |
| `APP_SECRET` | Yes | Random value of at least 32 bytes; signs sessions and encrypts saved provider credentials. |
| `COINGECKO_API_KEY` | No | Enables crypto exchange-rate conversion. |

The application remains usable when CoinGecko is not configured or temporarily unavailable.

## First setup

1. Create a website in PageScope.
2. Copy its tracking snippet into your site.
3. Confirm that a visit appears on the dashboard.
4. Optionally enable Session Replay in website settings.
5. Connect customer revenue under **Website settings → Payments**.

Supported revenue inputs include Stripe, LemonSqueezy, Polar, Dodo, Yolfi, and the Manual Payment
API. Subscription lifecycle, refunds, disputes, and first-/last-touch attribution are retained.

Payment-provider webhook URLs are generated from the incoming request origin. When PageScope runs
behind a reverse proxy, forward the original `Host` and `X-Forwarded-Proto` headers.

## Docker

Requirements: Docker Engine with Docker Compose.

```bash
cp .env.example .env
openssl rand -hex 32
```

Put the generated value in `APP_SECRET`, then start PageScope:

```bash
docker compose up --build -d
docker compose ps
```

Open `http://localhost:3000` and change the bootstrap `admin` password immediately. The container
applies the OSS database migration automatically before starting the application.

## Backups and upgrades

Back up the PostgreSQL database and any deployment-specific storage before upgrading. For a
Compose installation, create a logical database backup with:

```bash
docker compose exec -T postgres pg_dump -U talivia -d talivia_oss > talivia-backup.sql
```

Future releases add ordered migrations under `prisma/migrations`. Apply them with
`pnpm exec prisma migrate deploy`; the application container does this during startup. Never edit a
migration that has already been applied to a persistent database.

## Supabase + EdgeOne Makers deployment

- Import this repository as a full-stack Next.js project using Node.js 22, build command
  `pnpm build`, and output directory `.next`.
- Set `DATABASE_URL` and a random `APP_SECRET` for build and runtime. Set `DIRECT_URL` for
  migrations in the build environment. Use Supabase transaction pooling (6543) at runtime
  and session pooling (5432) for migrations.
- URL-encode database passwords. Never prefix secrets with `NEXT_PUBLIC_` or commit them.
- For runtime TLS, append `sslmode=verify-full&sslrootcert=certs/supabase-ca.crt` to the URL.
  For migration TLS, append `sslmode=require&sslcert=certs/supabase-ca.crt&sslaccept=strict`.
  The public Supabase CA is included in `certs/` and packaged through `edgeone.json`
  and Next.js `outputFileTracingIncludes`.
- Set `NODE_OPTIONS=--max-old-space-size=4096` for build-time type checking.
- The build checks the database and runs `prisma migrate deploy`. Do not point preview
  deployments at the production database.
- Application tables enable RLS without Data API policies. PageScope uses its server-side
  database-owner connection and its own authentication, not Supabase Auth.
- Change the bootstrap admin password before making a new installation public.
- After deploying, verify `/api/heartbeat`, `/login`, and the root redirect configured in
  `edgeone.json`.


### CLI deployment and subsequent CI/CD

A project created with Makers CLI is a direct-upload project, not a Git-connected project.
To keep that project, use a Linux GitHub Actions runner to install dependencies, migrate the
schema and run `edgeone makers deploy --platform skill-codex --json --skip-ai-gateway-sync`.
Keep CI credentials in GitHub Secrets. For console-managed Git deployment, import this
repository as a separate Git-connected Makers project instead.

If the native Prisma migration engine cannot trust the CA on macOS, run migrations in a
trusted Linux environment. After confirming migrations are up to date, use
`SKIP_DB_MIGRATION=1 pnpm build` for that local build only. Keep TLS verification enabled
and do not permanently skip migrations in production CI.

## Security and contributions

See [SECURITY.md](SECURITY.md) for vulnerability reporting and deployment guidance, and
[CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow.

PageScope is licensed under the [MIT License](LICENSE).
