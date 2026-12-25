import { Controller, Get, Query, UseGuards } from '@nestjs/common';

import { AdminGuard } from '../auth/admin.guard.js';
import { JwtAuthGuard, OriginGuard } from '../auth/guards.js';
import {
  UserRateLimit,
  UserRateLimitGuard,
} from '../common/user-rate-limit.guard.js';
import { AdminListSubscribersDto } from './dto/newsletter.dto.js';
import { NewsletterService } from './newsletter.service.js';

@Controller('admin/newsletter')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'admin-user-min',
  limitEnv: 'RL_ADMIN_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ADMIN_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AdminNewsletterController {
  constructor(private readonly newsletter: NewsletterService) {}

  @Get('subscribers')
  subscribers(@Query() query: AdminListSubscribersDto) {
    return this.newsletter.listSubscribers(query);
  }
}
