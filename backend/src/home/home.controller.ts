import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';

import { AdminGuard } from '../auth/admin.guard.js';
import { JwtAuthGuard, OriginGuard } from '../auth/guards.js';
import { SaveHomeDto } from './home.dto.js';
import { HomeService } from './home.service.js';

@Controller('home')
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  getPublic() {
    return this.home.getPublic();
  }
}

@Controller('admin/home')
@UseGuards(JwtAuthGuard, AdminGuard, OriginGuard)
export class AdminHomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  getAdmin() {
    return this.home.getAdmin();
  }

  @Put()
  save(@Body() body: SaveHomeDto) {
    return this.home.save(body);
  }
}
