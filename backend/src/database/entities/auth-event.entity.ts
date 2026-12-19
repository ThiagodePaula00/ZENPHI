import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Audit event without personal data: user id, event type, hashed IP, time. */
@Entity('auth_events')
@Index('auth_events_user_created_idx', ['userId', 'createdAt'])
@Index('auth_events_type_created_idx', ['type', 'createdAt'])
export class AuthEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // No foreign key: events stay after the user is deleted.
  @Column({ type: 'uuid', name: 'user_id', nullable: true })
  userId!: string | null;

  @Column({ type: 'varchar', length: 64 })
  type!: string;

  @Column({ type: 'char', length: 64, name: 'ip_hash', nullable: true })
  ipHash!: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
