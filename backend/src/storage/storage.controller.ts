import { Body, Controller, Delete, Get, Post, Query, UseGuards } from '@nestjs/common';
import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { StorageService } from './storage.service';

class UploadImageDto {
  @IsString()
  @IsNotEmpty()
  dataUrl!: string;

  @IsOptional()
  @IsIn(['avatars', 'chat'])
  folder?: 'avatars' | 'chat';
}

@Controller('storage')
@UseGuards(FirebaseAuthGuard)
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Get('status')
  getStatus() {
    return this.storage.getStatus();
  }

  @Post('upload')
  async uploadImage(@GetUser('id') userId: string, @Body() dto: UploadImageDto) {
    return this.storage.uploadImageDataUrl(userId, dto.dataUrl, dto.folder || 'chat');
  }

  @Delete('object')
  async deleteObject(@GetUser('id') userId: string, @Query('key') key: string) {
    return this.storage.deleteObject(userId, key);
  }
}
