-- Add preferredLanguage / language support across StudyMate profiles, quizzes, challenges, and battles
ALTER TABLE "Profile"
  ADD COLUMN IF NOT EXISTS "preferredLanguage" TEXT NOT NULL DEFAULT 'en';

ALTER TABLE "Quiz"
  ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT 'en';

ALTER TABLE "Challenge"
  ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT 'en';

ALTER TABLE "Battle"
  ADD COLUMN IF NOT EXISTS "language" TEXT NOT NULL DEFAULT 'en';
