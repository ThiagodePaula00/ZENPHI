import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import {
  PAYMENT_REFUND_STATUSES,
  type PaymentRefundStatus,
} from '../enums.js';

@Entity('payment_refunds')
@Index('payment_refunds_idempotency_key', ['idempotencyKey'], { unique: true })
@Index('payment_refunds_payment_reason_key', ['paymentId', 'reason'], {
  unique: true,
})
export class PaymentRefund {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'order_id' })
  orderId!: string;

  @Column({ type: 'uuid', name: 'payment_id' })
  paymentId!: string;

  @Column({ type: 'varchar', length: 20 })
  provider!: string;

  @Column({ type: 'varchar', length: 120, name: 'provider_payment_id' })
  providerPaymentId!: string;

  @Column({
    type: 'varchar',
    length: 120,
    name: 'provider_refund_id',
    nullable: true,
  })
  providerRefundId!: string | null;

  @Column({ type: 'integer', name: 'amount_cents' })
  amountCents!: number;

  @Column({ type: 'varchar', length: 40 })
  reason!: string;

  @Column({ type: 'varchar', length: 100, name: 'idempotency_key' })
  idempotencyKey!: string;

  @Column({
    type: 'enum',
    enum: [...PAYMENT_REFUND_STATUSES],
    enumName: 'payment_refund_status',
    default: 'pending',
  })
  status!: PaymentRefundStatus;

  @Column({ type: 'integer', default: 0 })
  attempts!: number;

  @Column({ type: 'integer', name: 'max_attempts', default: 8 })
  maxAttempts!: number;

  @Column({ type: 'timestamptz', name: 'next_attempt_at' })
  nextAttemptAt!: Date;

  @Column({ type: 'timestamptz', name: 'locked_at', nullable: true })
  lockedAt!: Date | null;

  @Column({ type: 'varchar', length: 120, name: 'locked_by', nullable: true })
  lockedBy!: string | null;

  @Column({ type: 'timestamptz', name: 'job_enqueued_at', nullable: true })
  jobEnqueuedAt!: Date | null;

  @Column({
    type: 'varchar',
    length: 64,
    name: 'last_error_code',
    nullable: true,
  })
  lastErrorCode!: string | null;

  @Column({
    type: 'varchar',
    length: 240,
    name: 'last_error_message',
    nullable: true,
  })
  lastErrorMessage!: string | null;

  @Column({ type: 'timestamptz', name: 'succeeded_at', nullable: true })
  succeededAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'failed_at', nullable: true })
  failedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
