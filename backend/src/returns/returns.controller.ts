import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';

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
import { UploadRateLimitGuard } from '../uploads/upload-rate-limiter.service.js';
import {
  uploadMaxBytes,
  type UploadedFile,
} from '../uploads/uploads.config.js';
import {
  AdminListReturnsDto,
  CreateReturnDto,
  RejectReturnDto,
  UpdateAdminSettingsDto,
} from './returns.dto.js';
import { ReturnsService } from './returns.service.js';

const RETURN_UPLOAD_LIMITS = {
  fileSize: uploadMaxBytes(),
  files: 4,
  fields: 4,
  fieldSize: 8192,
};

@Controller('orders')
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Post(':id/returns')
  @HttpCode(201)
  @UseGuards(
    JwtAuthGuard,
    OriginGuard,
    UserRateLimitGuard,
    UploadRateLimitGuard,
  )
  @UserRateLimit({
    scope: 'return-user-min',
    limitEnv: 'RL_RETURN_USER_LIMIT',
    limit: 5,
    windowEnv: 'RL_RETURN_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  @UseInterceptors(FilesInterceptor('photos', 4, { limits: RETURN_UPLOAD_LIMITS }))
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateReturnDto,
    @UploadedFiles() files: UploadedFile[] = [],
  ) {
    return this.returns.create(user.id, id, dto, files);
  }
}

@Controller('admin/returns')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'admin-user-min',
  limitEnv: 'RL_ADMIN_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ADMIN_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AdminReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  list(@Query() query: AdminListReturnsDto) {
    return this.returns.listAdmin(query);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.returns.approve(id, user.id);
  }

  @Post(':id/retry-refund')
  @HttpCode(200)
  retryRefund(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.returns.retryRefund(id, user.id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectReturnDto,
  ) {
    return this.returns.reject(id, user.id, dto);
  }
}

@Controller('admin/settings')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'admin-user-min',
  limitEnv: 'RL_ADMIN_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ADMIN_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AdminSettingsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.returns.getAdminSettings(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateAdminSettingsDto) {
    return this.returns.updateAdminSettings(user.id, dto.whatsappPhone);
  }
}
