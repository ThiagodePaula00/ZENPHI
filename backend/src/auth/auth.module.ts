import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RefreshToken } from '../database/entities/refresh-token.entity.js';
import { User } from '../database/entities/user.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard, OriginGuard } from './guards.js';
import { Argon2Service } from './password.js';
import { AuthRateLimiter } from './rate-limit.service.js';
import { TokenService } from './token.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([User, RefreshToken])],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    Argon2Service,
    AuthRateLimiter,
    JwtAuthGuard,
    OriginGuard,
  ],
  exports: [TokenService, JwtAuthGuard, OriginGuard],
})
export class AuthModule {}
