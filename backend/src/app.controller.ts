import { Controller, Get, Optional } from '@nestjs/common';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  getHealth(): object {
    return {
      status: 'ok',
      database: this.prisma?.isFallbackMode ? 'local-fallback' : 'postgresql',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }
}
