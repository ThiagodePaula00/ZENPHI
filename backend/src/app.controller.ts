import { Controller, Get, HttpCode } from '@nestjs/common';

@Controller()
export class AppController {
  // The root path exposes nothing: health lives at /health/live and /health/ready.
  @Get()
  @HttpCode(204)
  root(): void {}
}
