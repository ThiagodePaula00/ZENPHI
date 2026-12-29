import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { access, chmod, mkdir } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import sharp from 'sharp';
import type { DataSource, QueryRunner } from 'typeorm';

import dataSource from '../../config/typeorm.js';
import type { ProductCategory, ProductSize } from '../enums.js';

type SeedVariant = {
  size: ProductSize;
  colorName: string;
  colorHex: string | null;
  stock: number;
};

type SeedImage = {
  colorName: string;
  url: string;
  alt: string;
};

type SeedProduct = {
  slug: string;
  name: string;
  description: string;
  category: ProductCategory;
  priceCents: number;
  compareAtPriceCents: number | null;
  isFeatured: boolean;
  imageUrl?: string;
  imageAlt?: string;
  // A set of photos per color lets the gallery show only the selected color.
  colorImages?: SeedImage[];
  variants: SeedVariant[];
};

// Free project images ship in backend/seed-assets. An optional external folder
// can override them through SEED_ASSET_DIR.
const BUNDLED_ASSET_DIR = resolve(process.cwd(), 'seed-assets');
const SEED_ASSET_DIR = process.env.SEED_ASSET_DIR
  ? resolve(process.env.SEED_ASSET_DIR)
  : BUNDLED_ASSET_DIR;
const ASSET_SUBDIRS = ['', 'product-images', 'home-images'];
const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR ?? './uploads');
const preparedImages = new Map<string, string>();

