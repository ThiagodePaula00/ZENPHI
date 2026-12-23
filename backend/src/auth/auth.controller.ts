import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import {
  clientIp,
  envInt,
  RateLimitService,
} from '../common/rate-limit.service.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { AuthChallengeService } from './challenge.service.js';
import { AuthEmailFlowsService } from './email-flows.service.js';
import { AuthService, type PublicUser } from './auth.service.js';
import {
  CancelDeletionDto,
  ChallengeDto,
  ChangeEmailDto,
  ChangePasswordDto,
  DeleteAccountDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
  TokenDto,
} from './dto/auth.dto.js';
import {
  CurrentUser,
  JwtAuthGuard,
  OriginGuard,
  type AuthUser,
} from './guards.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly emailFlows: AuthEmailFlowsService,
    private readonly accountDeletion: AccountDeletionService,
    private readonly challenges: AuthChallengeService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Post('challenge')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  async createChallenge(@Body() dto: ChallengeDto, @Req() request: Request) {
    const ip = clientIp(request);

    await this.rateLimit.enforce([
      {
        scope: 'challenge-ip-15m',
        identifier: ip,
        limit: envInt(process.env, 'RL_CHALLENGE_IP_LIMIT', 30),
        windowSeconds: envInt(
          process.env,
          'RL_CHALLENGE_IP_WINDOW_SECONDS',
          900,
        ),
      },
      {
        scope: 'challenge-ip-min',
        identifier: ip,
        limit: envInt(process.env, 'RL_CHALLENGE_IP_MINUTE_LIMIT', 10),
        windowSeconds: 60,
      },
    ]);

    return this.challenges.createChallenge(dto.action, ip);
  }

  @Post('register')
  @HttpCode(201)
  @UseGuards(OriginGuard)
  register(@Body() dto: RegisterDto, @Req() request: Request) {
    return this.authService.register(dto, request);
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  async login(@Body() dto: LoginDto, @Req() request: Request) {
    const payload = await this.authService.login(dto, request);

    if (payload.user.deletionScheduledFor) {
      // Logging in during the grace period cancels the scheduled deletion.
      await this.accountDeletion.cancelOnLogin(
        payload.user.id,
        clientIp(request),
      );

      return {
        ...payload,
        user: { ...payload.user, deletionScheduledFor: null },
      };
    }

    return payload;
  }

  @Post('refresh')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  refresh(@Body() dto: RefreshTokenDto, @Req() request: Request) {
    return this.authService.refresh(dto.refreshToken, clientIp(request));
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(OriginGuard)
  async logout(
    @Body() dto: RefreshTokenDto,
    @Req() request: Request,
  ): Promise<void> {
    await this.authService.logout(dto.refreshToken, clientIp(request));
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: PublicUser): PublicUser {
    return user;
  }

  @Patch('password')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, OriginGuard)
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.id, dto);
  }

  @Patch('email')
  @HttpCode(202)
  @UseGuards(JwtAuthGuard, OriginGuard)
  changeEmail(@CurrentUser() user: AuthUser, @Body() dto: ChangeEmailDto) {
    return this.emailFlows.requestEmailChange(user.id, dto);
  }

  @Post('email/cancel')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, OriginGuard)
  cancelEmailChange(@CurrentUser() user: AuthUser) {
    return this.emailFlows.cancelEmailChange(user.id);
  }

  @Post('verify-email')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  verifyEmail(@Body() dto: TokenDto, @Req() request: Request) {
    return this.emailFlows.verifyEmail(dto.token, clientIp(request));
  }

  @Post('resend-verification')
  @HttpCode(202)
  @UseGuards(JwtAuthGuard, OriginGuard)
  resendVerification(@CurrentUser() user: AuthUser, @Req() request: Request) {
    return this.emailFlows.resendVerification(user.id, clientIp(request));
  }

  @Post('forgot-password')
  @HttpCode(202)
  @UseGuards(OriginGuard)
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() request: Request) {
    return this.emailFlows.forgotPassword(dto, clientIp(request));
  }

  @Post('reset-password')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  resetPassword(@Body() dto: ResetPasswordDto, @Req() request: Request) {
    return this.emailFlows.resetPassword(dto, clientIp(request));
  }

  @Post('confirm-email-change')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  confirmEmailChange(@Body() dto: TokenDto, @Req() request: Request) {
    return this.emailFlows.confirmEmailChange(dto.token, clientIp(request));
  }

  @Post('account/delete')
  @HttpCode(202)
  @UseGuards(JwtAuthGuard, OriginGuard)
  requestDeleteAccount(
    @CurrentUser() user: AuthUser,
    @Body() dto: DeleteAccountDto,
    @Req() request: Request,
  ) {
    return this.accountDeletion.requestDeletion(
      user.id,
      dto,
      clientIp(request),
    );
  }

  @Post('account/delete/confirm')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  confirmDeleteAccount(@Body() dto: TokenDto, @Req() request: Request) {
    return this.accountDeletion.confirmDeletion(
      dto.token,
      clientIp(request),
    );
  }

  @Post('account/delete/cancel')
  @HttpCode(200)
  @UseGuards(OriginGuard)
  cancelDeleteAccount(@Body() dto: CancelDeletionDto, @Req() request: Request) {
    const ip = clientIp(request);

    if (dto.token) {
      return this.accountDeletion.cancelDeletionByToken(dto.token, ip);
    }

    return this.accountDeletion.cancelDeletionForSession(request, ip);
  }
}
