# ZENϕ

ZENϕ is an online fashion store built with a Next.js frontend, a NestJS API,
and PostgreSQL persistence managed with TypeORM migrations.

## Run with Docker Compose

Create the local backend environment file and set a database password:

```sh
cp backend/.env.example backend/.env
```

Start the services:

```sh
docker compose up --build
```

Apply the catalog migration and load the sample catalog:

```sh
docker compose exec backend npm run migration:run
docker compose exec backend npm run seed
```

## Redis, queues and e-mail

The `redis` service stores BullMQ queues (prefix `zenphi`, queue `emails`) and
shared application state. It has no published port: only the backend container
reaches it at `redis://redis:6379`. Redis runs with `appendonly yes` and
`maxmemory-policy noeviction`, as BullMQ requires. In production set `REDIS_URL`
with TLS and a password (`rediss://user:password@host:6379`).

Transactional e-mail uses Resend. Set `RESEND_API_KEY`, `EMAIL_FROM`,
`EMAIL_REPLY_TO` (optional) and `EMAIL_TEST_RECIPIENT` in `backend/.env`.
Without a verified domain the sender must stay at `resend.dev`; outside
production every message is redirected to `EMAIL_TEST_RECIPIENT` and the
subject gets the prefix `[para: <original address>]`. If
`EMAIL_TEST_RECIPIENT` is empty outside production, the backend only logs the
message and does not call Resend. Production boot fails while `EMAIL_FROM`
still uses `resend.dev`.

## Recently viewed products

`POST /products/:slug/view` records a visit in Redis (sorted set of product ids,
at most 20, 30-day TTL). Logged users are keyed by their verified JWT id;
visitors get an HttpOnly `zen_visitor` cookie (`__Host-zen_visitor` in
production) created on the first view. `GET /products/recently-viewed` reads
the ids and hydrates active products from Postgres, with
`Cache-Control: private, no-store`. A Redis failure returns an empty list and
never breaks the product page. Account deletion removes `recent:user:<id>`.

## Images and uploads

Template/sample images are not stored in the repository or in `frontend/public`.
Images are runtime data: upload them through the admin panel and the backend
stores WebP files in `UPLOAD_DIR` (mounted as the `uploads-data` volume). The
backend serves them at `/uploads/:filename`, and the frontend proxies them at
`/api/uploads/:filename`. `frontend/public` keeps only the icon and logo.

The seed creates the sample catalog without images by default and never deletes
images already uploaded. To load images from an external folder, set
`SEED_ASSET_DIR` (for example a mounted folder outside the repository) with the
source files in it or in `product-images/` and `home-images/`. Home defaults are
seeded only when those image assets exist. Run `docker compose exec backend npm
run seed` again to repopulate the catalog; configured Home content is kept.
