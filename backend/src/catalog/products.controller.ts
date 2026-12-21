import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import {
  OptionalCurrentUser,
  OptionalJwtAuthGuard,
  OriginGuard,
  type AuthUser,
} from '../auth/guards.js';
import { clientIp } from '../auth/rate-limit.service.js';
import { ListProductsDto } from './dto/list-products.dto.js';
import { RecentlyViewedQueryDto } from './dto/recently-viewed.dto.js';
import { SearchProductsDto } from './dto/search-products.dto.js';
import { ProductsService } from './products.service.js';
import { SearchService } from './search.service.js';
import {
  RecentProductsService,
  generateVisitorId,
  readVisitorId,
  visitorCookieName,
  visitorCookieOptions,
} from './recent-products.service.js';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly recentProducts: RecentProductsService,
    private readonly searchService: SearchService,
  ) {}

  @Get()
  list(@Query() query: ListProductsDto) {
    return this.productsService.list(query);
  }

  @Get('search')
  @Header('Cache-Control', 'private, no-store')
  search(@Query() query: SearchProductsDto) {
    return this.searchService.search(query);
  }

  @Get('recently-viewed')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(OptionalJwtAuthGuard)
  recentlyViewed(
    @Query() query: RecentlyViewedQueryDto,
    @Req() request: Request,
    @OptionalCurrentUser() user: AuthUser | null,
  ) {
    const visitorId = user ? null : readVisitorId(request);

    return this.recentProducts.getRecentlyViewed({
      userId: user?.id ?? null,
      visitorId,
      exclude: query.exclude,
      limit: query.limit,
    });
  }

  @Post(':slug/view')
  @HttpCode(204)
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(OriginGuard, OptionalJwtAuthGuard)
  async trackView(
    @Param('slug') slug: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @OptionalCurrentUser() user: AuthUser | null,
  ): Promise<void> {
    const production = process.env.NODE_ENV === 'production';
    let visitorId = user ? null : readVisitorId(request, production);
    let newVisitorId: string | null = null;

    if (!user && !visitorId) {
      newVisitorId = generateVisitorId();
      visitorId = newVisitorId;
    }

    const recorded = await this.recentProducts.trackView({
      slug,
      userId: user?.id ?? null,
      visitorId,
      ip: clientIp(request),
    });

    if (recorded && newVisitorId) {
      response.cookie(
        visitorCookieName(production),
        newVisitorId,
        visitorCookieOptions(production),
      );
    }
  }

  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.productsService.findBySlug(slug);
  }
}
