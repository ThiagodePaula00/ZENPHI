import { Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';

import { PaymentsService } from './payments.service.js';

type RawRequest = Request & { rawBody?: Buffer };

/**
 * Public payment webhooks. There is no JWT or Origin here: the request is
 * authenticated by the provider signature and processed idempotently.
 */
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('webhook/mercadopago')
  @HttpCode(200)
  webhook(@Req() request: RawRequest): Promise<{ received: true }> {
    return this.payments.handleMercadoPagoWebhook({
      headers: request.headers,
      rawBody: request.rawBody ?? Buffer.alloc(0),
      query: request.query as Record<string, unknown>,
    });
  }
}
