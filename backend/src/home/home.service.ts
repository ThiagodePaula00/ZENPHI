import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';

import { HomeBanner } from '../database/entities/home-banner.entity.js';
import { HomeFavoriteProduct } from '../database/entities/home-favorite-product.entity.js';
import { HomeHeroSlide } from '../database/entities/home-hero-slide.entity.js';
import { HomeShowcaseItem } from '../database/entities/home-showcase-item.entity.js';
import { ProductImage } from '../database/entities/product-image.entity.js';
import { ProductVariant } from '../database/entities/product-variant.entity.js';
import { Product } from '../database/entities/product.entity.js';
import type { SaveHomeDto } from './home.dto.js';

type ProductSummary = {
  id: string;
  slug: string;
  name: string;
  imageUrl: string | null;
  imageAlt: string;
  hasStock: boolean;
  variantId: string | null;
};

export type PublicHome = {
  hero: {
    slides: {
      id: string;
      imageUrl: string;
      title: string;
      alt: string;
    }[];
  };
  banners: {
    id: string;
    desktopUrl: string;
    mobileUrl: string | null;
    alt: string;
  }[];
  showcase: {
    id: string;
    productId: string;
    slug: string;
    name: string;
    imageUrl: string;
    linkUrl: string;
    hasStock: boolean;
    variantId: string | null;
  }[];
  favorites: {
    id: string;
    productId: string;
    slug: string;
    name: string;
    imageUrl: string | null;
    imageAlt: string;
  }[];
  usingDefault: {
    hero: boolean;
    banners: boolean;
    showcase: boolean;
    favorites: boolean;
  };
};

export type AdminHome = {
  hero: {
    id: string;
    imageUrl: string;
    title: string;
    alt: string;
    isActive: boolean;
    position: number;
  }[];
  banners: {
    id: string;
    desktopUrl: string;
    mobileUrl: string | null;
    alt: string;
    isActive: boolean;
    position: number;
  }[];
  showcase: {
    id: string;
    productId: string;
    productName: string;
    productSlug: string;
    imageUrl: string;
    linkUrl: string;
    isActive: boolean;
    position: number;
  }[];
  favorites: {
    id: string;
    productId: string;
    productName: string;
    productSlug: string;
    isActive: boolean;
    position: number;
  }[];
  defaults: {
    hero: boolean;
    banners: boolean;
    showcase: boolean;
    favorites: boolean;
  };
};

@Injectable()
export class HomeService {
  constructor(
    @InjectRepository(HomeHeroSlide)
    private readonly hero: Repository<HomeHeroSlide>,
    @InjectRepository(HomeBanner)
    private readonly banners: Repository<HomeBanner>,
    @InjectRepository(HomeShowcaseItem)
    private readonly showcase: Repository<HomeShowcaseItem>,
    @InjectRepository(HomeFavoriteProduct)
    private readonly favorites: Repository<HomeFavoriteProduct>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(ProductVariant)
    private readonly variants: Repository<ProductVariant>,
    @InjectRepository(ProductImage)
    private readonly images: Repository<ProductImage>,
    private readonly dataSource: DataSource,
  ) {}

