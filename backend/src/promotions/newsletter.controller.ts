import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import {
  OptionalCurrentUser,
  OptionalJwtAuthGuard,
  OriginGuard,
  type AuthUser,
} from '../auth/guards.js';
import { clientIp, envInt, RateLimitService } from '../common/rate-limit.service.js';
import {
  StockAlertDto,
  SubscribeNewsletterDto,
  UnsubscribeNewsletterDto,
} from './dto/newsletter.dto.js';
import { NewsletterService } from './newsletter.service.js';

@Controller('newsletter')
export class NewsletterController {
  constructor(
    private readonly newsletter: NewsletterService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Post('subscribe')
  @HttpCode(200)
  @UseGuards(OriginGuard, OptionalJwtAuthGuard)
  async subscribe(
    @Body() dto: SubscribeNewsletterDto,
    @OptionalCurrentUser() user: AuthUser | null,
    @Req() request: Request,
  ) {
    const ip = clientIp(request);

    await this.rateLimit.enforce([
      {
        scope: 'newsletter-ip-min',
        identifier: ip,
        limit: envInt(process.env, 'RL_NEWSLETTER_IP_LIMIT', 10),
        windowSeconds: 60,
      },
      {
        scope: 'newsletter-ip-hour',
        identifier: ip,
        limit: envInt(process.env, 'RL_NEWSLETTER_IP_HOUR_LIMIT', 60),
        windowSeconds: 3600,
      },
    ]);

    return this.newsletter.subscribe(dto.email, user?.id ?? null);
  }

  @Post('unsubscribe')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  async unsubscribe(
    @Body() dto: UnsubscribeNewsletterDto,
    @Req() request: Request,
  ) {
    const ip = clientIp(request);

    await this.rateLimit.enforce([
      {
        scope: 'newsletter-unsubscribe-ip-min',
        identifier: ip,
        limit: envInt(
          process.env,
          'RL_NEWSLETTER_UNSUBSCRIBE_IP_LIMIT',
          20,
        ),
        windowSeconds: 60,
      },
    ]);

    return this.newsletter.unsubscribeByToken(dto.token);
  }

  @Post('stock-alerts')
  @HttpCode(200)
  @UseGuards(OriginGuard, OptionalJwtAuthGuard)
  async stockAlert(
    @Body() dto: StockAlertDto,
    @Req() request: Request,
  ) {
    const ip = clientIp(request);

    await this.rateLimit.enforce([
      {
        scope: 'stock-alert-ip-min',
        identifier: ip,
        limit: envInt(process.env, 'RL_STOCK_ALERT_IP_LIMIT', 10),
        windowSeconds: 60,
      },
      {
        scope: 'stock-alert-ip-hour',
        identifier: ip,
        limit: envInt(process.env, 'RL_STOCK_ALERT_IP_HOUR_LIMIT', 60),
        windowSeconds: 3600,
      },
    ]);

    return this.newsletter.requestStockAlert(dto.productId, dto.email);
  }
}
