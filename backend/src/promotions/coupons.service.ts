import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';

import { returningRows } from '../common/query.js';
import type { CouponDiscountType } from '../database/entities/coupon.entity.js';
import type { CreateCouponDto, UpdateCouponDto } from './dto/coupon.dto.js';

export type CouponView = {
  id: string;
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderCents: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: Date | string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
};

export type CouponPreview = {
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderCents: number;
  discountCents: number;
  totalCents: number;
};

const MONEY_FORMAT = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const COUPON_COLUMNS = `
  id, code, discount_type AS "discountType", discount_value AS "discountValue",
  min_order_cents AS "minOrderCents", max_uses AS "maxUses",
  used_count AS "usedCount", expires_at AS "expiresAt",
  is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
`;

function normalizeCode(value: string): string {
  return value.trim().toUpperCase();
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === '23505'
  );
}

function parseExpiry(value: string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('Validade inválida.');
  }

  return date;
}

@Injectable()
export class CouponsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(): Promise<{ items: CouponView[] }> {
    const rows = (await this.dataSource.query(
      `SELECT ${COUPON_COLUMNS} FROM coupons ORDER BY created_at DESC`,
    )) as CouponView[];

    return { items: rows };
  }

  async create(dto: CreateCouponDto): Promise<CouponView> {
    const code = normalizeCode(dto.code);
    this.validateDiscount(dto.discountType, dto.discountValue);
    const expiresAt = parseExpiry(dto.expiresAt);

    if (expiresAt && expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        'A validade do cupom precisa estar no futuro.',
      );
    }

    const existing = (await this.dataSource.query(
      `SELECT 1 FROM coupons WHERE code = $1`,
      [code],
    )) as unknown[];

    if (existing.length > 0) {
      throw new ConflictException('Já existe um cupom com este código.');
    }

    try {
      const inserted = (await this.dataSource.query(
        `INSERT INTO coupons
           (code, discount_type, discount_value, min_order_cents, max_uses, expires_at, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          code,
          dto.discountType,
          dto.discountValue,
          dto.minOrderCents ?? 0,
          dto.maxUses ?? null,
          expiresAt,
          dto.isActive ?? true,
        ],
      )) as { id: string }[];

      return this.findById(inserted[0].id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Já existe um cupom com este código.');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateCouponDto): Promise<CouponView> {
    const current = await this.findEntity(id);
    const code = dto.code !== undefined ? normalizeCode(dto.code) : current.code;
    const discountType = dto.discountType ?? current.discountType;
    const discountValue = dto.discountValue ?? current.discountValue;
    this.validateDiscount(discountType, discountValue);

    const expiresAt =
      dto.expiresAt !== undefined
        ? parseExpiry(dto.expiresAt)
        : current.expiresAt
          ? new Date(current.expiresAt)
          : null;

    if (
      dto.expiresAt !== undefined &&
      expiresAt &&
      expiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException(
        'A validade do cupom precisa estar no futuro.',
      );
    }

    if (code !== current.code) {
      const existing = (await this.dataSource.query(
        `SELECT 1 FROM coupons WHERE code = $1 AND id <> $2`,
        [code, id],
      )) as unknown[];

      if (existing.length > 0) {
        throw new ConflictException('Já existe um cupom com este código.');
      }
    }

    try {
      await this.dataSource.query(
        `UPDATE coupons
            SET code = $2, discount_type = $3, discount_value = $4,
                min_order_cents = $5, max_uses = $6, expires_at = $7,
                is_active = $8, updated_at = now()
          WHERE id = $1`,
        [
          id,
          code,
          discountType,
          discountValue,
          dto.minOrderCents ?? current.minOrderCents,
          dto.maxUses !== undefined ? dto.maxUses : current.maxUses,
          expiresAt,
          dto.isActive ?? current.isActive,
        ],
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Já existe um cupom com este código.');
      }
      throw error;
    }

    return this.findById(id);
  }

  async deactivate(id: string): Promise<CouponView> {
    const updated = returningRows(
      await this.dataSource.query(
        `UPDATE coupons SET is_active = false, updated_at = now()
          WHERE id = $1 RETURNING id`,
        [id],
      ),
    ) as { id: string }[];

    if (updated.length === 0) {
      throw new NotFoundException('Cupom não encontrado.');
    }

    return this.findById(id);
  }

  async findForSend(id: string): Promise<CouponView> {
    const coupon = await this.findEntity(id);

    this.assertUsable(coupon);

    return coupon;
  }

  async preview(rawCode: string, subtotalCents: number): Promise<CouponPreview> {
    const rows = (await this.dataSource.query(
      `SELECT ${COUPON_COLUMNS} FROM coupons WHERE code = $1`,
      [normalizeCode(rawCode)],
    )) as CouponView[];
    const coupon = rows[0];

    if (!coupon) {
      throw new BadRequestException('Cupom inválido ou indisponível.');
    }

    return this.compute(coupon, subtotalCents);
  }

  async applyToOrder(
    manager: EntityManager,
    rawCode: string,
    subtotalCents: number,
  ): Promise<{ couponCode: string; discountCents: number; totalCents: number }> {
    const rows = (await manager.query(
      `SELECT ${COUPON_COLUMNS} FROM coupons WHERE code = $1 FOR UPDATE`,
      [normalizeCode(rawCode)],
    )) as CouponView[];
    const coupon = rows[0];

    if (!coupon) {
      throw new BadRequestException('Cupom inválido ou indisponível.');
    }

    const computed = this.compute(coupon, subtotalCents);

    await manager.query(
      `UPDATE coupons
          SET used_count = used_count + 1, updated_at = now()
        WHERE id = $1`,
      [coupon.id],
    );

    return {
      couponCode: coupon.code,
      discountCents: computed.discountCents,
      totalCents: computed.totalCents,
    };
  }

  async releaseForOrder(manager: EntityManager, orderId: string): Promise<void> {
    await manager.query(
      `UPDATE coupons c
          SET used_count = GREATEST(c.used_count - 1, 0), updated_at = now()
         FROM orders o
        WHERE o.id = $1 AND o.coupon_code = c.code`,
      [orderId],
    );
  }

  private validateDiscount(type: CouponDiscountType, value: number): void {
    if (!Number.isInteger(value) || value <= 0) {
      throw new BadRequestException('Valor do desconto inválido.');
    }

    if (type === 'percent' && value > 100) {
      throw new BadRequestException(
        'Desconto percentual deve estar entre 1 e 100.',
      );
    }
  }

  private assertUsable(coupon: CouponView): void {
    if (!coupon.isActive) {
      throw new BadRequestException('Cupom inválido ou indisponível.');
    }

    if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() <= Date.now()) {
      throw new BadRequestException('Este cupom está expirado.');
    }

    if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
      throw new BadRequestException('Este cupom atingiu o limite de usos.');
    }
  }

  private compute(coupon: CouponView, subtotalCents: number): CouponPreview {
    if (!Number.isInteger(subtotalCents) || subtotalCents <= 0) {
      throw new BadRequestException('Seu carrinho está vazio.');
    }

    this.assertUsable(coupon);

    if (subtotalCents < coupon.minOrderCents) {
      throw new BadRequestException(
        `Este cupom exige um valor mínimo de compra de ${MONEY_FORMAT.format(coupon.minOrderCents / 100)}.`,
      );
    }

    const rawDiscount =
      coupon.discountType === 'percent'
        ? Math.floor((subtotalCents * coupon.discountValue) / 100)
        : coupon.discountValue;
    const discountCents = Math.min(Math.max(rawDiscount, 0), subtotalCents);

    if (discountCents <= 0) {
      throw new BadRequestException('Cupom inválido ou indisponível.');
    }

    if (subtotalCents - discountCents <= 0) {
      throw new BadRequestException(
        'Este cupom não pode zerar o valor do pedido.',
      );
    }

    return {
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      minOrderCents: coupon.minOrderCents,
      discountCents,
      totalCents: subtotalCents - discountCents,
    };
  }

  private async findEntity(id: string): Promise<CouponView> {
    const rows = (await this.dataSource.query(
      `SELECT ${COUPON_COLUMNS} FROM coupons WHERE id = $1`,
      [id],
    )) as CouponView[];

    if (!rows[0]) throw new NotFoundException('Cupom não encontrado.');

    return rows[0];
  }

  private async findById(id: string): Promise<CouponView> {
    return this.findEntity(id);
  }
}