// Creates a stable UUID filename from the asset name so the seed can run more
// than once without leaking duplicate uploads. Bump the version when bundled
// artwork changes so an older upload with the same name is never reused.
function seedFilename(name: string): string {
  const hash = createHash('sha256')
    .update(`zenphi-seed:v2:${name}`)
    .digest('hex')
    .slice(0, 32);

  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}.webp`;
}

function seedAssetSource(name: string): string | null {
  for (const subdir of ASSET_SUBDIRS) {
    const candidate = join(SEED_ASSET_DIR, subdir, name);
    if (existsSync(candidate)) return candidate;
  }

  return null;
}

async function seedImageUrl(urlOrName: string): Promise<string | null> {
  const name = basename(urlOrName);
  const cached = preparedImages.get(name);

  if (cached) return cached;

  const filename = seedFilename(name);
  const target = join(UPLOAD_DIR, filename);
  const url = `/uploads/${filename}`;

  try {
    await access(target);
    preparedImages.set(name, url);
    return url;
  } catch {
    // No pre-existing upload file: try the bundled/configured asset folder.
  }

  const source = seedAssetSource(name);
  if (!source) return null;

  await mkdir(UPLOAD_DIR, { recursive: true, mode: 0o750 });
  await chmod(UPLOAD_DIR, 0o750);

  // Seed images go through the same WebP conversion as admin uploads.
  await sharp(source, {
    limitInputPixels: 4096 * 4096,
    failOn: 'error',
  })
    .rotate()
    .resize({ width: 1920, withoutEnlargement: true })
    .webp({ quality: 85, alphaQuality: 85 })
    .toFile(target);
  await chmod(target, 0o640);

  preparedImages.set(name, url);
  return url;
}

// Build the four color views from files named `<prefix>-1..4.webp`.
function colorViews(prefix: string, colorName: string, label: string): SeedImage[] {
  return [1, 2, 3, 4].map((view) => ({
    colorName,
    url: `${prefix}-${view}.webp`,
    alt: `${label} na cor ${colorName}, vista ${view}`,
  }));
}

const products: SeedProduct[] = [
  {
    slug: 'camiseta-basica-preta',
    name: 'Camiseta Básica Preta',
    description:
      'Camiseta de malha leve, com caimento reto e gola redonda. Peça de uso diário, em cor única.',
    category: 'camisetas',
    priceCents: 14990,
    compareAtPriceCents: 19990,
    isFeatured: true,
    imageUrl: 'prod-camiseta-basica-preta-1.webp',
    imageAlt: 'Camiseta Básica Preta',
    variants: [
      { size: 'p', colorName: 'Preto', colorHex: '#111111', stock: 8 },
      { size: 'm', colorName: 'Preto', colorHex: '#111111', stock: 4 },
      { size: 'g', colorName: 'Preto', colorHex: '#111111', stock: 0 },
      { size: 'gg', colorName: 'Preto', colorHex: '#111111', stock: 3 },
    ],
  },
  {
    slug: 'camiseta-essencial',
    name: 'Camiseta Essencial',
    description:
      'Camiseta de malha leve, com gola redonda e caimento reto. Disponível em preto e rosa, com foto de cada cor.',
    category: 'camisetas',
    priceCents: 15990,
    compareAtPriceCents: 19990,
    isFeatured: false,
    colorImages: [
      ...colorViews('prod-camiseta-essencial-preto', 'Preto', 'Camiseta Essencial'),
      ...colorViews('prod-camiseta-essencial-rosa', 'Rosa', 'Camiseta Essencial'),
    ],
    variants: [
      { size: 'p', colorName: 'Preto', colorHex: '#111111', stock: 6 },
      { size: 'm', colorName: 'Preto', colorHex: '#111111', stock: 5 },
      { size: 'g', colorName: 'Preto', colorHex: '#111111', stock: 2 },
      { size: 'p', colorName: 'Rosa', colorHex: '#e6a3b8', stock: 6 },
      { size: 'm', colorName: 'Rosa', colorHex: '#e6a3b8', stock: 6 },
      { size: 'g', colorName: 'Rosa', colorHex: '#e6a3b8', stock: 3 },
    ],
  },
  {
    slug: 'camiseta-manto-branca',
    name: 'Camiseta Manto Branca',
    description:
      'Camiseta branca de malha, com modelagem solta e barra reta. Combina com calça larga e short.',
    category: 'camisetas',
    priceCents: 24990,
    compareAtPriceCents: null,
    isFeatured: false,
    imageUrl: 'prod-camiseta-manto-branca-1.webp',
    imageAlt: 'Camiseta Manto Branca',
    variants: [
      { size: 'p', colorName: 'Branco', colorHex: '#f2efe9', stock: 5 },
      { size: 'm', colorName: 'Branco', colorHex: '#f2efe9', stock: 6 },
      { size: 'g', colorName: 'Branco', colorHex: '#f2efe9', stock: 2 },
      { size: 'gg', colorName: 'Branco', colorHex: '#f2efe9', stock: 0 },
    ],
  },
  {
    slug: 'calca-cargo-preta',
    name: 'Calça Cargo Preta',
    description:
      'Calça cargo com bolsos laterais e cintura média. Peça robusta para o dia a dia.',
    category: 'calcas',
    priceCents: 27990,
    compareAtPriceCents: null,
    isFeatured: true,
    imageUrl: 'prod-calca-cargo-preta-1.webp',
    imageAlt: 'Calça Cargo Preta',
    variants: [
      { size: 'p', colorName: 'Preto', colorHex: '#111111', stock: 4 },
      { size: 'm', colorName: 'Preto', colorHex: '#111111', stock: 4 },
      { size: 'g', colorName: 'Preto', colorHex: '#111111', stock: 1 },
    ],
  },
  {
    slug: 'moletom-navy',
    name: 'Moletom Navy',
    description:
      'Moletom de capuz em tom azul marinho, com punho e barra canelados. Forro macio.',
    category: 'casacos',
    priceCents: 32990,
    compareAtPriceCents: 39990,
    isFeatured: false,
    imageUrl: 'prod-moletom-navy-1.webp',
    imageAlt: 'Moletom Navy',
    variants: [
      { size: 'm', colorName: 'Marinho', colorHex: '#1b2a44', stock: 3 },
      { size: 'g', colorName: 'Marinho', colorHex: '#1b2a44', stock: 5 },
      { size: 'gg', colorName: 'Marinho', colorHex: '#1b2a44', stock: 2 },
    ],
  },
  {
    slug: 'shorts-treino',
    name: 'Shorts Treino',
    description:
      'Shorts curto com cós elástico e cordão. Leve, para treino ou para o calor.',
    category: 'shorts',
    priceCents: 11990,
    compareAtPriceCents: null,
    isFeatured: false,
    imageUrl: 'prod-shorts-treino-1.webp',
    imageAlt: 'Shorts Treino',
    variants: [
      { size: 'p', colorName: 'Preto', colorHex: '#111111', stock: 7 },
      { size: 'm', colorName: 'Preto', colorHex: '#111111', stock: 7 },
      { size: 'g', colorName: 'Preto', colorHex: '#111111', stock: 4 },
    ],
  },
  {
    slug: 'meia-esportiva-zenphi',
    name: 'Meia Esportiva Zenphi',
    description:
      'Meia esportiva de cano médio, com punho macio. Vendida em par.',
    category: 'acessorios',
    priceCents: 4990,
    compareAtPriceCents: null,
    isFeatured: false,
    colorImages: [
      ...colorViews('prod-meia-esportiva-zenphi-preto', 'Preto', 'Meia Esportiva Zenphi'),
      ...colorViews('prod-meia-esportiva-zenphi-branco', 'Branco', 'Meia Esportiva Zenphi'),
    ],
    variants: [
      { size: 'u', colorName: 'Preto', colorHex: '#111111', stock: 20 },
      { size: 'u', colorName: 'Branco', colorHex: '#f2efe9', stock: 15 },
    ],
  },
  {
    slug: 'camiseta-oversized-off-white',
    name: 'Camiseta Oversized Off White',
    description:
      'Camiseta de modelagem ampla, com ombro caído e malha encorpada. Peça neutra para compor com qualquer cor.',
    category: 'camisetas',
    priceCents: 17990,
    compareAtPriceCents: 22990,
    isFeatured: true,
    imageUrl: 'prod-camiseta-oversized-off-white-1.webp',
    imageAlt: 'Camiseta Oversized Off White',
    variants: [
      { size: 'p', colorName: 'Off White', colorHex: '#e8e2d6', stock: 5 },
      { size: 'm', colorName: 'Off White', colorHex: '#e8e2d6', stock: 6 },
      { size: 'g', colorName: 'Off White', colorHex: '#e8e2d6', stock: 3 },
      { size: 'gg', colorName: 'Off White', colorHex: '#e8e2d6', stock: 0 },
    ],
  },
  {
    slug: 'camiseta-manga-longa-preta',
    name: 'Camiseta Manga Longa Preta',
    description:
      'Camiseta de manga longa, com gola redonda e punho justo. Tecido leve para dias frios.',
    category: 'camisetas',
    priceCents: 19990,
    compareAtPriceCents: null,
    isFeatured: false,
    imageUrl: 'prod-camiseta-manga-longa-preta-1.webp',
    imageAlt: 'Camiseta Manga Longa Preta',
    variants: [
      { size: 'p', colorName: 'Preto', colorHex: '#111111', stock: 4 },
      { size: 'm', colorName: 'Preto', colorHex: '#111111', stock: 5 },
      { size: 'g', colorName: 'Preto', colorHex: '#111111', stock: 2 },
    ],
  },
  {
    slug: 'jaqueta-corta-vento-preta',
    name: 'Jaqueta Corta-Vento Preta',
    description:
      'Jaqueta leve com capuz e zíper frontal. Protege do vento e ocupa pouco espaço na mochila.',
    category: 'casacos',
    priceCents: 34990,
    compareAtPriceCents: 42990,
    isFeatured: false,
    imageUrl: 'prod-jaqueta-corta-vento-preta-1.webp',
    imageAlt: 'Jaqueta Corta-Vento Preta',
    variants: [
      { size: 'm', colorName: 'Preto', colorHex: '#111111', stock: 3 },
      { size: 'g', colorName: 'Preto', colorHex: '#111111', stock: 4 },
      { size: 'gg', colorName: 'Preto', colorHex: '#111111', stock: 2 },
    ],
  },
  {
    slug: 'jaqueta-jeans-azul',
    name: 'Jaqueta Jeans Azul',
    description:
      'Jaqueta jeans com lavagem média e botões metálicos. Modelagem reta, com bolsos frontais.',
    category: 'casacos',
    priceCents: 39990,
    compareAtPriceCents: null,
    isFeatured: true,
    imageUrl: 'prod-jaqueta-jeans-azul-1.webp',
    imageAlt: 'Jaqueta Jeans Azul',
    variants: [
      { size: 'p', colorName: 'Azul', colorHex: '#3a5a80', stock: 2 },
      { size: 'm', colorName: 'Azul', colorHex: '#3a5a80', stock: 4 },
      { size: 'g', colorName: 'Azul', colorHex: '#3a5a80', stock: 3 },
    ],
  },
  {
    slug: 'calca-jeans-reta',
    name: 'Calça Jeans Reta',
    description:
      'Calça jeans de corte reto, com cintura média e cinco bolsos. Jeans firme, sem elastano.',
    category: 'calcas',
    priceCents: 29990,
    compareAtPriceCents: 37990,
    isFeatured: false,
    imageUrl: 'prod-calca-jeans-reta-1.webp',
    imageAlt: 'Calça Jeans Reta',
    variants: [
      { size: 'p', colorName: 'Azul', colorHex: '#3a5a80', stock: 3 },
      { size: 'm', colorName: 'Azul', colorHex: '#3a5a80', stock: 5 },
      { size: 'g', colorName: 'Azul', colorHex: '#3a5a80', stock: 2 },
    ],
  },
  {
    slug: 'calca-cargo-bege',
    name: 'Calça Cargo Bege',
    description:
      'Calça cargo em sarja, com bolsos laterais e barra ajustável. Tom bege de uso diário.',
    category: 'calcas',
    priceCents: 28990,
    compareAtPriceCents: null,
    isFeatured: false,
    imageUrl: 'prod-calca-cargo-bege-1.webp',
    imageAlt: 'Calça Cargo Bege',
    variants: [
      { size: 'p', colorName: 'Bege', colorHex: '#c8b79b', stock: 4 },
      { size: 'm', colorName: 'Bege', colorHex: '#c8b79b', stock: 3 },
      { size: 'g', colorName: 'Bege', colorHex: '#c8b79b', stock: 0 },
    ],
  },
  {
    slug: 'short-alfaiataria-preto',
    name: 'Short Alfaiataria Preto',
    description:
      'Short de alfaiataria com pregas e cós reto. Peça curta, para dias quentes.',
    category: 'shorts',
    priceCents: 15990,
    compareAtPriceCents: null,
    isFeatured: false,
    imageUrl: 'prod-short-alfaiataria-preto-1.webp',
    imageAlt: 'Short Alfaiataria Preto',
    variants: [
      { size: 'p', colorName: 'Preto', colorHex: '#111111', stock: 2 },
      { size: 'm', colorName: 'Preto', colorHex: '#111111', stock: 6 },
      { size: 'g', colorName: 'Preto', colorHex: '#111111', stock: 3 },
    ],
  },
  {
    slug: 'short-jeans-claro',
    name: 'Short Jeans Claro',
    description:
      'Short jeans com lavagem clara e barra dobrada. Cintura alta e caimento solto.',
    category: 'shorts',
    priceCents: 16990,
    compareAtPriceCents: 21990,
    isFeatured: false,
    imageUrl: 'prod-short-jeans-claro-1.webp',
    imageAlt: 'Short Jeans Claro',
    variants: [
      { size: 'p', colorName: 'Azul claro', colorHex: '#7c9ec0', stock: 5 },
      { size: 'm', colorName: 'Azul claro', colorHex: '#7c9ec0', stock: 4 },
      { size: 'g', colorName: 'Azul claro', colorHex: '#7c9ec0', stock: 2 },
    ],
  },
  {
    slug: 'bone-zenphi',
    name: 'Boné Zenphi',
    description:
      'Boné de aba curva, com fecho ajustável atrás. Bordado discreto na frente.',
    category: 'acessorios',
    priceCents: 7990,
    compareAtPriceCents: null,
    isFeatured: false,
    colorImages: [
      ...colorViews('prod-bone-zenphi-preto', 'Preto', 'Boné Zenphi'),
      ...colorViews('prod-bone-zenphi-bege', 'Bege', 'Boné Zenphi'),
    ],
    variants: [
      { size: 'u', colorName: 'Preto', colorHex: '#111111', stock: 12 },
      { size: 'u', colorName: 'Bege', colorHex: '#c8b79b', stock: 8 },
    ],
  },
  {
    slug: 'cinto-couro-preto',
    name: 'Cinto de Couro Preto',
    description:
      'Cinto de couro com fivela metálica. Cinco furos, para ajuste fácil.',
    category: 'acessorios',
    priceCents: 12990,
    compareAtPriceCents: null,
    isFeatured: false,
    colorImages: [
      {
        colorName: 'Preto',
        url: 'prod-cinto-couro-preto-1.webp',
        alt: 'Cinto de Couro Preto, vista 1',
      },
      {
        colorName: 'Preto',
        url: 'prod-cinto-couro-preto-2.webp',
        alt: 'Cinto de Couro Preto, vista 2',
      },
    ],
    variants: [
      { size: 'u', colorName: 'Preto', colorHex: '#111111', stock: 10 },
    ],
  },
];

function skuFor(slug: string, variant: SeedVariant): string {
  const size = variant.size.toUpperCase();
  const color = variant.colorName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toUpperCase();
  const base = `ZEN-${slug.toUpperCase()}-${size}-${color}`;

  if (base.length > 64) {
    const trimmed = `ZEN-${slug.toUpperCase()}`.slice(0, 45);

    return `${trimmed}-${size}-${color}`.slice(0, 64);
  }

  return base;
}

async function upsertProduct(
  queryRunner: QueryRunner,
  product: SeedProduct,
): Promise<string> {
  const rows: { id: string }[] = await queryRunner.query(
    `INSERT INTO "products"
       ("slug", "name", "description", "category", "price_cents", "compare_at_price_cents", "is_featured", "is_active", "status")
     VALUES ($1, $2, $3, $4, $5, $6, $7, true, 'active')
     ON CONFLICT ("slug") DO UPDATE SET
       "name" = EXCLUDED."name",
       "description" = EXCLUDED."description",
       "category" = EXCLUDED."category",
       "price_cents" = EXCLUDED."price_cents",
       "compare_at_price_cents" = EXCLUDED."compare_at_price_cents",
       "is_featured" = EXCLUDED."is_featured",
       "is_active" = true,
       "status" = 'active',
       "updated_at" = now()
     RETURNING "id"`,
    [
      product.slug,
      product.name,
      product.description,
      product.category,
      product.priceCents,
      product.compareAtPriceCents,
      product.isFeatured,
    ],
  );

  return rows[0].id;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

async function upsertVariant(
  queryRunner: QueryRunner,
  productId: string,
  slug: string,
  variant: SeedVariant,
): Promise<string> {
  const rows: { id: string }[] = await queryRunner.query(
    `INSERT INTO "product_variants"
       ("product_id", "size", "color_name", "color_hex", "sku", "stock_quantity")
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT ("sku") DO UPDATE SET
       "product_id" = EXCLUDED."product_id",
       "size" = EXCLUDED."size",
       "color_name" = EXCLUDED."color_name",
       "color_hex" = EXCLUDED."color_hex"
     RETURNING "id"`,
    [
      productId,
      variant.size,
      variant.colorName,
      variant.colorHex,
      skuFor(slug, variant),
      variant.stock,
    ],
  );

  return rows[0].id;
}

async function seedHomeContent(queryRunner: QueryRunner): Promise<void> {
  const [counts] = await queryRunner.query(
    `SELECT
       (SELECT count(*) FROM "home_hero_slides")::int AS hero,
       (SELECT count(*) FROM "home_banners")::int AS banners,
       (SELECT count(*) FROM "home_showcase_items")::int AS showcase,
       (SELECT count(*) FROM "home_favorite_products")::int AS favorites`,
  );

  // Populate each default Home section only while that section is empty. Admin
  // configured content is never overwritten.
  if (counts.hero === 0) {
    const hero = [
      [
        'hero-1.webp',
        'O essencial, bem feito.',
        'Composição com camiseta preta e calça cargo sobre fundo bege iluminado, com formas geométricas e um círculo vermelho.',
      ],
      [
        'hero-2.webp',
        'Movimento urbano.',
        'Composição com moletom azul-marinho sobre fundo escuro com luzes desfocadas ao entardecer.',
      ],
      [
        'hero-3.webp',
        'Contraste em vermelho.',
        'Composição com camiseta rosa e boné preto sobre fundo vermelho, com luz lateral dramática.',
      ],
    ];

    for (const [position, [file, title, alt]] of hero.entries()) {
      const imageUrl = await seedImageUrl(file);
      if (!imageUrl) continue;

      await queryRunner.query(
        `INSERT INTO "home_hero_slides" ("image_url", "title", "alt", "is_active", "position")
         VALUES ($1, $2, $3, true, $4)`,
        [imageUrl, title, alt, position],
      );
    }
  }

  if (counts.banners === 0) {
    const banners = [
      [
        'banner-1-desktop.webp',
        'banner-1-mobile.webp',
        "Banner 'Frete grátis acima de R$ 299 para todo o Brasil' com camiseta preta, calça cargo e botão Comprar agora.",
      ],
      [
        'banner-2-desktop.webp',
        'banner-2-mobile.webp',
        "Banner 'Até 25% off em peças selecionadas' com camiseta rosa, boné preto e botão Ver ofertas.",
      ],
    ];

    for (const [position, [desktop, mobile, alt]] of banners.entries()) {
      const desktopUrl = await seedImageUrl(desktop);
      if (!desktopUrl) continue;

      await queryRunner.query(
        `INSERT INTO "home_banners" ("desktop_url", "mobile_url", "alt", "is_active", "position")
         VALUES ($1, $2, $3, true, $4)`,
        [desktopUrl, await seedImageUrl(mobile), alt, position],
      );
    }
  }

  if (counts.showcase === 0) {
    const showcase = [
      ['camiseta-basica-preta', 'showcase-03.webp'],
      ['calca-cargo-preta', 'showcase-02.webp'],
      ['camiseta-essencial', 'showcase-01.webp'],
      ['moletom-navy', 'showcase-04.webp'],
      ['bone-zenphi', 'showcase-05.webp'],
    ];

    for (const [position, [slug, file]] of showcase.entries()) {
      const imageUrl = await seedImageUrl(file);
      if (!imageUrl) continue;

      const [product] = await queryRunner.query(
        `SELECT "id" FROM "products" WHERE "slug" = $1`,
        [slug],
      );
      if (!product) continue;

      await queryRunner.query(
        `INSERT INTO "home_showcase_items" ("product_id", "image_url", "link_url", "is_active", "position")
         VALUES ($1, $2, $3, true, $4)`,
        [product.id, imageUrl, `/produto/${slug}`, position],
      );
    }
  }

  if (counts.favorites === 0) {
    const favorites = [
      'camiseta-basica-preta',
      'calca-cargo-preta',
      'camiseta-oversized-off-white',
    ];

    for (const [position, slug] of favorites.entries()) {
      const [product] = await queryRunner.query(
        `SELECT "id" FROM "products" WHERE "slug" = $1`,
        [slug],
      );
      if (!product) continue;

      await queryRunner.query(
        `INSERT INTO "home_favorite_products" ("product_id", "is_active", "position")
         VALUES ($1, true, $2)`,
        [product.id, position],
      );
    }
  }
}

async function upsertImage(
  queryRunner: QueryRunner,
  productId: string,
  variantId: string,
  url: string,
  alt: string,
  position: number,
): Promise<void> {
  await queryRunner.query(
    `INSERT INTO "product_images" ("product_id", "variant_id", "url", "alt", "position")
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT ("product_id", "url") DO UPDATE SET
       "variant_id" = EXCLUDED."variant_id",
       "alt" = EXCLUDED."alt",
       "position" = EXCLUDED."position"`,
    [productId, variantId, url, alt, position],
  );
}

export async function runSeed(dataSourceRef: DataSource): Promise<void> {
  const hasMigrationsTable = await dataSourceRef.query(
    `SELECT to_regclass('public.migrations') AS table_name`,
  );

  if (!hasMigrationsTable[0]?.table_name) {
    throw new Error('Rode `npm run migration:run` antes do seed.');
  }

  const applied: { name: string }[] = await dataSourceRef.query(
    `SELECT "name" FROM "migrations" WHERE "name" LIKE 'Catalogo001%'`,
  );

  if (applied.length === 0) {
    throw new Error('Rode `npm run migration:run` antes do seed.');
  }

  const queryRunner = dataSourceRef.createQueryRunner();

  await queryRunner.connect();
  await queryRunner.startTransaction();

  let currentSlug = '';

  try {
    for (const product of products) {
      currentSlug = product.slug;

      const productId = await upsertProduct(queryRunner, product);

      const variantIdByColor = new Map<string, string>();

      for (const variant of product.variants) {
        const variantId = await upsertVariant(
          queryRunner,
          productId,
          product.slug,
          variant,
        );

        if (!variantIdByColor.has(variant.colorName)) {
          variantIdByColor.set(variant.colorName, variantId);
        }
      }

      // Each image belongs to a color. Multi-color or multi-view products
      // provide colorImages; other products provide one main image.
      const alt = normalizeText(product.imageAlt ?? product.name);
      const colorMatch = product.variants.find((variant) =>
        alt.includes(normalizeText(variant.colorName)),
      );
      const defaultColor = (colorMatch ?? product.variants[0]).colorName;
      const sourceImages: SeedImage[] =
        product.colorImages ??
        (() => {
          if (!product.imageUrl || !product.imageAlt) {
            throw new Error(`produto "${product.slug}" sem imagem principal`);
          }

          return [
            {
              colorName: defaultColor,
              url: product.imageUrl,
              alt: product.imageAlt,
            },
          ];
        })();

      const images: SeedImage[] = [];

      for (const item of sourceImages) {
        const url = await seedImageUrl(item.url);
        if (url) images.push({ ...item, url });
      }

      if (images.length > 0) {
        for (const [offset, item] of images.entries()) {
          const imageVariantId = variantIdByColor.get(item.colorName);

          if (!imageVariantId) {
            throw new Error(
              `imagem da cor "${item.colorName}" sem variante no produto "${product.slug}"`,
            );
          }

          await upsertImage(
            queryRunner,
            productId,
            imageVariantId,
            item.url,
            item.alt,
            offset,
          );
        }

        // Remove stale product images that are no longer included in the seed.
        await queryRunner.query(
          `DELETE FROM "product_images"
           WHERE "product_id" = $1 AND "url" <> ALL($2::text[])`,
          [productId, images.map((item) => item.url)],
        );
      }
    }

    await seedHomeContent(queryRunner);

    const [{ products: productCount }] = await queryRunner.query(
      `SELECT count(*)::int AS products FROM "products"`,
    );
    const [{ variants: variantCount }] = await queryRunner.query(
      `SELECT count(*)::int AS variants FROM "product_variants"`,
    );
    const [{ images: imageCount }] = await queryRunner.query(
      `SELECT count(*)::int AS images FROM "product_images"`,
    );

    await queryRunner.commitTransaction();

    console.log(
      `seed ok: ${productCount} produtos, ${variantCount} variantes, ${imageCount} imagens`,
    );
  } catch (error) {
    await queryRunner.rollbackTransaction();

    console.error(`seed falhou no produto "${currentSlug}"`);
    throw error;
  } finally {
    await queryRunner.release();
  }
}

async function main(): Promise<void> {
  await dataSource.initialize();

  try {
    await runSeed(dataSource);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
