# ZENϕ

ZENϕ is an online fashion store built with a Next.js frontend, a NestJS API, and
PostgreSQL persistence managed with TypeORM migrations. The store sells
camisetas, calças, casacos, shorts and acessórios. Visitors can browse the
catalog, search products, keep favorites and recent views, use an AI shopping
assistant, and manage a cart. Customers can check out with Pix, card or boleto,
follow orders, request returns, review delivered products, and manage their
account. Administrators manage products, home content, orders, returns,
coupons, newsletter subscribers and account settings.

## Site screenshots

![Store home page](docs/home.png)

![Product catalog](docs/produtos.png)

## Features

- Home page with hero carousel, marquee, banners, showcase sections and best
  sellers, all configured from the admin panel.
- Category pages (camisetas, calças, casacos, shorts, acessórios), product
  catalog with filters and sorting, product search, offers page and product
  pages with gallery, color and size variants and stock status.
- Recently viewed products, favorites and cart for authenticated users.
- Product reviews with photos, limited to one review per product per delivered
  order, with administrator moderation.
- Checkout with coupons, Pix, card or boleto, stock reservation and payment
  confirmation. In development a simulated payment provider is used; production
  uses Mercado Pago checkout and webhook.
- Orders with status timeline, order messages, delivery confirmation, cancel,
  and return requests (RMA) with administrator approval, rejection and refund
  retry.
- Real-time order updates and administrator notifications through Socket.IO.
- Accounts with registration, sign-in, e-mail verification, password reset,
  e-mail change with confirmation, profile photo, and account deletion with
  confirmation links. Checkout and the AI assistant require a verified e-mail.
- AI shopping assistant with product recommendations, cart actions, checkout
  link and order status.
- Transactional e-mail through Resend, newsletter subscription and
  unsubscription, stock alerts and coupon e-mails.
- Light and dark themes, responsive layout, accessible FAQ accordion on the
  support page, descriptive image alternative texts, and Support, Privacy and
  Terms pages.
- Administrator panel for products (create, edit, archive, delete, restock),
  home content, orders, returns, coupons, newsletter and account settings.

## Architecture diagram

![ZENϕ project architecture](docs/zenphi-architecture.png)

## Technology and architecture

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, Tabler icons
  and Socket.IO client.
- **Backend:** NestJS 12 REST API, TypeORM, Sharp image processing, Argon2id
  password hashing, JWT with `jose`, BullMQ and Socket.IO.
- **Database:** PostgreSQL 18.
- **Cache and queues:** Redis 7 with BullMQ queues (`emails`, `uploads` and
  `returns`, prefix `zenphi`) and shared application state.
- **Worker:** separate container from the same backend image
  (`src/worker.ts`), which runs e-mail delivery, Sharp image processing,
  scheduled account deletion and return refund retries.
- **External services:** Gemini API for the shopping assistant, Resend for
  e-mail, and Mercado Pago for payments (simulated provider in development).
- **Local orchestration:** Docker Compose.

The browser talks to the Next.js frontend on port `3003`. The frontend proxies
API calls through its own `/api/*` routes (BFF) and sets HttpOnly cookies, so
tokens never reach browser code. The frontend reaches the API internally at
`http://backend:3002`. The NestJS API on port `3002` validates requests, reads
and writes PostgreSQL, stores state in Redis and publishes jobs to BullMQ. The
worker consumes jobs from Redis, writes final WebP files to the shared
`uploads-data` volume (or S3/R2 when configured), updates PostgreSQL and sends
e-mail through Resend. Redis, PostgreSQL, the worker and the backend have no
public port in production. Locally, only `127.0.0.1` ports are published:
frontend `3003`, API `3002` and Bull Board `3004`.

In production, the same backend image runs three entrypoints:
`node dist/main.js` (API), `node dist/worker.js` (worker) and
`node dist/bullboard.js` (Bull Board).

## Run with Docker Compose

Prerequisites: Docker and the Docker Compose plugin.

1. Create the backend environment file:

   ```sh
   cp backend/.env.example backend/.env
   ```

2. Edit `backend/.env`. Set a strong `POSTGRES_PASSWORD` and a random
   `JWT_ACCESS_SECRET` with at least 32 bytes, for example:

   ```sh
   openssl rand -base64 48
   ```

   The assistant stays disabled with a controlled message while
   `GEMINI_API_KEY` is empty. Keep real secrets in `backend/.env`; do not commit
   or share that file.

