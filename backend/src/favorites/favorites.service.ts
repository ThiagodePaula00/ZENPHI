import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

type FavoriteRow = {
  id: string;
  variantId: string;
  productSlug: string;
  productName: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  size: string;
  colorName: string;
  colorHex: string | null;
  imageUrl: string | null;
  favoritedAt: Date;
};

export type FavoriteView = {
  id: string;
  variantId: string;
  productSlug: string;
  productName: string;
  size: string;
  colorName: string;
  colorHex: string | null;
  imageUrl: string | null;
  unitPriceCents: number;
  compareAtPriceCents: number | null;
  favoritedAt: string;
};

@Injectable()
export class FavoritesService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(userId: string): Promise<FavoriteView[]> {
    const rows = (await this.dataSource.query(
      `SELECT f.id,
              f.variant_id AS "variantId",
              p.slug AS "productSlug",
              p.name AS "productName",
              p.price_cents AS "priceCents",
              p.compare_at_price_cents AS "compareAtPriceCents",
              v.size,
              v.color_name AS "colorName",
              v.color_hex AS "colorHex",
              f.created_at AS "favoritedAt",
              (SELECT pi.url FROM product_images pi
                WHERE pi.product_id = p.id
                ORDER BY (pi.variant_id = f.variant_id) DESC, pi.position ASC
                LIMIT 1) AS "imageUrl"
         FROM favorites f
         JOIN product_variants v ON v.id = f.variant_id
         JOIN products p ON p.id = v.product_id
        WHERE f.user_id = $1
        ORDER BY f.created_at DESC`,
      [userId],
    )) as FavoriteRow[];

    return rows.map((row) => ({
      id: row.id,
      variantId: row.variantId,
      productSlug: row.productSlug,
      productName: row.productName,
      size: row.size,
      colorName: row.colorName,
      colorHex: row.colorHex,
      imageUrl: row.imageUrl,
      unitPriceCents: row.priceCents,
      compareAtPriceCents: row.compareAtPriceCents,
      favoritedAt: new Date(row.favoritedAt).toISOString(),
    }));
  }

  async add(userId: string, variantId: string): Promise<FavoriteView[]> {
    const variant = await this.dataSource.query(
      `SELECT v.id
         FROM product_variants v
         JOIN products p ON p.id = v.product_id
        WHERE v.id = $1 AND p.is_active = true`,
      [variantId],
    );

    if (variant.length === 0) {
      throw new NotFoundException('Variação não encontrada.');
    }

    await this.dataSource.query(
      `INSERT INTO favorites (user_id, variant_id) VALUES ($1, $2)
       ON CONFLICT (user_id, variant_id) DO NOTHING`,
      [userId, variantId],
    );

    return this.list(userId);
  }

  async remove(userId: string, variantId: string): Promise<void> {
    const rows = (await this.dataSource.query(
      `SELECT id FROM favorites WHERE user_id = $1 AND variant_id = $2`,
      [userId, variantId],
    )) as { id: string }[];

    if (rows.length === 0) {
      throw new NotFoundException('Favorito não encontrado.');
    }

    await this.dataSource.query(`DELETE FROM favorites WHERE id = $1`, [
      rows[0].id,
    ]);
  }
}
