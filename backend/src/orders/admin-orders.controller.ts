import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { AdminGuard } from '../auth/admin.guard.js';
import {
  CurrentUser,
  JwtAuthGuard,
  OriginGuard,
  type AuthUser,
} from '../auth/guards.js';
import {
  UserRateLimit,
  UserRateLimitGuard,
} from '../common/user-rate-limit.guard.js';
import { AdminListOrdersDto, CreateOrderMessageDto } from './orders.dto.js';
import { OrdersService } from './orders.service.js';

@Controller('admin/orders')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'admin-user-min',
  limitEnv: 'RL_ADMIN_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ADMIN_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Query() query: AdminListOrdersDto) {
    return this.orders.listAdminOrders(query);
  }

  @Get('notifications')
  notifications() {
    return this.orders.getAdminNotifications();
  }

  @Delete('notifications')
  @HttpCode(200)
  clearNotifications() {
    return this.orders.clearAdminNotifications();
  }

  @Get(':id')
  detail(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.orders.getAdminOrder(id);
  }

  @Post(':id/advance')
  @HttpCode(200)
  @UserRateLimit({
    scope: 'admin-order-action-min',
    limitEnv: 'RL_ORDER_ADMIN_LIMIT',
    limit: 60,
    windowEnv: 'RL_ORDER_ADMIN_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  async advance(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.orders.advanceOrder(id, user.id);
    return this.orders.getAdminOrder(id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @UserRateLimit({
    scope: 'admin-order-action-min',
    limitEnv: 'RL_ORDER_ADMIN_LIMIT',
    limit: 60,
    windowEnv: 'RL_ORDER_ADMIN_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  async cancel(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.orders.cancelAnyOrder(id);
    return this.orders.getAdminOrder(id);
  }

  @Post(':id/messages')
  @HttpCode(201)
  @UserRateLimit({
    scope: 'admin-order-action-min',
    limitEnv: 'RL_ORDER_ADMIN_LIMIT',
    limit: 60,
    windowEnv: 'RL_ORDER_ADMIN_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  addMessage(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateOrderMessageDto,
  ) {
    return this.orders.addMessage({
      orderId: id,
      sender: 'admin',
      authorUserId: user.id,
      userId: null,
      body: dto.body,
    });
  }
}
