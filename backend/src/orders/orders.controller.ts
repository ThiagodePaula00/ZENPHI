import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  CurrentUser,
  JwtAuthGuard,
  OriginGuard,
  type AuthUser,
} from '../auth/guards.js';
import { VerifiedEmailGuard } from '../auth/verified-email.guard.js';
import {
  UserRateLimit,
  UserRateLimitGuard,
} from '../common/user-rate-limit.guard.js';
import {
  CouponPreviewDto,
  CreateOrderMessageDto,
  CheckoutDto,
  PayOrderDto,
} from './orders.dto.js';
import { OrdersService } from './orders.service.js';
import { PaymentsService } from './payments.service.js';

@Controller('orders')
@UseGuards(JwtAuthGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'orders-user-min',
  limitEnv: 'RL_ORDERS_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ORDERS_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  @Get('config')
  config(): { provider: string } {
    return { provider: this.payments.providerName };
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.orders.listOrders(user.id);
  }

  @Get(':id')
  detail(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.orders.getOrderDetail(user.id, id);
  }

  @Post('checkout')
  @HttpCode(201)
  @UseGuards(VerifiedEmailGuard)
  @UserRateLimit({
    scope: 'checkout-user-min',
    limitEnv: 'RL_CHECKOUT_USER_LIMIT',
    limit: 10,
    windowEnv: 'RL_CHECKOUT_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  checkout(
    @CurrentUser() user: AuthUser,
    @Body() dto: CheckoutDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    return this.orders.checkout(user, dto, idempotencyKey);
  }

  @Post('coupon-preview')
  @HttpCode(200)
  previewCoupon(
    @CurrentUser() user: AuthUser,
    @Body() dto: CouponPreviewDto,
  ) {
    return this.orders.previewCoupon(user.id, dto.code, dto.buyNowVariantId ?? null);
  }

  @Post(':id/pay')
  @HttpCode(200)
  @UserRateLimit({
    scope: 'pay-user-min',
    limitEnv: 'RL_PAY_USER_LIMIT',
    limit: 15,
    windowEnv: 'RL_PAY_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  pay(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PayOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    return this.orders.payOrder(user, id, dto, idempotencyKey);
  }

  @Post(':id/payments/:paymentId/simulate-confirm')
  @HttpCode(200)
  @UserRateLimit({
    scope: 'pay-user-min',
    limitEnv: 'RL_PAY_USER_LIMIT',
    limit: 15,
    windowEnv: 'RL_PAY_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  async simulateConfirm(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
  ) {
    await this.payments.confirmSimulated(user.id, id, paymentId);
    return this.orders.getOrderDetail(user.id, id);
  }

  @Post(':id/confirm-delivery')
  @HttpCode(200)
  async confirmDelivery(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.orders.confirmDelivery(user.id, id);
    return this.orders.getOrderDetail(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @UserRateLimit({
    scope: 'order-cancel-user-min',
    limitEnv: 'RL_ORDER_CANCEL_USER_LIMIT',
    limit: 10,
    windowEnv: 'RL_ORDER_CANCEL_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.orders.cancelOwnOrder(user.id, id);
    return this.orders.getOrderDetail(user.id, id);
  }

  @Post(':id/messages')
  @HttpCode(201)
  @UserRateLimit({
    scope: 'order-message-user-min',
    limitEnv: 'RL_ORDER_MESSAGE_USER_LIMIT',
    limit: 30,
    windowEnv: 'RL_ORDER_MESSAGE_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  addMessage(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateOrderMessageDto,
  ) {
    return this.orders.addMessage({
      orderId: id,
      sender: 'user',
      authorUserId: user.id,
      userId: user.id,
      body: dto.body,
    });
  }
}
