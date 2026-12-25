import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { AdminGuard } from '../auth/admin.guard.js';
import {
  CurrentUser,
  JwtAuthGuard,
  OriginGuard,
  type AuthUser,
} from '../auth/guards.js';
import { logEvent } from '../common/logging.js';
import {
  UserRateLimit,
  UserRateLimitGuard,
} from '../common/user-rate-limit.guard.js';
import { CouponsService } from './coupons.service.js';
import { CreateCouponDto, UpdateCouponDto } from './dto/coupon.dto.js';
import { NewsletterService } from './newsletter.service.js';

@Controller('admin/coupons')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'admin-user-min',
  limitEnv: 'RL_ADMIN_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ADMIN_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AdminCouponsController {
  constructor(
    private readonly coupons: CouponsService,
    private readonly newsletter: NewsletterService,
  ) {}

  @Get()
  list() {
    return this.coupons.list();
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: CreateCouponDto) {
    logEvent('info', 'admin_action', {
      action: 'coupon.create',
      userId: user.id,
    });
    return this.coupons.create(body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateCouponDto,
  ) {
    logEvent('info', 'admin_action', {
      action: 'coupon.update',
      userId: user.id,
      couponId: id,
    });
    return this.coupons.update(id, body);
  }

  @Delete(':id')
  deactivate(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    logEvent('info', 'admin_action', {
      action: 'coupon.deactivate',
      userId: user.id,
      couponId: id,
    });
    return this.coupons.deactivate(id);
  }

  @Post(':id/send')
  @HttpCode(200)
  @UserRateLimit({
    scope: 'admin-coupon-send-min',
    limitEnv: 'RL_COUPON_SEND_ADMIN_LIMIT',
    limit: 10,
    windowEnv: 'RL_COUPON_SEND_ADMIN_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  async send(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    logEvent('info', 'admin_action', {
      action: 'coupon.send',
      userId: user.id,
      couponId: id,
    });
    return this.newsletter.sendCoupon(id);
  }
}
