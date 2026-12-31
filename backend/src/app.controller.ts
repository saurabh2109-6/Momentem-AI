import { Controller, Get, Optional } from '@nestjs/common';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';
import { CacheService } from './cache/cache.service';
import { StorageService } from './storage/storage.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly storage?: StorageService,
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
      cache: this.cache?.getStats() ?? { provider: 'uninitialized' },
      storage: this.storage?.getStatus() ?? { configured: false },
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    };
  }
}
