import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StudyCatalogService } from './study-catalog.service';
import { StudyAiService } from './study-ai.service';
import { StudyStatsService } from './study-stats.service';
import { QuizService } from './quiz.service';
import { BattlesService } from './battles.service';

describe('StudyMate AI Integration Suite (Fallback DB)', () => {
  let tmpDir: string;
  let prisma: PrismaService;
  let catalog: StudyCatalogService;
  let statsService: StudyStatsService;
  let aiMock: jest.Mocked<
    Pick<StudyAiService, 'generateQuestions' | 'runStudyAssistant' | 'translateQuestionsBatch'>
  >;
  let quizService: QuizService;
  let battlesService: BattlesService;
  let realAiService: StudyAiService;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studymate-test-'));
    prisma = new PrismaService();
    (prisma as any).dbPath = tmpDir;
    prisma.isFallbackMode = true;
    (prisma as any).initializeMockFiles();

    // Seed two accepted friends
    prisma.saveMockUsers([
      {
        id: 'user-a',
        email: 'alice@gmail.com',
        username: 'alice',
        firstName: 'Alice',
        lastName: 'Verma',
        xp: 0,
        level: 1,
        currentStreak: 0,
        longestStreak: 0,
        deletedAt: null,
      },
      {
        id: 'user-b',
        email: 'bob@gmail.com',
        username: 'bob',
        firstName: 'Bob',
        lastName: 'Rao',
        xp: 0,
        level: 1,
        currentStreak: 0,
        longestStreak: 0,
        deletedAt: null,
      },
    ]);
    prisma.saveMockProfiles([
      { id: 'p-a', userId: 'user-a', displayName: 'Alice Verma', friendCode: 'MOMENTUM-AAAA', avatarUrl: null },
      { id: 'p-b', userId: 'user-b', displayName: 'Bob Rao', friendCode: 'MOMENTUM-BBBB', avatarUrl: null },
    ]);
    prisma.saveMockFriendships([
      { id: 'f-1', senderId: 'user-a', receiverId: 'user-b', status: 'ACCEPTED' },
    ]);

    catalog = new StudyCatalogService(prisma);
    await catalog.ensureSeeded();

    statsService = new StudyStatsService(prisma);
    realAiService = new StudyAiService();

    aiMock = {
      generateQuestions: jest.fn(async (req) =>
        Array.from({ length: req.count }, (_, idx) => ({
          questionType: idx === 1 && req.questionTypes.includes('TRUE_FALSE') ? 'TRUE_FALSE' : 'MCQ',
          statement: `${req.subjectName} Sample Exam Question ${idx + 1} for ${req.topicNames[0]}`,
          options:
            idx === 1 && req.questionTypes.includes('TRUE_FALSE')
              ? ['True', 'False']
              : ['Option Alpha', 'Option Beta', 'Option Gamma', 'Option Delta'],
          correctAnswer:
            idx === 1 && req.questionTypes.includes('TRUE_FALSE') ? 'True' : 'Option Alpha',
          explanation: 'Option Alpha directly satisfies the governing principle.',
          difficulty: req.difficulty,
          subjectName: req.subjectName,
          topicName: req.topicNames[0],
        })),
      ),
      runStudyAssistant: jest.fn(),
      translateQuestionsBatch: jest.fn(async (qs, targetLanguage) =>
        qs.map((q) => ({
          id: q.id,
          statement: `[${targetLanguage}] ${q.statement}`,
          options: q.options.map((o) => `[${targetLanguage}] ${o}`),
        })),
      ),
    };

    quizService = new QuizService(
      prisma,
      catalog,
      aiMock as unknown as StudyAiService,
      statsService,
    );
    battlesService = new BattlesService(
      prisma,
      catalog,
      aiMock as unknown as StudyAiService,
      statsService,
    );
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('seeds competitive & university exams, subjects, topics, and achievements idempotently', async () => {
    const exams = await catalog.listExams('user-a');
    const names = exams.map((e: any) => e.name);
    expect(names).toContain('UPSC CSE');
    expect(names).toContain('GATE CSE');
    expect(names).toContain('JEE');
    expect(names).toContain('NEET');
    expect(names).toContain('University Semester Exams');

    const achievements = await statsService.getAchievementsForUser('user-a');
    expect(achievements.length).toBeGreaterThanOrEqual(5);
  });

  it('validates Gemini question JSON, strips fabricated PYQs & duplicates', () => {
    const seen = new Set<string>();
    const pyqFake = realAiService.validateCandidate(
      {
        questionType: 'MCQ',
        statement: 'Which article establishes the Finance Commission? (Asked in UPSC 2022)',
        options: ['Art 280', 'Art 324', 'Art 148', 'Art 356'],
        correctAnswer: 'Art 280',
        explanation: 'Article 280 establishes the Finance Commission.',
        difficulty: 'MEDIUM',
        topicName: 'Constitutional Framework & Preamble',
      },
      ['MCQ'],
      'MEDIUM',
      'Indian Polity',
      ['Constitutional Framework & Preamble'],
      seen,
    );
    expect(pyqFake).toBeNull();

    const valid = realAiService.validateCandidate(
      {
        questionType: 'MCQ',
        statement: 'Which Constitutional Article establishes the Finance Commission of India?',
        options: ['Article 280', 'Article 324', 'Article 148', 'Article 356'],
        correctAnswer: 'Article 280',
        explanation: 'Article 280 provides for a Finance Commission every five years.',
        difficulty: 'MEDIUM',
        topicName: 'Constitutional Framework & Preamble',
      },
      ['MCQ'],
      'MEDIUM',
      'Indian Polity',
      ['Constitutional Framework & Preamble'],
      seen,
    );
    expect(valid).not.toBeNull();
    expect(valid?.correctAnswer).toBe('Article 280');

    seen.add('which constitutional article establishes the finance commission of india');
    const duplicate = realAiService.validateCandidate(
      {
        questionType: 'MCQ',
        statement: 'Which Constitutional Article establishes the Finance Commission of India?',
        options: ['Article 280', 'Article 324', 'Article 148', 'Article 356'],
        correctAnswer: 'Article 280',
        explanation: 'Duplicate stem check.',
        difficulty: 'MEDIUM',
        topicName: 'Constitutional Framework & Preamble',
      },
      ['MCQ'],
      'MEDIUM',
      'Indian Polity',
      ['Constitutional Framework & Preamble'],
      seen,
    );
    expect(duplicate).toBeNull();

    // Hindi Devanagari regression check: distinct Hindi statements must NOT collapse to ""
    const hindiSeen = new Set<string>();
    const hindi1 = realAiService.validateCandidate(
      {
        questionType: 'MCQ',
        statement: 'भारत के संविधान की प्रस्तावना में कौन सा सिद्धांत निहित है?',
        options: ['धर्मनिरपेक्षता', 'राजतंत्र', 'एकाधिकार', 'सैन्य शासन'],
        correctAnswer: 'धर्मनिरपेक्षता',
        explanation: 'प्रस्तावना भारत को एक पंथनिरपेक्ष गणराज्य घोषित करती है।',
        difficulty: 'MEDIUM',
        topicName: 'Constitutional Framework & Preamble',
      },
      ['MCQ'],
      'MEDIUM',
      'Indian Polity',
      ['Constitutional Framework & Preamble'],
      hindiSeen,
    );
    expect(hindi1).not.toBeNull();
    hindiSeen.add((realAiService as any).normalizeStatement(hindi1!.statement));

    const hindi2 = realAiService.validateCandidate(
      {
        questionType: 'MCQ',
        statement: 'भारतीय संविधान में वित्त आयोग की स्थापना किस अनुच्छेद के अंतर्गत होती है?',
        options: ['अनुच्छेद 280', 'अनुच्छेद 324', 'अनुच्छेद 148', 'अनुच्छेद 356'],
        correctAnswer: 'अनुच्छेद 280',
        explanation: 'अनुच्छेद 280 के तहत राष्ट्रपति प्रत्येक पाँच वर्ष में वित्त आयोग का गठन करते हैं।',
        difficulty: 'MEDIUM',
        topicName: 'Constitutional Framework & Preamble',
      },
      ['MCQ'],
      'MEDIUM',
      'Indian Polity',
      ['Constitutional Framework & Preamble'],
      hindiSeen,
    );
    expect(hindi2).not.toBeNull();
  });

  it('hides solo answers until submit and grades XP, accuracy, weak topics, and achievements', async () => {
    const exams = await catalog.listExams('user-a');
    const gate = exams.find((e: any) => e.slug === 'gate-cse');
    const hierarchy = await catalog.getExamHierarchy(gate.id, 'user-a');
    const subject = hierarchy.subjects[0];
    const topic = subject.topics[0];

    const started = await quizService.startSoloQuiz('user-a', {
      examId: gate.id,
      subjectId: subject.id,
      topicIds: [topic.id],
      difficulty: 'MEDIUM',
      questionCount: 5,
      questionTypes: ['MCQ'],
      timePerQuestionSec: 30,
      negativeMarking: false,
    });

    expect(started.questions).toHaveLength(5);
    expect((started.questions[0] as any).correctAnswer).toBeUndefined();
    expect((started.questions[0] as any).explanation).toBeUndefined();

    const submitted = await quizService.submitSoloQuiz('user-a', started.attemptId, {
      answers: started.questions.map((q: any) => ({
        questionId: q.id,
        submittedAnswer: 'Option Alpha',
        timeSpentSec: 8,
      })),
      timeTakenSec: 40,
    });

    expect(submitted.status).toBe('COMPLETED');
    expect(submitted.correctCount).toBe(5);
    expect(submitted.accuracy).toBe(100);
    expect((submitted.questions[0] as any).correctAnswer).toBe('Option Alpha');
    expect((submitted.questions[0] as any).explanation).toContain('Option Alpha');
    expect(submitted.progression.unlockedAchievements.map((a: any) => a.code)).toEqual(
      expect.arrayContaining(['PERFECT_SCORE', 'QUIZ_INITIATE']),
    );
  });

  it('creates one shared quiz for multiplayer battles and enforces single-submission server scoring', async () => {
    const exams = await catalog.listExams('user-a');
    const upsc = exams.find((e: any) => e.slug === 'upsc-cse');
    const hierarchy = await catalog.getExamHierarchy(upsc.id, 'user-a');
    const subject = hierarchy.subjects[0];
    const topic = subject.topics[0];

    const challenge = await battlesService.createChallenge('user-a', {
      friendUserId: 'user-b',
      examId: upsc.id,
      subjectId: subject.id,
      topicIds: [topic.id],
      difficulty: 'HARD',
      questionCount: 2,
      questionTypes: ['MCQ'],
      timePerQuestionSec: 30,
      negativeMarking: false,
    });

    const accepted = await battlesService.acceptChallenge('user-b', challenge.id);
    expect(aiMock.generateQuestions).toHaveBeenCalledTimes(1);

    await battlesService.markParticipantReady('user-a', accepted.battleId);
    const startRes = await battlesService.markParticipantReady('user-b', accepted.battleId);
    expect(startRes.startedNow).toBe(true);

    const stateA = await battlesService.getBattleState('user-a', accepted.battleId);
    const stateB = await battlesService.getBattleState('user-b', accepted.battleId);
    expect(stateA.questions.map((q: any) => q.id)).toEqual(stateB.questions.map((q: any) => q.id));
    expect((stateA.questions[0] as any).correctAnswer).toBeUndefined();

    const q0 = stateA.questions[0];
    const q1 = stateA.questions[1];

    // Out-of-order question rejected
    await expect(
      battlesService.submitBattleAnswer('user-a', accepted.battleId, q1.id, 'Option Alpha'),
    ).rejects.toThrow(BadRequestException);

    // First question submissions
    const subA = await battlesService.submitBattleAnswer('user-a', accepted.battleId, q0.id, 'Option Alpha');
    expect(subA.bothAnswered).toBe(false);

    // Double submission prevented
    await expect(
      battlesService.submitBattleAnswer('user-a', accepted.battleId, q0.id, 'Option Beta'),
    ).rejects.toThrow(ConflictException);

    const subB = await battlesService.submitBattleAnswer('user-b', accepted.battleId, q0.id, 'Option Beta');
    expect(subB.bothAnswered).toBe(true);

    const adv0 = await battlesService.advanceBattleQuestion(accepted.battleId, 0);
    expect(adv0?.completed).toBe(false);
    expect(adv0?.currentQuestionIndex).toBe(1);

    // Second question submissions
    await battlesService.submitBattleAnswer('user-a', accepted.battleId, q1.id, 'Option Alpha');
    await battlesService.submitBattleAnswer('user-b', accepted.battleId, q1.id, 'Option Beta');

    const adv1 = await battlesService.advanceBattleQuestion(accepted.battleId, 1);
    expect(adv1?.completed).toBe(true);
    expect(adv1?.finalized?.winnerId).toBe('user-a');

    const finalState = await battlesService.getBattleState('user-a', accepted.battleId);
    expect(finalState.battle.status).toBe('COMPLETED');
    expect((finalState.questions[0] as any).correctAnswer).toBe('Option Alpha');
  });

  it('passes language preference to quiz generation and supports live quiz translation', async () => {
    const exams = await catalog.listExams('user-a');
    const upsc = exams.find((e: any) => e.slug === 'upsc-cse');
    const hierarchy = await catalog.getExamHierarchy(upsc.id, 'user-a');
    const subject = hierarchy.subjects[0];
    const topic = subject.topics[0];

    const started = await quizService.startSoloQuiz('user-a', {
      examId: upsc.id,
      subjectId: subject.id,
      topicIds: [topic.id],
      difficulty: 'EASY',
      questionCount: 2,
      language: 'hi',
    });
    expect(started.quiz.language).toBe('hi');
    expect(aiMock.generateQuestions).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'hi' }),
    );

    const translated = await quizService.translateQuizAttempt('user-a', started.attemptId, 'en');
    expect(translated.targetLanguage).toBe('en');
    expect(translated.items).toHaveLength(2);
    expect(aiMock.translateQuestionsBatch).toHaveBeenCalled();
  });
});