3. Build and start the services:

   ```sh
   docker compose up --build
   ```

   Run in the background with `docker compose up --build -d`.

4. Apply the database migrations and load the sample catalog:

   ```sh
   docker compose exec backend npm run migration:run
   docker compose exec backend npm run seed
   ```

   - Store: <http://127.0.0.1:3003>
   - API: <http://127.0.0.1:3002>
   - API health: <http://127.0.0.1:3002/health/ready>
   - Bull Board: <http://127.0.0.1:3004>
   - PostgreSQL: inside the Compose network as `db:5432`

Compose waits for the PostgreSQL and Redis health checks before starting the
backend. Data persists in the `postgres-data`, `redis-data` and `uploads-data`
volumes. To stop the services while keeping data, run `docker compose down`. To
also delete the volumes, run `docker compose down -v`.

### Environment configuration

`backend/.env.example` documents every variable with its default. The main
groups are:

- **Database and HTTP:** `POSTGRES_*`, `PORT`, `CORS_WHITELIST`,
  `FRONTEND_URL`, `TRUST_PROXY_HOPS`, body limit and timeouts.
- **Authentication:** `JWT_ACCESS_SECRET`, `REFRESH_TOKEN_TTL_DAYS`,
  `FIRST_USER_IS_ADMIN` (development only: the first created user becomes
  administrator).
- **Rate limits:** all `RL_*` variables are optional and show their defaults.
- **AI assistant:** `GEMINI_API_KEY`, `GEMINI_GUARD_MODEL`,
  `GEMINI_AGENT_MODEL`, `RL_AGENT_*` and `AGENT_MAX_CONCURRENT`.
- **Payments:** `PAYMENT_PROVIDER` (`simulated` for local development;
  production requires `mercadopago`), `MP_ACCESS_TOKEN`,
  `MP_WEBHOOK_SECRET`, `MP_WEBHOOK_URL`, `ORDER_RESERVATION_MINUTES`.
- **Returns:** `RETURN_WINDOW_DAYS`, `RETURN_POSTAGE_DAYS`,
  `RETURN_WORKER_CONCURRENCY`.
- **Redis:** `REDIS_URL`. In production use TLS and a password
  (`rediss://user:password@host:6379`).
- **E-mail:** `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` (optional) and
  `EMAIL_TEST_RECIPIENT`.
- **Uploads:** `UPLOAD_DIR`, `UPLOAD_TMP_DIR`, size and dimension limits,
  `UPLOAD_WEBP_QUALITY`, `UPLOAD_MAX_CONCURRENT` and `UPLOAD_JOB_TIMEOUT_MS`.
  Optional S3/R2 variables are listed in the example file.

Frontend variables are in `frontend/.env.example`:

- `NEXT_PUBLIC_API_URL` (default `http://localhost:3002`)
- `API_URL_INTERNAL` (default `http://localhost:3002`, Compose uses
  `http://backend:3002`)
- `FRONTEND_URL` (default `http://localhost:3003`)
- `NEXT_PUBLIC_MEDIA_ORIGIN` (optional media origin for the CSP `img-src` when
  using S3/R2)

## Accounts and administration

- Register at `/criar-conta` and sign in at `/entrar`. Registration uses a
  short-lived challenge and rate limits. Passwords are hashed with Argon2id.
- With `FIRST_USER_IS_ADMIN=true`, the first registered account becomes the
  administrator. Later accounts are regular users.
- New accounts must confirm their e-mail through the link sent by the worker.
  The AI assistant and checkout reject accounts with an unverified e-mail with
  HTTP 403.
- Signed-in users can recover a forgotten password at `/recuperar-senha`,
  change e-mail with confirmation, change password, upload a profile photo,
  and request account deletion at `/conta`. Deletion is confirmed by e-mail
  link and removes the account and related personal data; a scheduled worker
  job finishes the cleanup.
- Administrators open `/admin`. Tabs: **Produtos**, **Home**, **Pedidos**,
  **Devoluções**, **Cupons**, **Newsletter** and **Conta**.
