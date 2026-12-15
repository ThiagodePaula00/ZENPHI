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

## Test images

The temporary images under `frontend/public/images` are ignored by Git because
they are test assets, not final project content. They are not tracked or
included in builds made from a repository checkout. A local Docker build will
include them if the files exist in the build context.

To use images locally, recreate these directories with the same names and add
the expected files:

- `frontend/public/images/hero/`: `hero-1.avif`, `hero-2.avif`,
  `hero-3.webp`, `hero-4.webp`, and `hero-5.avif`.
- `frontend/public/images/ImageSections/`: the three desktop banners and their
  `horizontalSectionMobile` variants referenced by the homepage carousel.
- `frontend/public/images/productImages/`: the showcase images and the product
  images referenced by the catalog seed in `backend/src/database/seeds/seed.ts`.
