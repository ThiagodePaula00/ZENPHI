import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import {
  ORDER_MESSAGE_SENDERS,
  type OrderMessageSender,
} from '../enums.js';

@Entity('order_messages')
@Index('order_messages_order_id_idx', ['orderId', 'createdAt'])
export class OrderMessage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'order_id' })
  orderId!: string;

  @Column({
    type: 'enum',
    enum: [...ORDER_MESSAGE_SENDERS],
    enumName: 'order_message_sender',
  })
  sender!: OrderMessageSender;

  @Column({ type: 'uuid', name: 'author_user_id', nullable: true })
  authorUserId!: string | null;

  @Column({ type: 'varchar', length: 2000 })
  body!: string;

  @Column({ type: 'jsonb', default: [] })
  attachments!: string[];

  @Column({ type: 'varchar', length: 300, name: 'whatsapp_url', nullable: true })
  whatsappUrl!: string | null;

  @Column({ type: 'timestamptz', name: 'read_at', nullable: true })
  readAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
