import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('product_images')
@Index('product_images_product_id_position_idx', ['productId', 'position'])
export class ProductImage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'product_id' })
  productId!: string;

  @Column({ type: 'uuid', name: 'variant_id', nullable: true })
  variantId!: string | null;

  @Column({ type: 'varchar', length: 255 })
  url!: string;

  @Column({ type: 'varchar', length: 160, default: '' })
  alt!: string;

  @Column({ type: 'integer', default: 0 })
  position!: number;
}
