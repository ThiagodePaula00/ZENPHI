import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('order_items')
@Index('order_items_order_id_idx', ['orderId'])
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'order_id' })
  orderId!: string;

  @Column({ type: 'uuid', name: 'product_id', nullable: true })
  productId!: string | null;

  @Column({ type: 'uuid', name: 'variant_id', nullable: true })
  variantId!: string | null;

  @Column({ type: 'varchar', length: 140, name: 'product_name' })
  productName!: string;

  @Column({ type: 'varchar', length: 140, name: 'product_slug' })
  productSlug!: string;

  @Column({ type: 'varchar', length: 4 })
  size!: string;

  @Column({ type: 'varchar', length: 40, name: 'color_name' })
  colorName!: string;

  @Column({ type: 'varchar', length: 255, name: 'image_url', nullable: true })
  imageUrl!: string | null;

  @Column({ type: 'integer', name: 'unit_price_cents' })
  unitPriceCents!: number;

  @Column({ type: 'integer' })
  quantity!: number;

  @Column({ type: 'integer', name: 'line_total_cents' })
  lineTotalCents!: number;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
