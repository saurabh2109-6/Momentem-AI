import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FriendsModule } from '../friends/friends.module';
import { ProfileModule } from '../profile/profile.module';
import { StudyCatalogService } from './study-catalog.service';
import { StudyAiService } from './study-ai.service';
import { StudyStatsService } from './study-stats.service';
import { QuizService } from './quiz.service';
import { BattlesService } from './battles.service';
import { BattlesGateway } from './battles.gateway';
import { StudyMateController } from './studymate.controller';

@Module({
  imports: [AuthModule, FriendsModule, ProfileModule],
  controllers: [StudyMateController],
  providers: [
    StudyCatalogService,
    StudyAiService,
    StudyStatsService,
    QuizService,
    BattlesService,
    BattlesGateway,
  ],
  exports: [
    StudyCatalogService,
    StudyAiService,
    StudyStatsService,
    QuizService,
    BattlesService,
    BattlesGateway,
  ],
})
export class StudyMateModule {}