- Products can be active, draft or archived. Archiving hides a product from the
  store; permanent deletion is a separate action. Restock updates variant
  quantities.
- The **Home** tab manages hero slides, banners, showcase items and favorites
  for the home page.
- The **Pedidos** tab lists orders, advances fulfillment status, cancels
  orders, sends messages and shows new-order notifications. Customers follow
  the same conversation on the order page.
- The **Devoluções** tab approves, rejects or retries refunds for return
  requests.
- The **Cupons** tab creates percentage or fixed-value coupons, edits,
  deletes and sends coupons by e-mail to subscribers.
- The **Newsletter** tab lists subscribers.

## Orders, payments and returns

- Checkout (`POST /orders/checkout`) requires authentication and a verified
  e-mail. Items must have size and color. The API reserves stock while the
  order waits for payment (`ORDER_RESERVATION_MINUTES`, default 15).
- `PAYMENT_PROVIDER=simulated` approves or declines test cards and generates
  mock Pix and boleto codes, with no external call. `PAYMENT_PROVIDER=mercadopago`
  creates a Mercado Pago checkout and validates the webhook at
  `POST /payments/webhook/mercadopago` using `MP_WEBHOOK_SECRET`.
- Order statuses: aguardando pagamento, pagamento recusado, pagamento
  aprovado, em separação, enviado, entregue, cancelado and expirado.
- Customers confirm delivery, cancel eligible orders, send order messages and
  request a return after delivery. The return window and postage deadline are
  configured by `RETURN_WINDOW_DAYS` (default 30) and `RETURN_POSTAGE_DAYS`
  (default 7).
- Order status changes, order messages and administrator notifications are
  pushed through Socket.IO; connections are authenticated with the access
  token.

## AI shopping assistant

![Shopping assistant](docs/agente.png)

The storefront shows a shopping assistant widget. It uses Google Gemini
through the REST API (`GEMINI_AGENT_MODEL`, default `gemini-3.5-flash-lite`).
Leave `GEMINI_API_KEY` empty to keep the assistant disabled with a controlled
message. Production and local use need an account with a verified e-mail.

How a message is handled:

1. The message is normalized and checked against size (250 characters) and a
   static pre-LLM filter that blocks prompt injection, code, markup, URLs and
   payload shapes without calling a model.
2. A lightweight guard model (`GEMINI_GUARD_MODEL`, no tools) classifies the
   message as `IN_SCOPE` or `OUT_OF_SCOPE`. The scope covers product search
   and recommendations (including requests by style, occasion or climate),
   cart actions, checkout and order status. Anything else receives the fixed
   reply: "Só consigo ajudar com busca de produtos, seu carrinho e status de
   pedidos da loja."
3. The main model can call four tools: `search_products`, `manage_cart`,
   `open_checkout` and `get_order_status`. Tools enforce user identity from
   the HTTP context, never from model arguments, and the service deduplicates
   repeated identical calls in one turn.
4. The response may include a structured action that renders UI cards: product
   results, updated cart, checkout button or order status. Product cards come
   from the last `search_products` call; when the reply names only a subset of
   the returned products, only the named products are sent as cards.
5. Sessions keep short history in Redis (24-hour TTL). Each session has a
   hard limit of 15 messages; deleting a session clears history but not the
   turn counter. Default rate limits are 20 messages per minute per user, 8
   per minute per session and 120 per day, with `AGENT_MAX_CONCURRENT` (4)
   concurrent model requests.

When the assistant opens checkout it only links to `/checkout`; payment, Pix,
boleto, card and coupon choices happen on the store checkout page. The
assistant never asks for card numbers, passwords or other sensitive data.

## E-mail, newsletter, coupons and stock alerts

- Transactional e-mail uses Resend. Set `RESEND_API_KEY`, `EMAIL_FROM`,
  `EMAIL_REPLY_TO` (optional) and `EMAIL_TEST_RECIPIENT` in `backend/.env`.
- Without a verified domain the sender must stay at `resend.dev`, and Resend
  only delivers to the account owner address. Outside production every message
  is redirected to `EMAIL_TEST_RECIPIENT` and the subject gets the prefix
  `[para: <original address>]`.
- If `EMAIL_TEST_RECIPIENT` is empty outside production, the worker only logs
  the message and does not call Resend. Production boot fails while
  `EMAIL_FROM` still uses `resend.dev`.
