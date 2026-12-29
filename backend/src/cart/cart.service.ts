import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';

type CartRow = {
  id: string;
  variantId: string;
  quantity: number;
  productSlug: string;
  productName: string;
  priceCents: number;
  size: string;
  colorName: string;
  colorHex: string | null;
  imageUrl: string | null;
};

export type CartItemView = {
  id: string;
  variantId: string;
  quantity: number;
  productSlug: string;
  productName: string;
  size: string;
  colorName: string;
  colorHex: string | null;
  imageUrl: string | null;
  unitPriceCents: number;
  lineTotalCents: number;
};

export type CartView = {
  items: CartItemView[];
  itemCount: number;
  totalCents: number;
};

const MAX_QUANTITY = 10;

@Injectable()
export class CartService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getCart(userId: string): Promise<CartView> {
    return this.loadCart(this.dataSource.manager, userId);
  }

  /** One product for the buy-now flow. It does not touch the cart. */
  async getBuyNowItem(variantId: string): Promise<CartView> {
    const rows = (await this.dataSource.query(
      `SELECT v.id AS "variantId",
              1 AS quantity,
              p.slug AS "productSlug",
              p.name AS "productName",
              p.price_cents AS "priceCents",
              v.size,
              v.color_name AS "colorName",
              v.color_hex AS "colorHex",
              (SELECT pi.url FROM product_images pi
                LEFT JOIN product_variants pv ON pv.id = pi.variant_id
                WHERE pi.product_id = p.id
                ORDER BY (pi.variant_id = v.id) DESC,
                         (pv.color_name = v.color_name) DESC,
                         pi.position ASC
                LIMIT 1) AS "imageUrl"
         FROM product_variants v
         JOIN products p ON p.id = v.product_id
        WHERE v.id = $1 AND p.status = 'active' AND p.is_active = true`,
      [variantId],
    )) as Omit<CartRow, 'id'>[];
    const row = rows[0];

    if (!row) throw new NotFoundException('Produto não encontrado.');

    const item: CartItemView = {
      id: row.variantId,
      variantId: row.variantId,
      quantity: 1,
      productSlug: row.productSlug,
      productName: row.productName,
      size: row.size,
      colorName: row.colorName,
      colorHex: row.colorHex,
      imageUrl: row.imageUrl,
      unitPriceCents: row.priceCents,
      lineTotalCents: row.priceCents,
    };

    return { items: [item], itemCount: 1, totalCents: row.priceCents };
  }

  async addItem(
    userId: string,
    variantId: string,
    quantity: number,
  ): Promise<CartView> {
    return this.dataSource.transaction(async (manager) => {
      const variant = await manager.query(
        `SELECT v.id
           FROM product_variants v
           JOIN products p ON p.id = v.product_id
          WHERE v.id = $1 AND p.is_active = true`,
        [variantId],
      );

      if (variant.length === 0) {
        throw new NotFoundException('Variação não encontrada.');
      }

      const cartId = await this.getOrCreateCartId(manager, userId);
      const existing = await manager.query(
        `SELECT id, quantity FROM cart_items
          WHERE cart_id = $1 AND variant_id = $2
          FOR UPDATE`,
        [cartId, variantId],
      );

      if (existing.length > 0) {
        const current = existing[0] as { id: string; quantity: number };
        const next = current.quantity + quantity;

        if (next > MAX_QUANTITY) {
          throw new BadRequestException(
            `Limite de ${MAX_QUANTITY} unidades por item.`,
          );
        }

        await manager.query(
          `UPDATE cart_items SET quantity = $2, updated_at = now() WHERE id = $1`,
          [current.id, next],
        );
      } else {
        await manager.query(
          `INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES ($1, $2, $3)`,
          [cartId, variantId, quantity],
        );
      }

      return this.loadCart(manager, userId);
    });
  }

  async updateItem(
    userId: string,
    itemId: string,
    quantity: number,
  ): Promise<CartView> {
    const owned = await this.findOwnedItem(userId, itemId);

    await this.dataSource.query(
      `UPDATE cart_items SET quantity = $2, updated_at = now() WHERE id = $1`,
      [owned.id, quantity],
    );

    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<void> {
    const owned = await this.findOwnedItem(userId, itemId);

    await this.dataSource.query(`DELETE FROM cart_items WHERE id = $1`, [
      owned.id,
    ]);
  }

  private async findOwnedItem(
    userId: string,
    itemId: string,
  ): Promise<{ id: string }> {
    const rows = (await this.dataSource.query(
      `SELECT ci.id
         FROM cart_items ci
         JOIN carts c ON c.id = ci.cart_id
        WHERE ci.id = $1 AND c.user_id = $2`,
      [itemId, userId],
    )) as { id: string }[];

    if (rows.length === 0) throw new NotFoundException('Item não encontrado.');

    return rows[0];
  }

  private async getOrCreateCartId(
    manager: EntityManager,
    userId: string,
  ): Promise<string> {
    await manager.query(
      `INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
      [userId],
    );

    const rows = await manager.query(
      `SELECT id FROM carts WHERE user_id = $1`,
      [userId],
    );

    return rows[0].id as string;
  }

  private async loadCart(
    manager: EntityManager,
    userId: string,
  ): Promise<CartView> {
    const rows = (await manager.query(
      `SELECT ci.id,
              ci.variant_id AS "variantId",
              ci.quantity,
              p.slug AS "productSlug",
              p.name AS "productName",
              p.price_cents AS "priceCents",
              v.size,
              v.color_name AS "colorName",
              v.color_hex AS "colorHex",
              (SELECT pi.url FROM product_images pi
                WHERE pi.product_id = p.id
                ORDER BY (pi.variant_id = ci.variant_id) DESC, pi.position ASC
                LIMIT 1) AS "imageUrl"
         FROM cart_items ci
         JOIN carts c ON c.id = ci.cart_id
         JOIN product_variants v ON v.id = ci.variant_id
         JOIN products p ON p.id = v.product_id
        WHERE c.user_id = $1
        ORDER BY ci.created_at ASC`,
      [userId],
    )) as CartRow[];

    const items: CartItemView[] = rows.map((row) => ({
      id: row.id,
      variantId: row.variantId,
      quantity: row.quantity,
      productSlug: row.productSlug,
      productName: row.productName,
      size: row.size,
      colorName: row.colorName,
      colorHex: row.colorHex,
      imageUrl: row.imageUrl,
      unitPriceCents: row.priceCents,
      lineTotalCents: row.priceCents * row.quantity,
    }));

    return {
      items,
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      totalCents: items.reduce((sum, item) => sum + item.lineTotalCents, 0),
    };
  }
}
