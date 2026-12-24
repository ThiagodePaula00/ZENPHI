import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { UploadsModule } from '../uploads/uploads.module.js';
import { AdminReviewsController, ProfilePhotoController, ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Module({
  imports: [AuthModule, UploadsModule],
  controllers: [ReviewsController, AdminReviewsController, ProfilePhotoController],
  providers: [ReviewsService],
})
export class ReviewsModule {}