- E-mail jobs run in the worker container. `EMAIL_WORKER_CONCURRENCY` and
  `EMAIL_WORKER_MAX_PER_SECOND` control parallelism and the Resend per-second
  cap; `UPLOAD_WORKER_CONCURRENCY` controls Sharp parallelism.
- The worker sends verification, password reset, e-mail change, account
  deletion confirmation, order updates, return updates and coupon e-mails.
- Visitors subscribe to the newsletter and to out-of-stock alerts. The
  unsubscribe page is `/descadastrar-newsletter`. Subscribe, unsubscribe and
  stock alert endpoints have their own IP rate limits.
- Coupons support percentage or fixed-value discounts and can be sent to
  newsletter subscribers from the admin panel.

## Redis, queues, worker and Bull Board

- The `redis` service stores BullMQ queues (prefix `zenphi`, queues `emails`,
  `uploads` and `returns`), rate-limit counters, recent-viewed lists and
  assistant session state. It has no published port: only the backend, worker
  and Bull Board containers reach it at `redis://redis:6379`. Redis runs with
  `appendonly yes` and `maxmemory-policy noeviction`, as BullMQ requires.
- The API (`app-backend`) only validates requests and enqueues jobs. Consumers
  run in a separate container (`app-worker`) built from the same backend image,
  with a second entrypoint (`src/worker.ts`). The worker consumes e-mail jobs,
  scheduled account deletions, return expiry and refund retries, persistent
  late-payment refund outbox jobs (`payment_refunds`) and Sharp image
  processing (`uploads` queue).
- In production, run the same image with `npm run start:worker:prod` (command
  `node dist/worker.js`).
- Bull Board shows the `emails`, `uploads` and `returns` queues (waiting,
  active, delayed, completed and failed jobs, retries and job payloads) at
  `http://127.0.0.1:3004`. It runs in its own container (`app-bullboard`) and
  is published only on the loopback interface. HTTP Basic auth is enabled when
  `BULL_BOARD_USER` and `BULL_BOARD_PASSWORD` are set; both are required in
  production and when only one is set. Without credentials Bull Board refuses
  to start unless `BULL_BOARD_ALLOW_UNAUTHENTICATED=true`, which docker compose
  sets only for local development. In production run the same image with
  `node dist/bullboard.js`.

## Recently viewed products

`POST /products/:slug/view` records a visit in Redis (sorted set of product
ids, at most 20, 30-day TTL). Logged users are keyed by their verified JWT id;
visitors get an HttpOnly `zen_visitor` cookie (`__Host-zen_visitor` in
production) created on the first view. `GET /products/recently-viewed` reads
the ids and hydrates active products from Postgres, with
`Cache-Control: private, no-store`. A Redis failure returns an empty list and
never breaks the product page. Account deletion removes `recent:user:<id>`.

## Images and uploads

- Sample images from other brands are not stored in the repository or in
  `frontend/public`. Free project images (3 hero slides, 2 desktop/mobile
  banners, 5 showcase cutouts and all 39 catalog images) live in
  `backend/seed-assets/` and are copied to `UPLOAD_DIR` by the seed, re-encoded
  to WebP with metadata stripped. An optional `SEED_ASSET_DIR` can override the
  bundled folder (files directly in it or in `product-images/` and
  `home-images/`).
- Images uploaded later through the admin panel are runtime data. The API
  checks the file basics and sends the image to the `uploads` queue; the
  worker runs Sharp and stores WebP files in `UPLOAD_DIR` (mounted as the
  shared `uploads-data` volume in both `app-backend` and `app-worker`; with
  S3/R2 configured, the worker writes to the bucket). Files are re-encoded to
  WebP with UUID names and EXIF metadata removed. Defaults: max 5 MB, max 1920
  pixels wide.
- The API serves images at `/uploads/:filename`, and the frontend proxies them
  at `/api/uploads/:filename`. `frontend/public` keeps only the icon and logo.
- The API writes the image to a shared temp folder (`UPLOAD_TMP_DIR`, default
  `UPLOAD_DIR/.upload-tmp`) and sends only the random temp filename, MIME type,
  mode and expiry time to the queue; image bytes never go to Redis. The worker
  always deletes the temp file after processing.
