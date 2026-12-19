import { Injectable } from '@nestjs/common';

/**
 * Checks whether the user has open orders that block account deletion.
 */
@Injectable()
export class OpenOrdersService {
  async hasOpenOrders(_userId: string): Promise<boolean> {
    // TODO: query open orders (pending payment, awaiting Pix, receivable, etc.) when orders module exists
    return false;
  }
}
