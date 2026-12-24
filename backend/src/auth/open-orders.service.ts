import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/**
 * Checks whether the user has open orders that block account deletion.
 */
@Injectable()
export class OpenOrdersService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async hasOpenOrders(userId: string): Promise<boolean> {
    const rows = (await this.dataSource.query(
      `SELECT 1 FROM orders
        WHERE user_id = $1
          AND status IN ('pending_payment', 'paid', 'processing', 'shipped')
        LIMIT 1`,
      [userId],
    )) as unknown[];

    return rows.length > 0;
  }
}