- Jobs carry no image data: completed metadata stays 60 seconds (max 20) and
  failed jobs stay 5 minutes (max 20). If `app-worker` is stopped, upload
  requests fail with 503 after `UPLOAD_JOB_TIMEOUT_MS`; the API removes the
  queued job and temp file, and a late job past its expiry is discarded before
  saving any output.
- The seed creates the sample catalog with all bundled images by default,
  updates product image URLs and alternative texts, and fills each default
  Home section (hero, banners, showcase, favorites) only while that section is
  empty, so admin-configured content is never overwritten. It never deletes
  files already in `UPLOAD_DIR`. Run `docker compose exec backend npm run seed`
  again to repopulate the catalog.

## REST API

Most endpoints are also proxied by the frontend at `/api/...` through the
same-origin BFF routes, which keep tokens in HttpOnly cookies. The main backend
routes are:

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /health/live`, `GET /health/ready` | Public | Liveness and readiness checks |
| `POST /auth/challenge` | Public | Create a short-lived action challenge for registration and account flows |
| `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Public / session | Account registration and sessions |
| `GET /auth/me`, `PATCH /auth/password`, `PATCH /auth/email` | Authenticated | Profile, password and e-mail change |
| `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/email/cancel`, `POST /auth/confirm-email-change` | Public / authenticated | E-mail verification and change confirmation |
| `POST /auth/forgot-password`, `POST /auth/reset-password` | Public | Password recovery |
| `POST /auth/account/delete`, `POST /auth/account/delete/confirm`, `POST /auth/account/delete/cancel` | Authenticated / public token | Account deletion request, confirmation and cancel |
| `GET /products`, `GET /products/search`, `GET /products/recently-viewed`, `GET /products/:slug` | Public | Catalog, search, recently viewed and product details |
| `POST /products/:slug/view` | Public | Record a recent view |
| `GET /categories`, `GET /home` | Public | Categories and home content |
| `GET /cart`, `POST /cart/items`, `PATCH /cart/items/:itemId`, `DELETE /cart/items/:itemId` | Authenticated | Cart |
| `GET /favorites`, `POST /favorites`, `DELETE /favorites/:variantId` | Authenticated | Favorites |
| `GET /product-reviews/:slug`, `GET /product-reviews/:slug/eligible`, `POST /product-reviews/:slug`, `PATCH /product-reviews/:slug/:id`, `DELETE /product-reviews/:slug/:id` | Public / authenticated | Product reviews |
| `GET /profile-photo`, `POST /profile-photo`, `DELETE /profile-photo` | Authenticated | Profile photo |
| `GET /orders/config`, `GET /orders`, `GET /orders/:id` | Authenticated | Checkout config and orders |
| `POST /orders/checkout`, `POST /orders/coupon-preview` | Authenticated (verified e-mail for checkout) | Create order and preview a coupon |
| `POST /orders/:id/pay`, `POST /orders/:id/payments/:paymentId/simulate-confirm` | Authenticated | Start payment and confirm simulated payment |
| `POST /orders/:id/confirm-delivery`, `POST /orders/:id/cancel`, `POST /orders/:id/messages`, `POST /orders/:id/returns` | Authenticated | Delivery, cancel, messages and returns |
| `POST /payments/webhook/mercadopago` | Public webhook | Mercado Pago payment notifications |
| `POST /newsletter/subscribe`, `POST /newsletter/unsubscribe`, `POST /newsletter/stock-alerts` | Public | Newsletter and stock alerts |
| `POST /agent/chat` | Authenticated (verified e-mail) | Send a message to the shopping assistant |
| `DELETE /agent/sessions/:sessionId` | Authenticated | Delete assistant conversation history |
| `GET /uploads/:filename` | Public | Serve an uploaded image |
| `GET /admin/products`, `GET /admin/products/:id`, `POST /admin/products`, `PATCH /admin/products/:id`, `DELETE /admin/products/:id`, `POST /admin/products/:id/restock`, `DELETE /admin/products/:id/permanent` | Administrator | Product administration |
| `GET /admin/home`, `PUT /admin/home` | Administrator | Home content |
| `GET /admin/orders`, `GET /admin/orders/notifications`, `DELETE /admin/orders/notifications`, `GET /admin/orders/:id`, `POST /admin/orders/:id/advance`, `POST /admin/orders/:id/cancel`, `POST /admin/orders/:id/messages` | Administrator | Order administration |
| `GET /admin/returns`, `POST /admin/returns/:id/approve`, `POST /admin/returns/:id/retry-refund`, `POST /admin/returns/:id/reject`, `GET /admin/settings`, `PATCH /admin/settings` | Administrator | Returns and store settings |
| `GET /admin/coupons`, `POST /admin/coupons`, `PATCH /admin/coupons/:id`, `DELETE /admin/coupons/:id`, `POST /admin/coupons/:id/send` | Administrator | Coupons |
| `GET /admin/newsletter/subscribers` | Administrator | Newsletter subscriber list |
| `DELETE /admin/product-reviews/:id` | Administrator | Moderate reviews |
| `POST /admin/uploads`, `DELETE /admin/uploads/:filename` | Administrator | Upload and remove images |

