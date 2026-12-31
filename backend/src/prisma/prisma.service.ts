import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const FALLBACK_TABLE_FILES = {
  users: 'prisma_users.json',
  profiles: 'prisma_profiles.json',
  sessions: 'prisma_sessions.json',
  goals: 'prisma_goals.json',
  friendships: 'prisma_friendships.json',
  comments: 'prisma_comments.json',
  reactions: 'prisma_reactions.json',
  habits: 'prisma_habits.json',
  securityKeys: 'prisma_security_keys.json',
  chatRooms: 'prisma_chat_rooms.json',
  chatMessages: 'prisma_chat_messages.json',
  auditLogs: 'prisma_audit_logs.json',
  exams: 'prisma_studymate_exams.json',
  subjects: 'prisma_studymate_subjects.json',
  topics: 'prisma_studymate_topics.json',
  quizzes: 'prisma_studymate_quizzes.json',
  questions: 'prisma_studymate_questions.json',
  quizAttempts: 'prisma_studymate_quiz_attempts.json',
  userAnswers: 'prisma_studymate_user_answers.json',
  challenges: 'prisma_studymate_challenges.json',
  battles: 'prisma_studymate_battles.json',
  battleParticipants: 'prisma_studymate_battle_participants.json',
  battleAnswers: 'prisma_studymate_battle_answers.json',
  achievements: 'prisma_studymate_achievements.json',
  userAchievements: 'prisma_studymate_user_achievements.json',
  userStatistics: 'prisma_studymate_user_statistics.json',
  aiTutorHistory: 'prisma_ai_tutor_history.json',
} as const;

