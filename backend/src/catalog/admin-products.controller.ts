import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { AdminGuard } from '../auth/admin.guard.js';
import { JwtAuthGuard, OriginGuard } from '../auth/guards.js';
import { AdminProductsService } from './admin-products.service.js';
import {
  AdminListProductsDto,
  CreateProductDto,
  UpdateProductDto,
} from './dto/admin-products.dto.js';

@Controller('admin/products')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard)
export class AdminProductsController {
  constructor(private readonly products: AdminProductsService) {}

  @Get()
  list(@Query() query: AdminListProductsDto) {
    return this.products.list(query);
  }

  @Get(':id')
  detail(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.products.detail(id);
  }

  @Post()
  create(@Body() body: CreateProductDto) {
    return this.products.create(body);
  }

  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateProductDto,
  ) {
    return this.products.update(id, body);
  }

  @Delete(':id')
  archive(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.products.archive(id);
  }
}
