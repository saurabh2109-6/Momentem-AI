import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { StudySessionsService, type StudySessionType } from './study-sessions.service';

class StartStudySessionDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  topic?: string;

  @IsOptional()
  @IsIn(['POMODORO', 'STOPWATCH', 'COUNTDOWN'])
  sessionType?: StudySessionType;

  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(18000)
  targetDurationSec?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3600)
  breakDurationSec?: number;
}

@Controller('study-sessions')
@UseGuards(FirebaseAuthGuard)
export class StudySessionsController {
  constructor(private readonly service: StudySessionsService) {}

  @Get('active')
  getActive(@GetUser('id') userId: string) {
    return this.service.getActiveSession(userId);
  }

  @Get('analytics')
  getAnalytics(@GetUser('id') userId: string) {
    return this.service.getStudyAnalytics(userId);
  }

  @Post('start')
  start(@GetUser('id') userId: string, @Body() dto: StartStudySessionDto) {
    return this.service.startSession(userId, dto);
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  pause(@GetUser('id') userId: string, @Param('id') id: string) {
    return this.service.pauseSession(userId, id);
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  resume(@GetUser('id') userId: string, @Param('id') id: string) {
    return this.service.resumeSession(userId, id);
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  complete(@GetUser('id') userId: string, @Param('id') id: string) {
    return this.service.completeSession(userId, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@GetUser('id') userId: string, @Param('id') id: string) {
    return this.service.cancelSession(userId, id);
  }
}
