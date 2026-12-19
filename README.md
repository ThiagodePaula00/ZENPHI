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
