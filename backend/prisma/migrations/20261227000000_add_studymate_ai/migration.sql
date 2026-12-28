-- StudyMate AI Competitive Study Platform Migration
-- Safe idempotent PostgreSQL enums and tables extending existing Momentum schema

DO $$ BEGIN
  CREATE TYPE "DifficultyLevel" AS ENUM ('EASY', 'MEDIUM', 'HARD');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "QuestionType" AS ENUM ('MCQ', 'MULTI_SELECT', 'TRUE_FALSE', 'NUMERICAL');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "QuizMode" AS ENUM ('SOLO', 'BATTLE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ChallengeStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "BattleStatus" AS ENUM ('WAITING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "BattleRole" AS ENUM ('CHALLENGER', 'OPPONENT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "Profile"
  ADD COLUMN IF NOT EXISTS "selectedExams" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "selectedSubjects" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "preferredDifficulty" TEXT NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN IF NOT EXISTS "progressiveMode" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "negativeMarking" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "soundEnabled" BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS "Exam" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'COMPETITIVE',
  "description" TEXT,
  "university" TEXT,
  "course" TEXT,
  "semester" TEXT,
  "isCustom" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdById" TEXT,
  "negativeMarkingDefault" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Exam_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Exam_slug_key" ON "Exam"("slug");
CREATE INDEX IF NOT EXISTS "Exam_category_idx" ON "Exam"("category");
CREATE INDEX IF NOT EXISTS "Exam_createdById_idx" ON "Exam"("createdById");

CREATE TABLE IF NOT EXISTS "Subject" (
  "id" TEXT NOT NULL,
  "examId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "university" TEXT,
  "course" TEXT,
  "semester" TEXT,
  "isCustom" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Subject_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Subject_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Subject_examId_slug_key" ON "Subject"("examId", "slug");
CREATE INDEX IF NOT EXISTS "Subject_examId_idx" ON "Subject"("examId");

CREATE TABLE IF NOT EXISTS "Topic" (
  "id" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "isCustom" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Topic_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Topic_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Topic_subjectId_slug_key" ON "Topic"("subjectId", "slug");
CREATE INDEX IF NOT EXISTS "Topic_subjectId_idx" ON "Topic"("subjectId");

CREATE TABLE IF NOT EXISTS "Quiz" (
  "id" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "examId" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "topicIds" JSONB NOT NULL,
  "topicNames" JSONB NOT NULL,
  "title" TEXT NOT NULL,
  "mode" "QuizMode" NOT NULL DEFAULT 'SOLO',
  "difficulty" "DifficultyLevel" NOT NULL DEFAULT 'MEDIUM',
  "progressiveMode" BOOLEAN NOT NULL DEFAULT FALSE,
  "negativeMarking" BOOLEAN NOT NULL DEFAULT FALSE,
  "totalQuestions" INTEGER NOT NULL,
  "timePerQuestionSec" INTEGER NOT NULL DEFAULT 30,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Quiz_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Quiz_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Quiz_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Quiz_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Quiz_creatorId_idx" ON "Quiz"("creatorId");
CREATE INDEX IF NOT EXISTS "Quiz_examId_idx" ON "Quiz"("examId");
CREATE INDEX IF NOT EXISTS "Quiz_subjectId_idx" ON "Quiz"("subjectId");

CREATE TABLE IF NOT EXISTS "Question" (
  "id" TEXT NOT NULL,
  "quizId" TEXT NOT NULL,
  "orderIndex" INTEGER NOT NULL,
  "questionType" "QuestionType" NOT NULL DEFAULT 'MCQ',
  "statement" TEXT NOT NULL,
  "options" JSONB NOT NULL,
  "correctAnswer" JSONB NOT NULL,
  "explanation" TEXT NOT NULL,
  "difficulty" "DifficultyLevel" NOT NULL DEFAULT 'MEDIUM',
  "subjectName" TEXT NOT NULL,
  "topicName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Question_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Question_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Question_quizId_orderIndex_key" ON "Question"("quizId", "orderIndex");
CREATE INDEX IF NOT EXISTS "Question_quizId_idx" ON "Question"("quizId");

CREATE TABLE IF NOT EXISTS "QuizAttempt" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "quizId" TEXT NOT NULL,
  "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "maxScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "correctCount" INTEGER NOT NULL DEFAULT 0,
  "incorrectCount" INTEGER NOT NULL DEFAULT 0,
  "accuracy" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "timeTakenSec" INTEGER NOT NULL DEFAULT 0,
  "xpEarned" INTEGER NOT NULL DEFAULT 0,
  "weakTopics" JSONB,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "QuizAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "QuizAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "QuizAttempt_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "QuizAttempt_userId_idx" ON "QuizAttempt"("userId");
CREATE INDEX IF NOT EXISTS "QuizAttempt_quizId_idx" ON "QuizAttempt"("quizId");

CREATE TABLE IF NOT EXISTS "UserAnswer" (
  "id" TEXT NOT NULL,
  "attemptId" TEXT NOT NULL,
  "questionId" TEXT NOT NULL,
  "submittedAnswer" JSONB NOT NULL,
  "isCorrect" BOOLEAN NOT NULL,
  "pointsAwarded" DOUBLE PRECISION NOT NULL,
  "timeSpentSec" INTEGER NOT NULL DEFAULT 0,
  "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserAnswer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserAnswer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "QuizAttempt"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "UserAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "UserAnswer_attemptId_questionId_key" ON "UserAnswer"("attemptId", "questionId");
CREATE INDEX IF NOT EXISTS "UserAnswer_attemptId_idx" ON "UserAnswer"("attemptId");

CREATE TABLE IF NOT EXISTS "Battle" (
  "id" TEXT NOT NULL,
  "quizId" TEXT NOT NULL,
  "status" "BattleStatus" NOT NULL DEFAULT 'WAITING',
  "winnerId" TEXT,
  "isDraw" BOOLEAN NOT NULL DEFAULT FALSE,
  "currentQuestionIndex" INTEGER NOT NULL DEFAULT 0,
  "questionStartedAt" TIMESTAMP(3),
  "timePerQuestionSec" INTEGER NOT NULL DEFAULT 30,
  "negativeMarking" BOOLEAN NOT NULL DEFAULT FALSE,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Battle_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Battle_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Battle_winnerId_fkey" FOREIGN KEY ("winnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Battle_status_idx" ON "Battle"("status");
CREATE INDEX IF NOT EXISTS "Battle_winnerId_idx" ON "Battle"("winnerId");

CREATE TABLE IF NOT EXISTS "Challenge" (
  "id" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "receiverId" TEXT NOT NULL,
  "examId" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "topicIds" JSONB NOT NULL,
  "topicNames" JSONB NOT NULL,
  "difficulty" "DifficultyLevel" NOT NULL DEFAULT 'MEDIUM',
  "questionTypes" JSONB NOT NULL,
  "questionCount" INTEGER NOT NULL DEFAULT 5,
  "timePerQuestionSec" INTEGER NOT NULL DEFAULT 30,
  "negativeMarking" BOOLEAN NOT NULL DEFAULT FALSE,
  "status" "ChallengeStatus" NOT NULL DEFAULT 'PENDING',
  "battleId" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Challenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Challenge_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Challenge_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Challenge_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Challenge_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Challenge_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "Battle"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Challenge_battleId_key" ON "Challenge"("battleId");
CREATE INDEX IF NOT EXISTS "Challenge_senderId_idx" ON "Challenge"("senderId");
CREATE INDEX IF NOT EXISTS "Challenge_receiverId_idx" ON "Challenge"("receiverId");
CREATE INDEX IF NOT EXISTS "Challenge_status_idx" ON "Challenge"("status");

CREATE TABLE IF NOT EXISTS "BattleParticipant" (
  "id" TEXT NOT NULL,
  "battleId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "BattleRole" NOT NULL,
  "isReady" BOOLEAN NOT NULL DEFAULT FALSE,
  "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "correctCount" INTEGER NOT NULL DEFAULT 0,
  "incorrectCount" INTEGER NOT NULL DEFAULT 0,
  "accuracy" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "xpEarned" INTEGER NOT NULL DEFAULT 0,
  "totalResponseMs" INTEGER NOT NULL DEFAULT 0,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BattleParticipant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BattleParticipant_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "Battle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BattleParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BattleParticipant_battleId_userId_key" ON "BattleParticipant"("battleId", "userId");
CREATE INDEX IF NOT EXISTS "BattleParticipant_userId_idx" ON "BattleParticipant"("userId");

CREATE TABLE IF NOT EXISTS "BattleAnswer" (
  "id" TEXT NOT NULL,
  "battleId" TEXT NOT NULL,
  "participantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "questionId" TEXT NOT NULL,
  "questionIndex" INTEGER NOT NULL,
  "submittedAnswer" JSONB NOT NULL,
  "isCorrect" BOOLEAN NOT NULL,
  "basePoints" DOUBLE PRECISION NOT NULL,
  "speedBonus" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "totalPoints" DOUBLE PRECISION NOT NULL,
  "responseMs" INTEGER NOT NULL,
  "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BattleAnswer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BattleAnswer_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "Battle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BattleAnswer_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "BattleParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BattleAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BattleAnswer_battleId_participantId_questionId_key" ON "BattleAnswer"("battleId", "participantId", "questionId");
CREATE INDEX IF NOT EXISTS "BattleAnswer_battleId_idx" ON "BattleAnswer"("battleId");

CREATE TABLE IF NOT EXISTS "Achievement" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "icon" TEXT NOT NULL,
  "xpReward" INTEGER NOT NULL DEFAULT 50,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Achievement_code_key" ON "Achievement"("code");

CREATE TABLE IF NOT EXISTS "UserAchievement" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "achievementId" TEXT NOT NULL,
  "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserAchievement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserAchievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "UserAchievement_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "Achievement"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "UserAchievement_userId_achievementId_key" ON "UserAchievement"("userId", "achievementId");
CREATE INDEX IF NOT EXISTS "UserAchievement_userId_idx" ON "UserAchievement"("userId");

CREATE TABLE IF NOT EXISTS "UserStatistics" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "totalQuizzesCompleted" INTEGER NOT NULL DEFAULT 0,
  "totalQuestionsSolved" INTEGER NOT NULL DEFAULT 0,
  "totalCorrectAnswers" INTEGER NOT NULL DEFAULT 0,
  "totalBattlesPlayed" INTEGER NOT NULL DEFAULT 0,
  "totalWins" INTEGER NOT NULL DEFAULT 0,
  "totalLosses" INTEGER NOT NULL DEFAULT 0,
  "totalDraws" INTEGER NOT NULL DEFAULT 0,
  "winStreak" INTEGER NOT NULL DEFAULT 0,
  "bestWinStreak" INTEGER NOT NULL DEFAULT 0,
  "totalStudyTimeSec" INTEGER NOT NULL DEFAULT 0,
  "averageAccuracy" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "weeklyXp" INTEGER NOT NULL DEFAULT 0,
  "monthlyXp" INTEGER NOT NULL DEFAULT 0,
  "weeklyPeriodKey" TEXT NOT NULL DEFAULT '',
  "monthlyPeriodKey" TEXT NOT NULL DEFAULT '',
  "lastStudiedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserStatistics_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserStatistics_userId_key" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "UserStatistics_userId_key" ON "UserStatistics"("userId");
