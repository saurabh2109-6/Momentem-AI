export type DifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD';
export type QuestionType = 'MCQ' | 'MULTI_SELECT' | 'TRUE_FALSE' | 'NUMERICAL';
export type QuizMode = 'SOLO' | 'BATTLE';
export type SupportedLanguageCode =
  | 'en'
  | 'hi'
  | 'hinglish'
  | 'bn'
  | 'ta'
  | 'te'
  | 'mr'
  | 'es'
  | 'fr';

export const SUPPORTED_LANGUAGES: Array<{
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
}> = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'hinglish', name: 'Bilingual (English + Hindi)', nativeName: 'English + हिन्दी' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
];

export const SUPPORTED_LANGUAGE_CODES = SUPPORTED_LANGUAGES.map((l) => l.code);

export function resolveLanguageLabel(code?: string): string {
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return found ? `${found.name} (${found.nativeName})` : 'English';
}
export type AssistantMode =
  | 'chat'
  | 'explain_topic'
  | 'simplify_concept'
  | 'practice_questions'
  | 'short_notes'
  | 'explain_incorrect'
  | 'examples'
  | 'revision_plan';

export interface GeneratedQuestionPayload {
  questionType: QuestionType;
  statement: string;
  options: string[];
  correctAnswer: string | string[];
  explanation: string;
  difficulty: DifficultyLevel;
  subjectName: string;
  topicName: string;
}

export const DIFFICULTY_BASE_POINTS: Record<DifficultyLevel, number> = {
  EASY: 10,
  MEDIUM: 20,
  HARD: 30,
};

export const LEVEL_XP_STEP = 250;

export function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.max(0, xp) / LEVEL_XP_STEP) + 1);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'custom-item';
}

export function getPeriodKeys(now = new Date()): { weeklyKey: string; monthlyKey: string } {
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const weeklyKey = `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  const monthlyKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  return { weeklyKey, monthlyKey };
}

export function getBasePoints(difficulty: DifficultyLevel): number {
  return DIFFICULTY_BASE_POINTS[difficulty] ?? 20;
}

export function computeSpeedBonus(
  isCorrect: boolean,
  difficulty: DifficultyLevel,
  responseMs: number,
  timePerQuestionSec: number,
): number {
  if (!isCorrect) return 0;
  const maxDurationMs = Math.max(1000, timePerQuestionSec * 1000);
  const clampedMs = Math.min(Math.max(0, responseMs), maxDurationMs);
  const remainingRatio = Math.max(0, (maxDurationMs - clampedMs) / maxDurationMs);
  const maxBonus = difficulty === 'HARD' ? 10 : difficulty === 'MEDIUM' ? 7 : 5;
  return Math.round(remainingRatio * maxBonus);
}

/**
 * Evaluates a submitted answer against the stored authoritative question record.
 * Used uniformly by both Solo Quiz grading and Real-Time Multiplayer Battles.
 */
function normalizeAnswerText(val: unknown): string {
  return String(val ?? '')
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[।.,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function evaluateQuestionAnswer(
  question: {
    questionType: QuestionType | string;
    correctAnswer: unknown;
    difficulty: DifficultyLevel | string;
  },
  submittedAnswer: unknown,
  negativeMarking = false,
): { isCorrect: boolean; basePoints: number } {
  const diff = (question.difficulty as DifficultyLevel) || 'MEDIUM';
  const fullPoints = getBasePoints(diff);
  const type = (question.questionType as QuestionType) || 'MCQ';

  if (
    submittedAnswer === undefined ||
    submittedAnswer === null ||
    (typeof submittedAnswer === 'string' && submittedAnswer.trim() === '') ||
    (Array.isArray(submittedAnswer) && submittedAnswer.length === 0)
  ) {
    return { isCorrect: false, basePoints: 0 };
  }

  let isCorrect = false;

  if (type === 'MULTI_SELECT') {
    const expectedArr = Array.isArray(question.correctAnswer)
      ? question.correctAnswer.map((v) => normalizeAnswerText(v)).filter(Boolean).sort()
      : [normalizeAnswerText(question.correctAnswer)].filter(Boolean);
    const actualArr = Array.isArray(submittedAnswer)
      ? Array.from(new Set(submittedAnswer.map((v) => normalizeAnswerText(v)).filter(Boolean))).sort()
      : [normalizeAnswerText(submittedAnswer)].filter(Boolean);

    isCorrect =
      expectedArr.length > 0 &&
      expectedArr.length === actualArr.length &&
      expectedArr.every((v, idx) => v === actualArr[idx]);
  } else if (type === 'NUMERICAL') {
    const expectedNum = Number(String(question.correctAnswer ?? '').trim());
    const actualNum = Number(String(submittedAnswer).trim());
    if (Number.isFinite(expectedNum) && Number.isFinite(actualNum)) {
      const tolerance = Math.max(0.01, Math.abs(expectedNum) * 0.005);
      isCorrect = Math.abs(expectedNum - actualNum) <= tolerance;
    }
  } else {
    const expected = normalizeAnswerText(question.correctAnswer);
    const actual = normalizeAnswerText(submittedAnswer);
    isCorrect = Boolean(expected) && expected === actual;
  }

  if (isCorrect) {
    return { isCorrect: true, basePoints: fullPoints };
  }

  const penalty = negativeMarking ? -Number((fullPoints * 0.25).toFixed(2)) : 0;
  return { isCorrect: false, basePoints: penalty };
}
