# ZENϕ

ZENϕ is an online fashion store built with a Next.js frontend, a NestJS API,
and PostgreSQL persistence managed with TypeORM migrations. The architecture
overview is in [docs/arquitetura-zenphi.png](docs/arquitetura-zenphi.png).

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

## Redis, queues, worker and e-mail

The `redis` service stores BullMQ queues (prefix `zenphi`, queues `emails` and
`uploads`) and shared application state. It has no published port: only the
backend and worker containers reach it at `redis://redis:6379`. Redis runs with
`appendonly yes` and `maxmemory-policy noeviction`, as BullMQ requires. In
production set `REDIS_URL` with TLS and a password
(`rediss://user:password@host:6379`).

The API (`app-backend`) only validates requests and enqueues jobs. Consumers
run in a separate container (`app-worker`) built from the same backend image,
with a second entrypoint (`src/worker.ts`). The worker consumes e-mail jobs,
scheduled account deletions and Sharp image processing (`uploads` queue).
`EMAIL_WORKER_CONCURRENCY` and `EMAIL_WORKER_MAX_PER_SECOND` control e-mail
parallelism and the Resend per-second cap; `UPLOAD_WORKER_CONCURRENCY` controls
Sharp parallelism. In production, run the same image with
`npm run start:worker:prod` (command `node dist/worker.js`).

Transactional e-mail uses Resend. Set `RESEND_API_KEY`, `EMAIL_FROM`,
`EMAIL_REPLY_TO` (optional) and `EMAIL_TEST_RECIPIENT` in `backend/.env`.
Without a verified domain the sender must stay at `resend.dev`; outside
production every message is redirected to `EMAIL_TEST_RECIPIENT` and the
subject gets the prefix `[para: <original address>]`. If
`EMAIL_TEST_RECIPIENT` is empty outside production, the worker only logs the
message and does not call Resend. Production boot fails while `EMAIL_FROM`
still uses `resend.dev`.

## Bull Board

Bull Board shows the `emails` and `uploads` queues (waiting, active, delayed,
completed and failed jobs, retries and job payloads) at
`http://127.0.0.1:3004`. It runs in its own container (`app-bullboard`) and is
published only on the loopback interface. HTTP Basic auth is enabled when
`BULL_BOARD_USER` and `BULL_BOARD_PASSWORD` are set; both are required in
production and when only one is set. Without credentials Bull Board refuses to
start unless `BULL_BOARD_ALLOW_UNAUTHENTICATED=true`, which docker compose sets
only for local development. In production run the same image with
`node dist/bullboard.js`.

## Recently viewed products

`POST /products/:slug/view` records a visit in Redis (sorted set of product ids,
at most 20, 30-day TTL). Logged users are keyed by their verified JWT id;
visitors get an HttpOnly `zen_visitor` cookie (`__Host-zen_visitor` in
production) created on the first view. `GET /products/recently-viewed` reads
the ids and hydrates active products from Postgres, with
`Cache-Control: private, no-store`. A Redis failure returns an empty list and
never breaks the product page. Account deletion removes `recent:user:<id>`.

## Images and uploads

Template/sample images from other brands are not stored in the repository or
in `frontend/public`. Free project images (3 hero slides, 2 desktop/mobile
banners, 5 showcase cutouts and all 39 catalog images) live in
`backend/seed-assets/` and are copied to `UPLOAD_DIR` by the seed, re-encoded to
WebP with metadata stripped. An optional `SEED_ASSET_DIR` can override the
bundled folder (files directly in it or in `product-images/` and `home-images/`).
Images uploaded later through the admin panel are runtime data: the API checks
the file basics and sends the image to the `uploads` queue; the worker runs
Sharp and stores WebP files in `UPLOAD_DIR` (mounted as the shared
`uploads-data` volume in both `app-backend` and `app-worker`; with S3/R2
configured, the worker writes to the bucket). The API serves them at
`/uploads/:filename`, and the frontend proxies them at
`/api/uploads/:filename`. `frontend/public` keeps only the icon and logo. The
API writes the image to a shared temp folder (`UPLOAD_TMP_DIR`, default
`UPLOAD_DIR/.upload-tmp`) and sends only the random temp filename, MIME type,
mode and expiry time to the queue; image bytes never go to Redis. The worker
always deletes the temp file after processing. Jobs carry no image data:
completed metadata stays 60 seconds (max 20) and failed jobs stay 5 minutes
(max 20). If `app-worker` is stopped, upload requests fail with 503 after
`UPLOAD_JOB_TIMEOUT_MS`; the API removes the queued job and temp file, and a
late job past its expiry is discarded before saving any output.

The seed creates the sample catalog with all bundled images by default, updates
product image URLs/alt text and fills each default Home section (hero, banners,
showcase, favorites) only while that section is empty, so admin-configured
content is never overwritten. It never deletes files already in `UPLOAD_DIR`.
Run `docker compose exec backend npm run seed` again to repopulate the catalog.