  async getPublic(): Promise<PublicHome> {
    const [heroSlides, bannerRows, showcaseRows, favoriteRows] =
      await Promise.all([
        this.hero.find({
          where: { isActive: true },
          order: { position: 'ASC' },
        }),
        this.banners.find({
          where: { isActive: true },
          order: { position: 'ASC' },
        }),
        this.showcase.find({
          where: { isActive: true },
          order: { position: 'ASC' },
        }),
        this.favorites.find({
          where: { isActive: true },
          order: { position: 'ASC' },
        }),
      ]);

    const productIds = [
      ...new Set([
        ...showcaseRows.map((item) => item.productId),
        ...favoriteRows.map((item) => item.productId),
      ]),
    ];
    const summaries = await this.loadSummaries(productIds);

    const showcase = showcaseRows.flatMap((item) => {
      const product = summaries.get(item.productId);
      if (!product) return [];

      return [
        {
          id: item.id,
          productId: item.productId,
          slug: product.slug,
          name: product.name,
          imageUrl: item.imageUrl,
          linkUrl: item.linkUrl,
          hasStock: product.hasStock,
          variantId: product.variantId,
        },
      ];
    });
    const favorites = favoriteRows.flatMap((item) => {
      const product = summaries.get(item.productId);
      if (!product) return [];

      return [
        {
          id: item.id,
          productId: item.productId,
          slug: product.slug,
          name: product.name,
          imageUrl: product.imageUrl,
          imageAlt: product.imageAlt,
        },
      ];
    });

    return {
      hero: {
        slides: heroSlides.map((slide) => ({
          id: slide.id,
          imageUrl: slide.imageUrl,
          title: slide.title,
          alt: slide.alt,
        })),
      },
      banners: bannerRows.map((banner) => ({
        id: banner.id,
        desktopUrl: banner.desktopUrl,
        mobileUrl: banner.mobileUrl,
        alt: banner.alt,
      })),
      showcase,
      favorites,
      usingDefault: {
        hero: heroSlides.length === 0,
        banners: bannerRows.length === 0,
        showcase: showcase.length === 0,
        favorites: favorites.length === 0,
      },
    };
  }

  async getAdmin(): Promise<AdminHome> {
    const [heroRows, bannerRows, showcaseRows, favoriteRows] =
      await Promise.all([
        this.hero.find({ order: { position: 'ASC' } }),
        this.banners.find({ order: { position: 'ASC' } }),
        this.showcase.find({ order: { position: 'ASC' } }),
        this.favorites.find({ order: { position: 'ASC' } }),
      ]);

    const productIds = [
      ...new Set([
        ...showcaseRows.map((item) => item.productId),
        ...favoriteRows.map((item) => item.productId),
      ]),
    ];
    const products =
      productIds.length > 0
        ? await this.products.find({ where: { id: In(productIds) } })
        : [];
    const productById = new Map(products.map((product) => [product.id, product]));

    const activeShowcase = showcaseRows.filter(
      (item) =>
        item.isActive &&
        productById.get(item.productId)?.status === 'active' &&
        productById.get(item.productId)?.isActive,
    );
    const activeFavorites = favoriteRows.filter(
      (item) =>
        item.isActive &&
        productById.get(item.productId)?.status === 'active' &&
        productById.get(item.productId)?.isActive,
    );

    return {
      hero: heroRows.map((slide) => ({
        id: slide.id,
        imageUrl: slide.imageUrl,
        title: slide.title,
        alt: slide.alt,
        isActive: slide.isActive,
        position: slide.position,
      })),
      banners: bannerRows.map((banner) => ({
        id: banner.id,
        desktopUrl: banner.desktopUrl,
        mobileUrl: banner.mobileUrl,
        alt: banner.alt,
        isActive: banner.isActive,
        position: banner.position,
      })),
      showcase: showcaseRows.flatMap((item) => {
        const product = productById.get(item.productId);
        if (!product) return [];

        return [
          {
            id: item.id,
            productId: item.productId,
            productName: product.name,
            productSlug: product.slug,
            imageUrl: item.imageUrl,
            linkUrl: item.linkUrl,
            isActive: item.isActive,
            position: item.position,
          },
        ];
      }),
      favorites: favoriteRows.flatMap((item) => {
        const product = productById.get(item.productId);
        if (!product) return [];

        return [
          {
            id: item.id,
            productId: item.productId,
            productName: product.name,
            productSlug: product.slug,
            isActive: item.isActive,
            position: item.position,
          },
        ];
      }),
      defaults: {
        hero: heroRows.filter((slide) => slide.isActive).length === 0,
        banners: bannerRows.filter((banner) => banner.isActive).length === 0,
        showcase: activeShowcase.length === 0,
        favorites: activeFavorites.length === 0,
      },
    };
  }

