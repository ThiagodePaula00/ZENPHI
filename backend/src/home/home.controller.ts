import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';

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
import { SaveHomeDto } from './home.dto.js';
import { HomeService } from './home.service.js';

@Controller('home')
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  getPublic() {
    return this.home.getPublic();
  }
}

@Controller('admin/home')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'admin-user-min',
  limitEnv: 'RL_ADMIN_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ADMIN_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AdminHomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  getAdmin() {
    return this.home.getAdmin();
  }

  @Put()
  save(@CurrentUser() user: AuthUser, @Body() body: SaveHomeDto) {
    logEvent('info', 'admin_action', {
      action: 'home.save',
      userId: user.id,
    });
    return this.home.save(body);
  }
}
