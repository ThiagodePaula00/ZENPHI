import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { AUTH_TOKEN_TYPES, type AuthTokenType } from '../enums.js';

@Entity('auth_tokens')
@Index('auth_tokens_user_type_idx', ['userId', 'type'])
export class AuthToken {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({
    type: 'enum',
    enum: [...AUTH_TOKEN_TYPES],
    enumName: 'auth_token_type',
  })
  type!: AuthTokenType;

  /** SHA-256 of the raw token. The raw value never reaches the database. */
  @Column({ type: 'char', length: 64, name: 'token_hash', unique: true })
  tokenHash!: string;

  @Column({ type: 'varchar', length: 254, name: 'target_email', nullable: true })
  targetEmail!: string | null;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', name: 'used_at', nullable: true })
  usedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
