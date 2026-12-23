import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsUUID } from 'class-validator';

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
import { FavoritesService } from './favorites.service.js';

export class AddFavoriteDto {
  @IsUUID('4', { message: 'Variação inválida.' })
  variantId!: string;
}

@Controller('favorites')
@UseGuards(JwtAuthGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'favorites-user-min',
  limitEnv: 'RL_FAVORITES_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_FAVORITES_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class FavoritesController {
  constructor(private readonly favoritesService: FavoritesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.favoritesService.list(user.id);
  }

  @Post()
  add(@CurrentUser() user: AuthUser, @Body() dto: AddFavoriteDto) {
    return this.favoritesService.add(user.id, dto.variantId);
  }

  @Delete(':variantId')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('variantId', new ParseUUIDPipe()) variantId: string,
  ): Promise<void> {
    await this.favoritesService.remove(user.id, variantId);
  }
}