  async save(dto: SaveHomeDto): Promise<AdminHome> {
    const productIds = [
      ...new Set([
        ...dto.showcase.map((item) => item.productId),
        ...dto.favorites.map((item) => item.productId),
      ]),
    ];
    const products =
      productIds.length > 0
        ? await this.products.find({ where: { id: In(productIds) } })
        : [];
    const productById = new Map(products.map((product) => [product.id, product]));

    for (const id of productIds) {
      if (!productById.has(id)) {
        throw new BadRequestException('Produto selecionado não encontrado.');
      }
    }

    await this.dataSource.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .delete()
        .from(HomeHeroSlide)
        .execute();
      await manager
        .createQueryBuilder()
        .delete()
        .from(HomeBanner)
        .execute();
      await manager
        .createQueryBuilder()
        .delete()
        .from(HomeShowcaseItem)
        .execute();
      await manager
        .createQueryBuilder()
        .delete()
        .from(HomeFavoriteProduct)
        .execute();

      if (dto.hero.length > 0) {
        await manager.getRepository(HomeHeroSlide).save(
          dto.hero.map((slide, position) => ({
            imageUrl: slide.imageUrl,
            title: slide.title?.trim() ?? '',
            alt: slide.alt?.trim() ?? '',
            isActive: slide.isActive ?? true,
            position,
          })),
        );
      }

      if (dto.banners.length > 0) {
        await manager.getRepository(HomeBanner).save(
          dto.banners.map((banner, position) => ({
            desktopUrl: banner.desktopUrl,
            mobileUrl: banner.mobileUrl?.trim() || null,
            alt: banner.alt?.trim() ?? '',
            isActive: banner.isActive ?? true,
            position,
          })),
        );
      }

      if (dto.showcase.length > 0) {
        await manager.getRepository(HomeShowcaseItem).save(
          dto.showcase.map((item, position) => {
            const product = productById.get(item.productId);

            return {
              productId: item.productId,
              imageUrl: item.imageUrl,
              linkUrl:
                item.linkUrl?.trim() ||
                `/produto/${product?.slug ?? item.productId}`,
              isActive: item.isActive ?? true,
              position,
            };
          }),
        );
      }

      if (dto.favorites.length > 0) {
        await manager.getRepository(HomeFavoriteProduct).save(
          dto.favorites.map((item, position) => ({
            productId: item.productId,
            isActive: item.isActive ?? true,
            position,
          })),
        );
      }
    });

    return this.getAdmin();
  }

  private async loadSummaries(
    productIds: string[],
  ): Promise<Map<string, ProductSummary>> {
    if (productIds.length === 0) return new Map();

    const products = await this.products.find({
      where: { id: In(productIds), status: 'active', isActive: true },
    });

    if (products.length === 0) return new Map();

    const activeIds = products.map((product) => product.id);
    const [variants, images] = await Promise.all([
      this.variants.find({
        where: { productId: In(activeIds) },
        order: { size: 'ASC' },
      }),
      this.images.find({
        where: { productId: In(activeIds) },
        order: { position: 'ASC' },
      }),
    ]);

    const result = new Map<string, ProductSummary>();

    for (const product of products) {
      const productVariants = variants.filter(
        (variant) => variant.productId === product.id,
      );
      const cover = images.find((image) => image.productId === product.id);
      const inStock = productVariants.find(
        (variant) => variant.stockQuantity > 0,
      );

      result.set(product.id, {
        id: product.id,
        slug: product.slug,
        name: product.name,
        imageUrl: cover?.url ?? null,
        imageAlt: cover?.alt ?? product.name,
        hasStock: Boolean(inStock),
        variantId: inStock?.id ?? null,
      });
    }

    return result;
  }
}
