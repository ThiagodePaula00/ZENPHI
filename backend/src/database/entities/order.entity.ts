import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  type OrderStatus,
  type PaymentMethod,
} from '../enums.js';

@Entity('orders')
@Index('orders_user_created_idx', ['userId', 'createdAt'])
@Index('orders_status_created_idx', ['status', 'createdAt'])
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  code!: string;

  @Column({ type: 'uuid', name: 'user_id', nullable: true })
  userId!: string | null;

  @Column({
    type: 'enum',
    enum: [...ORDER_STATUSES],
    enumName: 'order_status',
    default: 'pending_payment',
  })
  status!: OrderStatus;

  @Column({
    type: 'enum',
    enum: [...PAYMENT_METHODS],
    enumName: 'payment_method',
    name: 'payment_method',
  })
  paymentMethod!: PaymentMethod;

  @Column({ type: 'varchar', length: 20, name: 'payment_provider' })
  paymentProvider!: string;

  @Column({ type: 'integer', name: 'subtotal_cents' })
  subtotalCents!: number;

  @Column({ type: 'integer', name: 'total_cents' })
  totalCents!: number;

  @Column({ type: 'varchar', length: 40, name: 'coupon_code', nullable: true })
  couponCode!: string | null;

  @Column({ type: 'integer', name: 'discount_cents', default: 0 })
  discountCents!: number;

  @Column({ type: 'char', length: 3, default: 'BRL' })
  currency!: string;

  @Column({ type: 'varchar', length: 80, name: 'idempotency_key' })
  idempotencyKey!: string;

  @Column({ type: 'timestamptz', name: 'paid_at', nullable: true })
  paidAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'canceled_at', nullable: true })
  canceledAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'delivered_at', nullable: true })
  deliveredAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
