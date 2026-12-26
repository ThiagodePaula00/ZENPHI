import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

import { RETURN_STATUSES, RETURN_TRACKS, type ReturnStatus, type ReturnTrack } from '../enums.js';

@Entity('order_returns')
@Index('order_returns_order_id_idx', ['orderId', 'createdAt'])
@Index('order_returns_status_idx', ['status', 'createdAt'])
export class OrderReturn {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'order_id' })
  orderId!: string;

  @Column({ type: 'uuid', name: 'user_id', nullable: true })
  userId!: string | null;

  @Column({
    type: 'varchar',
    length: 16,
    enum: [...RETURN_TRACKS],
  })
  track!: ReturnTrack;

  @Column({ type: 'varchar', length: 40, name: 'reason_code' })
  reasonCode!: string;

  @Column({ type: 'varchar', length: 2000, nullable: true })
  description!: string | null;

  @Column({ type: 'jsonb', default: [] })
  photos!: string[];

  @Column({
    type: 'varchar',
    length: 24,
    enum: [...RETURN_STATUSES],
    default: 'pending_receipt',
  })
  status!: ReturnStatus;

  @Column({ type: 'integer', name: 'refund_amount_cents' })
  refundAmountCents!: number;

  @Column({ type: 'timestamptz', name: 'postage_deadline_at', nullable: true })
  postageDeadlineAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'approved_at', nullable: true })
  approvedAt!: Date | null;

  @Column({ type: 'uuid', name: 'approved_by', nullable: true })
  approvedBy!: string | null;

  @Column({ type: 'timestamptz', name: 'rejected_at', nullable: true })
  rejectedAt!: Date | null;

  @Column({ type: 'uuid', name: 'rejected_by', nullable: true })
  rejectedBy!: string | null;

  @Column({ type: 'varchar', length: 40, name: 'rejection_code', nullable: true })
  rejectionCode!: string | null;

  @Column({ type: 'varchar', length: 1000, name: 'rejection_reason', nullable: true })
  rejectionReason!: string | null;

  @Column({ type: 'timestamptz', name: 'expired_at', nullable: true })
  expiredAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'refunded_at', nullable: true })
  refundedAt!: Date | null;

  @Column({ type: 'varchar', length: 80, name: 'refund_idempotency_key', unique: true })
  refundIdempotencyKey!: string;

  @Column({ type: 'varchar', length: 200, name: 'refund_error', nullable: true })
  refundError!: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
