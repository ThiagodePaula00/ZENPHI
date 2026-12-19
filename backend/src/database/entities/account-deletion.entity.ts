import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import {
  ACCOUNT_DELETION_STATUSES,
  type AccountDeletionStatus,
} from '../enums.js';

/**
 * Minimal audit record for account deletions. It has no personal data: only
 * the internal user id, dates and status.
 */
@Entity('account_deletions')
@Index('account_deletions_user_id_idx', ['userId'])
export class AccountDeletion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // No foreign key: the row stays after the user is deleted.
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({
    type: 'enum',
    enum: [...ACCOUNT_DELETION_STATUSES],
    enumName: 'account_deletion_status',
    default: 'pending',
  })
  status!: AccountDeletionStatus;

  @Column({ type: 'timestamptz', name: 'requested_at', default: () => 'now()' })
  requestedAt!: Date;

  @Column({ type: 'timestamptz', name: 'confirmed_at', nullable: true })
  confirmedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'scheduled_for', nullable: true })
  scheduledFor!: Date | null;

  @Column({ type: 'timestamptz', name: 'canceled_at', nullable: true })
  canceledAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'executed_at', nullable: true })
  executedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
