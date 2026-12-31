import { Controller, Get, Patch, Post, Body, Param, Query, HttpCode, HttpStatus, UseGuards, Optional } from '@nestjs/common';
import { ProfileService } from './profile.service';
import { PrismaService } from '../prisma/prisma.service';
import { CACHE_KEYS, CACHE_TTL, CacheService } from '../cache/cache.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';

@Controller('profile')
export class ProfileController {
  constructor(
    private profileService: ProfileService,
    private prisma: PrismaService,
    @Optional() private cache?: CacheService,
  ) {}

  @Post('heartbeat')
  @HttpCode(HttpStatus.OK)
  @UseGuards(FirebaseAuthGuard)
  async heartbeat(@GetUser('id') userId: string) {
    const nowIso = new Date().toISOString();
    // Prefer Redis for ephemeral presence (avoids Postgres write load every 45s/user)
    if (this.cache?.isExternalRedisActive()) {
      await this.cache.set(CACHE_KEYS.userPresence(userId), nowIso, CACHE_TTL.presenceSec);
      return { ok: true, source: 'redis', timestamp: nowIso };
    }
    if (!this.prisma.isFallbackMode) {
      try {
        await this.prisma.$executeRawUnsafe(
          'INSERT INTO "UserPresence" ("userId", "lastSeenAt") VALUES ($1, NOW()) ON CONFLICT ("userId") DO UPDATE SET "lastSeenAt" = NOW()',
          userId,
        );
      } catch {
        // Ignore transient write errors
      }
    }
    return { ok: true, source: 'postgresql', timestamp: nowIso };
  }

  @Get('me')
  @UseGuards(FirebaseAuthGuard)
  async getMyProfile(@GetUser('id') userId: string) {
    return this.profileService.getProfile(userId);
  }

  @Patch('me')
  @UseGuards(FirebaseAuthGuard)
  async updateMyProfile(
    @GetUser('id') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.profileService.updateProfile(userId, dto);
  }

  @Get('search')
  @UseGuards(FirebaseAuthGuard)
  async searchProfiles(
    @GetUser('id') userId: string,
    @Query('q') query: string = '',
  ) {
    return this.profileService.searchProfiles(userId, query);
  }

  @Get('code/:code')
  @UseGuards(FirebaseAuthGuard)
  async getProfileByCode(@Param('code') code: string) {
    return this.profileService.getProfileByFriendCode(code);
  }
}
