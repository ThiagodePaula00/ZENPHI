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
import { logEvent } from '../common/logging.js';
import {
  UserRateLimit,
  UserRateLimitGuard,
} from '../common/user-rate-limit.guard.js';
import { AdminProductsService } from './admin-products.service.js';
import {
  AdminListProductsDto,
  CreateProductDto,
  RestockProductDto,
  UpdateProductDto,
} from './dto/admin-products.dto.js';

@Controller('admin/products')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'admin-user-min',
  limitEnv: 'RL_ADMIN_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ADMIN_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AdminProductsController {
  constructor(private readonly products: AdminProductsService) {}

  @Get()
  list(@Query() query: AdminListProductsDto) {
    return this.products.list(query);
  }

  @Get(':id')
  detail(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.products.detail(id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: CreateProductDto) {
    logEvent('info', 'admin_action', {
      action: 'product.create',
      userId: user.id,
    });
    return this.products.create(body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateProductDto,
  ) {
    logEvent('info', 'admin_action', {
      action: 'product.update',
      userId: user.id,
      productId: id,
    });
    return this.products.update(id, body);
  }

  @Delete(':id')
  archive(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    logEvent('info', 'admin_action', {
      action: 'product.archive',
      userId: user.id,
      productId: id,
    });
    return this.products.archive(id);
  }

  @Post(':id/restock')
  @HttpCode(200)
  restock(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: RestockProductDto,
  ) {
    logEvent('info', 'admin_action', {
      action: 'product.restock',
      userId: user.id,
      productId: id,
    });
    return this.products.restock(id, body);
  }

  @Delete(':id/permanent')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    logEvent('info', 'admin_action', {
      action: 'product.delete',
      userId: user.id,
      productId: id,
    });
    return this.products.remove(id);
  }
}
