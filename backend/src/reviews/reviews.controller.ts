import {
  Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UploadedFiles,
  UseGuards, UseInterceptors, BadRequestException,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';

import { AdminGuard } from '../auth/admin.guard.js';
import { CurrentUser, JwtAuthGuard, OptionalCurrentUser, OptionalJwtAuthGuard, OriginGuard, type AuthUser } from '../auth/guards.js';
import { logEvent } from '../common/logging.js';
import { UserRateLimit, UserRateLimitGuard } from '../common/user-rate-limit.guard.js';
import { UploadRateLimitGuard } from '../uploads/upload-rate-limiter.service.js';
import { uploadMaxBytes, type UploadedFile as ImageFile } from '../uploads/uploads.config.js';
import { CreateReviewDto, UpdateReviewDto } from './reviews.dto.js';
import { ReviewsService } from './reviews.service.js';

const limits = { fileSize: uploadMaxBytes(), files: 4, fields: 3, fieldSize: 8192 };

@Controller('product-reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get(':slug')
  @UseGuards(OptionalJwtAuthGuard)
  list(@Param('slug') slug: string, @Query('page') raw: string | undefined, @OptionalCurrentUser() user: AuthUser | null) {
    const page = raw === undefined ? 1 : Number(raw);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) {
      throw new BadRequestException('Página inválida.');
    }
    return this.reviews.list(slug, page, user?.id ?? null);
  }

  @Get(':slug/eligible')
  @UseGuards(JwtAuthGuard)
  eligible(@CurrentUser() user: AuthUser, @Param('slug') slug: string) {
    return this.reviews.eligible(user.id, slug);
  }

  @Post(':slug')
  @UseGuards(JwtAuthGuard, OriginGuard, UserRateLimitGuard, UploadRateLimitGuard)
  @UserRateLimit({
    scope: 'review-write-user-min',
    limitEnv: 'RL_REVIEW_USER_LIMIT',
    limit: 10,
    windowEnv: 'RL_REVIEW_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  @UseInterceptors(FilesInterceptor('photos', 4, { limits }))
  create(
    @CurrentUser() user: AuthUser,
    @Param('slug') slug: string,
    @Body() dto: CreateReviewDto,
    @UploadedFiles() files: ImageFile[] = [],
  ) {
    return this.reviews.create(user.id, slug, dto, files);
  }
  @Patch(':slug/:id')
  @UseGuards(JwtAuthGuard, OriginGuard, UserRateLimitGuard, UploadRateLimitGuard)
  @UserRateLimit({
    scope: 'review-write-user-min',
    limitEnv: 'RL_REVIEW_USER_LIMIT',
    limit: 10,
    windowEnv: 'RL_REVIEW_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  @UseInterceptors(FilesInterceptor('photos', 4, { limits }))
  update(
    @CurrentUser() user: AuthUser,
    @Param('slug') slug: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateReviewDto,
    @UploadedFiles() files: ImageFile[] = [],
  ) {
    return this.reviews.update(user.id, slug, id, dto, files);
  }

  @Delete(':slug/:id')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, OriginGuard, UserRateLimitGuard)
  @UserRateLimit({
    scope: 'review-delete-user-min',
    limitEnv: 'RL_REVIEW_USER_LIMIT',
    limit: 10,
    windowEnv: 'RL_REVIEW_USER_WINDOW_SECONDS',
    windowSeconds: 60,
  })
  removeOwn(
    @CurrentUser() user: AuthUser,
    @Param('slug') slug: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.reviews.removeOwn(user.id, slug, id);
  }

}

@Controller('admin/product-reviews')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'admin-user-min',
  limitEnv: 'RL_ADMIN_USER_LIMIT',
  limit: 120,
  windowEnv: 'RL_ADMIN_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Delete(':id')
  @HttpCode(200)
  remove(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    logEvent('info', 'admin_action', {
      action: 'review.delete',
      userId: user.id,
      reviewId: id,
    });
    return this.reviews.removeAsAdmin(id);
  }
}

@Controller('profile-photo')
@UseGuards(JwtAuthGuard, OriginGuard, UserRateLimitGuard, UploadRateLimitGuard)
@UserRateLimit({
  scope: 'profile-photo-user-min',
  limitEnv: 'RL_PROFILE_PHOTO_USER_LIMIT',
  limit: 20,
  windowEnv: 'RL_PROFILE_PHOTO_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class ProfilePhotoController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.reviews.getAvatar(user.id);
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: uploadMaxBytes(), files: 1, fields: 0 } }))
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file: ImageFile) {
    return this.reviews.setAvatar(user.id, file);
  }

  @Delete()
  remove(@CurrentUser() user: AuthUser) {
    return this.reviews.removeAvatar(user.id);
  }
}