export type FallbackTableKey = keyof typeof FALLBACK_TABLE_FILES;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  public isFallbackMode = false;
  private dbPath = process.env.VERCEL
    ? path.join(os.tmpdir(), 'momentum-db')
    : path.join(process.cwd(), '.db');

  private tablePath(key: FallbackTableKey): string {
    return path.join(this.dbPath, FALLBACK_TABLE_FILES[key]);
  }

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log('Successfully connected to Neon PostgreSQL database.');
      this.isFallbackMode = false;
      try {
        // Fast path: skip repeated DDL round-trips once schema_v4 is confirmed initialized
        let schemaReady = false;
        try {
          const rows = await this.$queryRawUnsafe<Array<{ value: string }>>(
            'SELECT "value" FROM "AppCache" WHERE "key" = $1 LIMIT 1',
            'schema_v4_ready',
          );
          schemaReady = rows?.[0]?.value === '1';
        } catch {
          schemaReady = false;
        }

        if (!schemaReady) {
          await this.$executeRawUnsafe(
            'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "firstName" TEXT, ADD COLUMN IF NOT EXISTS "lastName" TEXT, ADD COLUMN IF NOT EXISTS "age" INTEGER;',
          );
          await this.$executeRawUnsafe(
            'ALTER TABLE "Profile" ADD COLUMN IF NOT EXISTS "selectedExams" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], ADD COLUMN IF NOT EXISTS "selectedSubjects" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], ADD COLUMN IF NOT EXISTS "preferredDifficulty" TEXT NOT NULL DEFAULT \'MEDIUM\', ADD COLUMN IF NOT EXISTS "progressiveMode" BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN IF NOT EXISTS "negativeMarking" BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN IF NOT EXISTS "soundEnabled" BOOLEAN NOT NULL DEFAULT TRUE, ADD COLUMN IF NOT EXISTS "preferredLanguage" TEXT NOT NULL DEFAULT \'en\';',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "AppCache" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "expiresAt" TIMESTAMPTZ);',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "SecurityKey" ("userId" TEXT PRIMARY KEY, "identityPublicKey" TEXT NOT NULL, "signedPreKey" TEXT NOT NULL, "preKeySignature" TEXT NOT NULL, "oneTimePreKeys" TEXT NOT NULL, "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "ChatRoom" ("id" TEXT PRIMARY KEY, "isGroup" BOOLEAN NOT NULL DEFAULT FALSE, "name" TEXT, "participants" TEXT NOT NULL, "lastMessage" TEXT, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_chatroom_updated" ON "ChatRoom" ("updatedAt" DESC);',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "ChatMessage" ("id" TEXT PRIMARY KEY, "roomId" TEXT NOT NULL, "senderId" TEXT NOT NULL, "encryptedBody" TEXT NOT NULL, "nonce" TEXT NOT NULL, "isMedia" BOOLEAN NOT NULL DEFAULT FALSE, "mediaUrl" TEXT, "isViewOnce" BOOLEAN NOT NULL DEFAULT FALSE, "viewedBy" TEXT NOT NULL DEFAULT \'[]\', "sentAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'ALTER TABLE "ChatMessage" ADD COLUMN IF NOT EXISTS "isViewOnce" BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN IF NOT EXISTS "viewedBy" TEXT NOT NULL DEFAULT \'[]\', ADD COLUMN IF NOT EXISTS "replyToId" TEXT, ADD COLUMN IF NOT EXISTS "reactions" TEXT NOT NULL DEFAULT \'{}\', ADD COLUMN IF NOT EXISTS "editedAt" TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS "isPinned" BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN IF NOT EXISTS "mediaType" TEXT, ADD COLUMN IF NOT EXISTS "fileName" TEXT, ADD COLUMN IF NOT EXISTS "fileSize" INTEGER, ADD COLUMN IF NOT EXISTS "audioDurationSec" INTEGER, ADD COLUMN IF NOT EXISTS "readBy" TEXT NOT NULL DEFAULT \'[]\';',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_chatmessage_room_sent" ON "ChatMessage" ("roomId", "sentAt");',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "AiTutorMessage" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "role" TEXT NOT NULL, "text" TEXT NOT NULL, "examName" TEXT, "subjectName" TEXT, "topicName" TEXT, "difficulty" TEXT, "language" TEXT, "sessionId" TEXT, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'ALTER TABLE "AiTutorMessage" ADD COLUMN IF NOT EXISTS "sessionId" TEXT;',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_aitutor_user_created" ON "AiTutorMessage" ("userId", "createdAt");',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "AiTutorSession" ("userId" TEXT PRIMARY KEY, "sessionId" TEXT NOT NULL, "extractedContext" TEXT, "extractedSummary" TEXT, "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "AiTutorTempImage" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "sessionId" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "dataUrl" TEXT, "storageKey" TEXT, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_aitutortemp_user" ON "AiTutorTempImage" ("userId", "createdAt");',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "StudySession" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "title" TEXT NOT NULL DEFAULT \'Study Session\', "subject" TEXT NOT NULL DEFAULT \'General\', "topic" TEXT, "sessionType" TEXT NOT NULL DEFAULT \'POMODORO\', "targetDurationSec" INTEGER NOT NULL DEFAULT 1500, "breakDurationSec" INTEGER NOT NULL DEFAULT 300, "focusedDurationSec" INTEGER NOT NULL DEFAULT 0, "pausedTotalSec" INTEGER NOT NULL DEFAULT 0, "status" TEXT NOT NULL DEFAULT \'RUNNING\', "startedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(), "lastResumedAt" TIMESTAMPTZ, "endedAt" TIMESTAMPTZ, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_studysession_user_start" ON "StudySession" ("userId", "startedAt" DESC);',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "UserPresence" ("userId" TEXT PRIMARY KEY, "lastSeenAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'CREATE TABLE IF NOT EXISTS "CallSignal" ("id" TEXT PRIMARY KEY, "callId" TEXT NOT NULL, "fromUserId" TEXT NOT NULL, "fromName" TEXT NOT NULL, "toUserId" TEXT NOT NULL, "type" TEXT NOT NULL, "mode" TEXT NOT NULL, "payload" TEXT, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW());',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_callsignal_to_created" ON "CallSignal" ("toUserId", "createdAt");',
          );
          // Verified composite indexes matching hot query WHERE + ORDER BY clauses
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_user_active_xp" ON "User" ("deletedAt", "xp" DESC);',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_friendship_sender_status" ON "Friendship" ("senderId", "status");',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_friendship_receiver_status" ON "Friendship" ("receiverId", "status");',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_goal_user_start" ON "Goal" ("userId", "startAt");',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_goal_user_status" ON "Goal" ("userId", "status");',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_quizattempt_user_status_done" ON "QuizAttempt" ("userId", "status", "completedAt" DESC);',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_challenge_receiver_status" ON "Challenge" ("receiverId", "status");',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_challenge_sender_created" ON "Challenge" ("senderId", "createdAt" DESC);',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_userstats_weekly" ON "UserStatistics" ("weeklyPeriodKey", "weeklyXp" DESC);',
          );
          await this.$executeRawUnsafe(
            'CREATE INDEX IF NOT EXISTS "idx_userstats_monthly" ON "UserStatistics" ("monthlyPeriodKey", "monthlyXp" DESC);',
          );
          await this.$executeRawUnsafe(
            'INSERT INTO "AppCache" ("key", "value", "expiresAt") VALUES ($1, $2, NULL) ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value";',
            'schema_v4_ready',
            '1',
          );
        }
      } catch (migrationErr: any) {
        this.logger.warn(`Schema sync skipped: ${migrationErr.message}`);
      }
    } catch (err: any) {
      this.logger.warn(`Neon PostgreSQL connection failed: ${err.message}. Enabling local JSON database fallback.`);
      this.isFallbackMode = true;
      this.initializeMockFiles();
    }
  }

  async onModuleDestroy() {
    try {
      await this.$disconnect();
    } catch {
      // ignore
    }
  }

  private initializeMockFiles() {
    if (!fs.existsSync(this.dbPath)) {
      fs.mkdirSync(this.dbPath, { recursive: true });
    }
    for (const key of Object.keys(FALLBACK_TABLE_FILES) as FallbackTableKey[]) {
      this.ensureFile(this.tablePath(key));
    }
  }

  // --- HELPER GENERIC READ/WRITE FOR FALLBACK TABLES ---

  private ensureFile(filePath: string) {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify([]));
    }
  }

  getMockTable<T = any>(key: FallbackTableKey): T[] {
    const filePath = this.tablePath(key);
    try {
      this.ensureFile(filePath);
      const data = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }

  saveMockTable<T = any>(key: FallbackTableKey, data: T[]) {
    const filePath = this.tablePath(key);
    this.ensureFile(filePath);
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  }

  // --- EXISTING MOCK TABLE ACCESSORS ---

  getMockUsers() { return this.getMockTable('users'); }
  saveMockUsers(data: any[]) { this.saveMockTable('users', data); }

  getMockProfiles() { return this.getMockTable('profiles'); }
  saveMockProfiles(data: any[]) { this.saveMockTable('profiles', data); }

  getMockSessions() { return this.getMockTable('sessions'); }
  saveMockSessions(data: any[]) { this.saveMockTable('sessions', data); }

  getMockGoals() { return this.getMockTable('goals'); }
  saveMockGoals(data: any[]) { this.saveMockTable('goals', data); }

  getMockFriendships() { return this.getMockTable('friendships'); }
  saveMockFriendships(data: any[]) { this.saveMockTable('friendships', data); }

  getMockComments() { return this.getMockTable('comments'); }
  saveMockComments(data: any[]) { this.saveMockTable('comments', data); }

  getMockReactions() { return this.getMockTable('reactions'); }
  saveMockReactions(data: any[]) { this.saveMockTable('reactions', data); }

  getMockHabits() { return this.getMockTable('habits'); }
  saveMockHabits(data: any[]) { this.saveMockTable('habits', data); }

  getMockSecurityKeys() { return this.getMockTable('securityKeys'); }
  saveMockSecurityKeys(data: any[]) { this.saveMockTable('securityKeys', data); }

  getMockChatRooms() { return this.getMockTable('chatRooms'); }
  saveMockChatRooms(data: any[]) { this.saveMockTable('chatRooms', data); }

  getMockChatMessages() { return this.getMockTable('chatMessages'); }
  saveMockChatMessages(data: any[]) { this.saveMockTable('chatMessages', data); }

  getMockAuditLogs() { return this.getMockTable('auditLogs'); }
  saveMockAuditLogs(data: any[]) { this.saveMockTable('auditLogs', data); }
}
