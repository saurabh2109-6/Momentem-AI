import { Module } from '@nestjs/common';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';
import { StudyMateModule } from '../studymate/studymate.module';

@Module({
  imports: [StudyMateModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}
