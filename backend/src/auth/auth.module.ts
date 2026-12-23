import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AccountDeletion } from '../database/entities/account-deletion.entity.js';
import { AuthEvent } from '../database/entities/auth-event.entity.js';
import { AuthToken } from '../database/entities/auth-token.entity.js';
import { RefreshToken } from '../database/entities/refresh-token.entity.js';
import { User } from '../database/entities/user.entity.js';
import { EmailModule } from '../email/email.module.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { AdminGuard } from './admin.guard.js';
import { AuthChallengeService } from './challenge.service.js';
import { AuthEmailRateLimiter } from './auth-email-rate-limiter.service.js';
import { AuthEventsService } from './auth-events.service.js';
import { AuthTokenService } from './auth-token.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { EmailJobsService } from './email-jobs.service.js';
import { AuthEmailFlowsService } from './email-flows.service.js';
import { JwtAuthGuard, OptionalJwtAuthGuard, OriginGuard } from './guards.js';
import { OpenOrdersService } from './open-orders.service.js';
import { Argon2Service } from './password.js';
import { TokenService } from './token.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      RefreshToken,
      AuthToken,
      AccountDeletion,
      AuthEvent,
    ]),
    EmailModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    Argon2Service,
    JwtAuthGuard,
    OptionalJwtAuthGuard,
    OriginGuard,
    AdminGuard,
    AuthTokenService,
    AuthChallengeService,
    AuthEmailRateLimiter,
    AuthEventsService,
    OpenOrdersService,
    AuthEmailFlowsService,
    AccountDeletionService,
    EmailJobsService,
  ],
  exports: [
    TokenService,
    JwtAuthGuard,
    OptionalJwtAuthGuard,
    OriginGuard,
    AdminGuard,
    AuthEventsService,
    EmailJobsService,
    AccountDeletionService,
    OpenOrdersService,
  ],
})
export class AuthModule {}
