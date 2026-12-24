import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { ORDER_STATUSES, type OrderStatus } from '../enums.js';

@Entity('order_status_events')
@Index('order_status_events_order_id_idx', ['orderId', 'createdAt'])
export class OrderStatusEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'order_id' })
  orderId!: string;

  @Column({
    type: 'enum',
    enum: [...ORDER_STATUSES],
    enumName: 'order_status',
  })
  status!: OrderStatus;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