## Security and rate limits

- The frontend keeps the access token in memory and the refresh token in an
  HttpOnly cookie set by the Next.js BFF routes. Refresh rotates tokens.
- API responses set common security headers, and served uploads set a
  restrictive `Content-Security-Policy`. CORS uses `CORS_WHITELIST` and
  `FRONTEND_URL`; state-changing requests use an origin guard.
- Request size and timeouts are bounded (`REQUEST_BODY_LIMIT`,
  `REQUEST_TIMEOUT_MS`, headers and keep-alive timeouts).
- Rate limits cover IP, account, session and operation scopes for auth,
  checkout, payments, uploads, reviews, newsletter, agent, admin and returns.
  All limits are configurable through the `RL_*` variables.
- Sensitive actions require a verified e-mail (`VerifiedEmailGuard` on the AI
  chat and checkout), and destructive changes invalidate sessions when
  applicable.
- `TRUST_PROXY_HOPS` defaults to `0` because there is no reverse proxy locally.
  Increase it only behind a real reverse proxy.

## Run without Docker

Install dependencies in both applications and configure `backend/.env` as
described above. Start PostgreSQL and Redis separately, then start the API,
worker and frontend in separate terminals:

```sh
cd backend
npm ci
npm run start:dev
```

```sh
cd backend
npm run start:worker:dev
```

```sh
cd frontend
npm ci
npm run dev
```

The frontend defaults to an API at `http://localhost:3002`; set
`NEXT_PUBLIC_API_URL` and `API_URL_INTERNAL` if your API uses another address.
The backend defaults to PostgreSQL on `localhost:5432`, Redis on
`localhost:6379` and API port `3002`.

## Tests and code quality

- Backend unit tests use Vitest: `cd backend && npm test`. Watch mode:
  `npm run test:watch`. E2E tests: `npm run test:e2e`.
- Backend build: `npm run build`. Lint: `npm run lint` (oxlint). Format:
  `npm run format`.
- Frontend type check: `cd frontend && npx tsc --noEmit`. Lint:
  `npm run lint`. Production build: `npm run build`.
- Inside Compose, run commands in the containers, for example:
  `docker compose exec backend npx vitest run src/agent`.

## Project structure

```text
backend/                 NestJS API, worker and Bull Board entrypoints
backend/seed-assets/     Bundled project images copied by the seed
backend/src/agent/       Shopping assistant (Gemini client, prompts, tools, sessions)
backend/src/auth/        Accounts, tokens, e-mail flows and guards
backend/src/catalog/     Products, categories, search and admin product routes
backend/src/database/    TypeORM entities, migrations and seed
backend/src/orders/      Checkout, orders, payments, webhook and Socket.IO gateway
backend/src/promotions/  Coupons, newsletter and stock alerts
backend/src/returns/     Return requests and refund processing
backend/src/reviews/     Product reviews and profile photos
backend/src/uploads/     Upload queue producer and image serving
frontend/                Next.js storefront, admin panel and BFF API routes
frontend/src/app/        Store routes, account pages, admin and API proxy routes
frontend/src/components/ UI components (catalog, cart, checkout, assistant, FAQ)
docs/                    README screenshots
compose.yml              Local Docker Compose services and volumes
README.md                Project setup and feature documentation
```
