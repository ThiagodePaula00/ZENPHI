# ZENϕ

ZENϕ is a new online fashion store. The project is currently focused on
building the user interface; database persistence with TypeORM will be
configured when that part of the application is implemented.

## Run with Docker Compose

```sh
docker compose up --build
```

## Test images

The temporary images under `frontend/public/images` are ignored by Git because
they are test assets, not final project content. They are not committed or
included in cloud builds made from the repository. A local Docker build will
include them if the files exist in the build context.

To use images locally or in a deployment, recreate these directories with the
same names and add the expected files:

- `frontend/public/images/hero/`: `hero-1.avif`, `hero-2.avif`,
  `hero-3.webp`, `hero-4.webp`, and `hero-5.avif`.
- `frontend/public/images/rotateImages/`: `produto-1.png`, `produto-2.png`,
  `produto-3.png`, `produto-4.avif`, `produto-5.png`, and `produto-6.png`.
