import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { ParseImagePipe } from '../uploads/image-validation.pipe.js';
import { StorageService } from '../uploads/storage.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import type { UploadedFile } from '../uploads/uploads.config.js';
import { logEvent } from '../common/logging.js';
import type { CreateReviewDto, UpdateReviewDto } from './reviews.dto.js';

type ReviewRow = {
  id: string;
  rating: string;
  comment: string;
  images: string[];
  createdAt: Date;
  name: string;
  avatarUrl: string | null;
  isMine: boolean | null;
};

@Injectable()
export class ReviewsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly uploads: UploadsService,
    private readonly storage: StorageService,
    private readonly imagePipe: ParseImagePipe,
  ) {}

  async list(slug: string, page: number, userId: string | null = null) {
    const [summary] = await this.db.query(
      `SELECT count(*)::int AS total, coalesce(avg(r.rating), 0)::float AS average
       FROM product_reviews r JOIN products p ON p.id = r.product_id WHERE p.slug = $1`,
      [slug],
    ) as { total: number; average: number }[];
    if ((page - 1) * 20 >= summary.total) {
      return { ...summary, items: [], page };
    }
    const rows = await this.db.query(
      `SELECT r.id, r.rating, r.comment, r.images, r.created_at AS "createdAt",
              u.name, u.avatar_url AS "avatarUrl", (r.user_id = $3::uuid) AS "isMine"
       FROM product_reviews r JOIN products p ON p.id = r.product_id
       JOIN users u ON u.id = r.user_id
       WHERE p.slug = $1 ORDER BY r.created_at DESC, r.id DESC LIMIT 20 OFFSET $2`,
      [slug, (page - 1) * 20, userId],
    ) as ReviewRow[];
    return {
      ...summary,
      items: rows.map((row) => ({ ...row, rating: Number(row.rating), isMine: Boolean(row.isMine) })),
      page,
    };
  }

  async eligible(userId: string, slug: string) {
    return this.db.query(
      `SELECT i.id, o.code, i.size, i.color_name AS "colorName"
       FROM order_items i JOIN orders o ON o.id = i.order_id
       JOIN products p ON p.id = i.product_id
       LEFT JOIN product_reviews r ON r.product_id = i.product_id AND r.user_id = o.user_id
       WHERE o.user_id = $1 AND o.status = 'delivered' AND p.slug = $2 AND r.id IS NULL
       ORDER BY o.created_at DESC`,
      [userId, slug],
    ) as Promise<{ id: string; code: string; size: string; colorName: string }[]>;
  }

  async create(userId: string, slug: string, dto: CreateReviewDto, files: UploadedFile[]) {
    const [item] = await this.db.query(
      `SELECT i.product_id AS "productId", r.id AS "reviewId"
       FROM order_items i JOIN orders o ON o.id = i.order_id
       JOIN products p ON p.id = i.product_id
       LEFT JOIN product_reviews r ON r.product_id = i.product_id AND r.user_id = o.user_id
       WHERE i.id = $1 AND o.user_id = $2 AND o.status = 'delivered' AND p.slug = $3`,
      [dto.orderItemId, userId, slug],
    ) as { productId: string; reviewId: string | null }[];
    if (!item) throw new ForbiddenException('Somente compras entregues podem ser avaliadas.');
    if (item.reviewId) throw new ConflictException('Você já avaliou este produto.');

    const stored: { filename: string; url: string }[] = [];
    try {
      for (const file of files) {
        const image = await this.uploads.processAndStore(userId, await this.imagePipe.transform(file), 'default');
        stored.push(image);
      }
      const rows = await this.db.query(
        `INSERT INTO product_reviews (product_id, user_id, order_item_id, rating, comment, images)
         SELECT i.product_id, o.user_id, i.id, $4, $5, $6::jsonb
         FROM order_items i JOIN orders o ON o.id = i.order_id
         JOIN products p ON p.id = i.product_id
         WHERE i.id = $1 AND o.user_id = $2 AND o.status = 'delivered' AND p.slug = $3
         ON CONFLICT DO NOTHING RETURNING id`,
        [dto.orderItemId, userId, slug, dto.rating, dto.comment, JSON.stringify(stored.map((image) => image.url))],
      ) as { id: string }[];
      if (!rows[0]) throw new ConflictException('Você já avaliou este produto.');
      return { id: rows[0].id };
    } catch (error) {
      await Promise.allSettled(stored.map((image) => this.storage.delete(image.filename)));
      throw error;
    }
  }

  async update(userId: string, slug: string, id: string, dto: UpdateReviewDto, files: UploadedFile[]) {
    let retained: unknown;
    try {
      retained = JSON.parse(dto.retainedImages);
    } catch {
      throw new BadRequestException('Lista de fotos inválida.');
    }
    if (!Array.isArray(retained) || retained.some((url) => typeof url !== 'string') ||
        new Set(retained).size !== retained.length || retained.length + files.length > 4) {
      throw new BadRequestException('Selecione até 4 fotos válidas.');
    }
    const retainedUrls = retained as string[];
    const owned = await this.db.query(
      `SELECT r.id FROM product_reviews r JOIN products p ON p.id = r.product_id
       WHERE r.id = $1 AND r.user_id = $2 AND p.slug = $3`,
      [id, userId, slug],
    ) as { id: string }[];
    if (!owned[0]) throw new NotFoundException('Avaliação não encontrada.');

    const stored: { filename: string; url: string }[] = [];
    let removed: string[] = [];
    let updatedImages: string[] = [];
    try {
      for (const file of files) {
        stored.push(await this.uploads.processAndStore(userId, await this.imagePipe.transform(file), 'default'));
      }
      await this.db.transaction(async (manager) => {
        const [review] = await manager.query(
          `SELECT r.images FROM product_reviews r JOIN products p ON p.id = r.product_id
           WHERE r.id = $1 AND r.user_id = $2 AND p.slug = $3 FOR UPDATE OF r`,
          [id, userId, slug],
        ) as { images: string[] }[];
        if (!review) throw new NotFoundException('Avaliação não encontrada.');
        if (retainedUrls.some((url) => !review.images.includes(url))) {
          throw new ConflictException('As fotos desta avaliação foram alteradas. Atualize a página.');
        }
        removed = review.images.filter((url) => !retainedUrls.includes(url));
        updatedImages = [...retainedUrls, ...stored.map((image) => image.url)];
        await manager.query(
          `UPDATE product_reviews SET rating = $2, comment = $3, images = $4::jsonb WHERE id = $1`,
          [id, dto.rating, dto.comment, JSON.stringify(updatedImages)],
        );
      });
    } catch (error) {
      await Promise.allSettled(stored.map((image) => this.storage.delete(image.filename)));
      throw error;
    }
    await Promise.allSettled(removed.map((url) => this.storage.delete(url.split('/').pop() ?? '')));
    return { id, rating: dto.rating, comment: dto.comment, images: updatedImages };
  }

  async removeOwn(userId: string, slug: string, id: string) {
    const review = await this.db.transaction(async (manager) => {
      const [ownedReview] = await manager.query(
        `SELECT r.id, r.rating, r.images FROM product_reviews r
         JOIN products p ON p.id = r.product_id
         WHERE r.id = $1 AND r.user_id = $2 AND p.slug = $3 FOR UPDATE OF r`,
        [id, userId, slug],
      ) as { id: string; rating: string; images: string[] }[];
      if (!ownedReview) throw new NotFoundException('Avaliação não encontrada.');
      await manager.query('DELETE FROM product_reviews WHERE id = $1', [id]);
      return ownedReview;
    });
    await this.removeReviewImages(review.id, review.images);
    return { id: review.id, rating: Number(review.rating) };
  }

  async removeAsAdmin(id: string) {
    const review = await this.db.transaction(async (manager) => {
      const [existingReview] = await manager.query(
        'SELECT id, rating, images FROM product_reviews WHERE id = $1 FOR UPDATE',
        [id],
      ) as { id: string; rating: string; images: string[] }[];
      if (!existingReview) throw new NotFoundException('Avaliação não encontrada.');
      await manager.query('DELETE FROM product_reviews WHERE id = $1', [id]);
      return existingReview;
    });
    await this.removeReviewImages(review.id, review.images);
    return { id: review.id, rating: Number(review.rating) };
  }

  async getAvatar(userId: string) {
    const [user] = await this.db.query('SELECT avatar_url AS "avatarUrl" FROM users WHERE id = $1', [userId]) as { avatarUrl: string | null }[];
    return { avatarUrl: user?.avatarUrl ?? null };
  }

  async setAvatar(userId: string, file: UploadedFile) {
    const image = await this.uploads.processAndStore(userId, await this.imagePipe.transform(file), 'default');
    try {
      const result = await this.db.transaction(async (manager) => {
        const [user] = await manager.query('SELECT avatar_url AS "avatarUrl" FROM users WHERE id = $1 FOR UPDATE', [userId]) as { avatarUrl: string | null }[];
        if (!user) throw new NotFoundException('Conta não encontrada.');
        await manager.query('UPDATE users SET avatar_url = $2, updated_at = now() WHERE id = $1', [userId, image.url]);
        return user.avatarUrl;
      });
      await this.removeOldAvatar(result);
      return { avatarUrl: image.url };
    } catch (error) {
      await this.storage.delete(image.filename).catch(() => undefined);
      throw error;
    }
  }

  async removeAvatar(userId: string) {
    const previous = await this.db.transaction(async (manager) => {
      const [user] = await manager.query('SELECT avatar_url AS "avatarUrl" FROM users WHERE id = $1 FOR UPDATE', [userId]) as { avatarUrl: string | null }[];
      await manager.query('UPDATE users SET avatar_url = NULL, updated_at = now() WHERE id = $1', [userId]);
      return user?.avatarUrl ?? null;
    });
    await this.removeOldAvatar(previous);
    return { avatarUrl: null };
  }

  private async removeOldAvatar(url: string | null) {
    if (!url) return;
    const filename = url.split('/').pop();
    if (filename) await this.storage.delete(filename).catch(() => undefined);
  }

  private async removeReviewImages(reviewId: string, images: string[]) {
    const filenames = images
      .map((url) => url.split('/').pop())
      .filter((filename): filename is string => Boolean(filename));
    const results = await Promise.allSettled(filenames.map((filename) => this.storage.delete(filename)));
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        logEvent('error', 'review.image_cleanup_failed', {
          reviewId,
          filename: filenames[index],
        });
      }
    });
  }
}
