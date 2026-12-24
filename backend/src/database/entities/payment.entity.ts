import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type PaymentMethod,
  type PaymentStatus,
} from '../enums.js';

@Entity('payments')
@Index('payments_order_idempotency_key', ['orderId', 'idempotencyKey'], {
  unique: true,
})
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'order_id' })
  orderId!: string;

  @Column({ type: 'varchar', length: 20 })
  provider!: string;

  @Column({
    type: 'enum',
    enum: [...PAYMENT_METHODS],
    enumName: 'payment_method',
  })
  method!: PaymentMethod;

  @Column({
    type: 'enum',
    enum: [...PAYMENT_STATUSES],
    enumName: 'payment_status',
    default: 'pending',
  })
  status!: PaymentStatus;

  @Column({ type: 'integer', name: 'amount_cents' })
  amountCents!: number;

  @Column({
    type: 'varchar',
    length: 120,
    name: 'provider_payment_id',
    nullable: true,
  })
  providerPaymentId!: string | null;

  @Column({ type: 'varchar', length: 20, name: 'action_type', nullable: true })
  actionType!: string | null;

  @Column({ type: 'varchar', length: 1000, name: 'action_code', nullable: true })
  actionCode!: string | null;

  @Column({ type: 'char', length: 4, name: 'card_last4', nullable: true })
  cardLast4!: string | null;

  @Column({ type: 'varchar', length: 64, name: 'failure_code', nullable: true })
  failureCode!: string | null;

  @Column({
    type: 'varchar',
    length: 200,
    name: 'failure_message',
    nullable: true,
  })
  failureMessage!: string | null;

  @Column({ type: 'varchar', length: 80, name: 'idempotency_key' })
  idempotencyKey!: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
