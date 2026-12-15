import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { PRODUCT_SIZES, type ProductSize } from '../enums.js';

@Entity('product_variants')
@Index('product_variants_product_id_idx', ['productId'])
export class ProductVariant {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'product_id' })
  productId!: string;

  @Column({
    type: 'enum',
    enum: [...PRODUCT_SIZES],
    enumName: 'product_size',
  })
  size!: ProductSize;

  @Column({ type: 'varchar', length: 40, name: 'color_name' })
  colorName!: string;

  @Column({ type: 'char', length: 7, name: 'color_hex', nullable: true })
  colorHex!: string | null;

  @Column({ type: 'varchar', length: 64, unique: true })
  sku!: string;

  @Column({ type: 'integer', name: 'stock_quantity', default: 0 })
  stockQuantity!: number;
}
