import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import {
  resolveLanguageLabel,
  type AssistantMode,
  type DifficultyLevel,
  type GeneratedQuestionPayload,
  type QuestionType,
} from './studymate.types';

export interface GenerateQuestionsRequest {
  examName: string;
  subjectName: string;
  topicNames: string[];
  difficulty: DifficultyLevel;
  count: number;
  questionTypes: QuestionType[];
  language?: string;
  universityContext?: string;
  excludeStatements?: string[];
}

const TRANSLATION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          statement: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          explanation: { type: Type.STRING },
        },
        required: ['id', 'statement', 'options'],
      },
    },
  },
  required: ['items'],
};

const QUESTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          questionType: {
            type: Type.STRING,
            enum: ['MCQ', 'MULTI_SELECT', 'TRUE_FALSE', 'NUMERICAL'],
          },
          statement: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          correctAnswer: {
            type: Type.STRING,
            description:
              'For MCQ or TRUE_FALSE: exact matching option string. For MULTI_SELECT: JSON array string or pipe-separated exact option strings. For NUMERICAL: exact numeric value string.',
          },
          correctAnswersList: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Required when questionType is MULTI_SELECT: exact option strings.',
          },
          explanation: { type: Type.STRING },
          difficulty: {
            type: Type.STRING,
            enum: ['EASY', 'MEDIUM', 'HARD'],
          },
          subjectName: { type: Type.STRING },
          topicName: { type: Type.STRING },
        },
        required: [
          'questionType',
          'statement',
          'options',
          'correctAnswer',
          'explanation',
          'difficulty',
          'subjectName',
          'topicName',
        ],
      },
    },
  },
  required: ['questions'],
};

@Injectable()
export class StudyAiService {
  private readonly logger = new Logger(StudyAiService.name);
  private client: GoogleGenAI | null = null;
  private cachedKey: string | undefined;

  private readEnvVar(name: string): string {
    const direct = process.env[name]?.trim();
    if (direct) return direct;

    const candidates = [
      path.join(process.cwd(), '.env'),
      path.join(process.cwd(), 'backend', '.env'),
    ];
    for (const filePath of candidates) {
      if (!fs.existsSync(filePath)) continue;
      try {
        const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
        for (const line of lines) {
          const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
          if (match && match[1] === name) {
            const val = match[2].trim().replace(/^["']|["']$/g, '').trim();
            if (val) return val;
          }
        }
      } catch {
        // ignore read error
      }
    }
    return '';
  }

  private getClient(): { ai: GoogleGenAI; model: string; models: string[] } {
    const apiKey = this.readEnvVar('GEMINI_API_KEY');
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'AI service is not configured on the backend server right now. Please try again later.',
      );
    }

    if (!this.client || this.cachedKey !== apiKey) {
      this.client = new GoogleGenAI({ apiKey });
      this.cachedKey = apiKey;
    }

    const primary = this.readEnvVar('GEMINI_MODEL');
    const customFallbacks = this.readEnvVar('GEMINI_FALLBACK_MODELS')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // Prioritize benchmarked fast 200 OK models (1.2s–1.9s) first so AI Tutor feels snappy
    const fastDefaults = [
      'gemini-flash-lite-latest',
      'gemini-3.1-flash-lite',
      'gemini-3-flash-preview',
      'gemini-3.5-flash-lite',
      'gemini-3.6-flash',
    ];
    const models = Array.from(new Set([...fastDefaults, ...(primary ? [primary] : []), ...customFallbacks]));
    return { ai: this.client, model: models[0], models };
  }

  private isRetryableModelError(err: any): boolean {
    const status = Number(err?.status || err?.code || 0);
    const msg = String(err?.message || err || '');
    return (
      status === 503 ||
      status === 429 ||
      status === 500 ||
      status === 504 ||
      status === 404 ||
      /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand|NOT_FOUND|fetch failed|ECONNRESET|ETIMEDOUT|DEADLINE_EXCEEDED/i.test(
        msg,
      )
    );
  }

  private async generateWithFallback(
    ai: GoogleGenAI,
    models: string[],
    contents: any,
    config: Record<string, any>,
    label: string,
    perModelTimeoutMs = 12000,
  ): Promise<{ text: string; modelUsed: string }> {
    let lastError: any = null;
    for (let i = 0; i < models.length; i++) {
      const candidateModel = models[i];
      try {
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`ETIMEDOUT after ${perModelTimeoutMs}ms on ${candidateModel}`)),
            perModelTimeoutMs,
          ),
        );
        const response = await Promise.race([
          ai.models.generateContent({
            model: candidateModel,
            contents,
            config,
          }),
          timeoutPromise,
        ]);
        const text = response.text?.trim();
        if (!text) {
          throw new Error(`Empty response from ${candidateModel}`);
        }
        if (i > 0) {
          this.logger.warn(`${label}: succeeded via fallback model "${candidateModel}"`);
        }
        return { text, modelUsed: candidateModel };
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || err || 'Unknown error');
        const retryable = this.isRetryableModelError(err);
        if (retryable && i < models.length - 1) {
          this.logger.warn(
            `${label}: model "${candidateModel}" unavailable (${msg.slice(0, 140)}). Falling back to "${models[i + 1]}".`,
          );
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        this.logger.error(`${label} failed on "${candidateModel}": ${msg}`);
        if (!retryable) break;
      }
    }
    throw lastError || new Error(`${label} failed across all configured models`);
  }

  /**
   * Generates validated, exam-authentic, deduplicated questions via Google Gen AI SDK.
   * Automatically validates structured JSON and regenerates invalid/duplicate items.
   */
  async generateQuestions(
    req: GenerateQuestionsRequest,
  ): Promise<GeneratedQuestionPayload[]> {
    const { ai, models } = this.getClient();
    const accepted: GeneratedQuestionPayload[] = [];
    const seenStatements = new Set<string>(
      (req.excludeStatements || []).map((s) => this.normalizeStatement(s)),
    );

    const allowedTypes = req.questionTypes.length > 0 ? req.questionTypes : (['MCQ'] as QuestionType[]);
    const maxRounds = 4;

    for (let round = 0; round < maxRounds && accepted.length < req.count; round++) {
      const remaining = req.count - accepted.length;
      // Request a small buffer even on round 0 so Hindi/strict validation succeeds in ONE call
      const askCount = Math.min(remaining + 2, 20);
      const excludeList = Array.from(seenStatements).slice(-25);

      const prompt = this.buildQuestionGenerationPrompt({
        ...req,
        count: askCount,
        questionTypes: allowedTypes,
        excludeList,
      });

      let parsedQuestions: any[] = [];
      try {
        const { text } = await this.generateWithFallback(
          ai,
          models,
          prompt,
          {
            systemInstruction:
              'You are Momentum AI, a senior competitive exam paper setter. Generate original, rigorous, unambiguous exam questions in strict JSON matching the schema. NEVER fabricate previous-year exam labels (do not write "Asked in UPSC 2022" or "Official PYQ"). Always give four mutually distinct plausible options for MCQ and MULTI_SELECT, and ensure exactly one unambiguous correct answer for MCQ/TRUE_FALSE/NUMERICAL.',
            responseMimeType: 'application/json',
            responseSchema: QUESTION_RESPONSE_SCHEMA,
            temperature: 0.45,
          },
          `Gemini question generation (round ${round + 1})`,
        );
        const rawJson = JSON.parse(text);
        parsedQuestions = Array.isArray(rawJson?.questions) ? rawJson.questions : [];
      } catch (err: any) {
        const msg = String(err?.message || err || 'Unknown error');
        const transient =
          round < maxRounds - 1 && this.isRetryableModelError(err);
        this.logger.error(`Gemini generation attempt ${round + 1} failed: ${msg}`);
        if (transient) {
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        if (round === maxRounds - 1 && accepted.length === 0) {
          throw new ServiceUnavailableException(
            'Could not generate questions right now. Please try again in a moment.',
          );
        }
        continue;
      }

      for (const candidate of parsedQuestions) {
        if (accepted.length >= req.count) break;
        const validated = this.validateCandidate(
          candidate,
          allowedTypes,
          req.difficulty,
          req.subjectName,
          req.topicNames,
          seenStatements,
        );
        if (validated) {
          seenStatements.add(this.normalizeStatement(validated.statement));
          accepted.push(validated);
        }
      }
    }

    if (accepted.length < req.count) {
      throw new ServiceUnavailableException(
        `Could only prepare ${accepted.length} of ${req.count} questions. Please try again or broaden the topic.`,
      );
    }

    return accepted;
  }

  /**
   * Validates a single Gemini JSON question object. Returns null if ambiguous, invalid,
   * duplicate, or falsely labeled as an official PYQ.
   */
  validateCandidate(
    raw: any,
    allowedTypes: QuestionType[],
    targetDifficulty: DifficultyLevel,
    fallbackSubject: string,
    topicNames: string[],
    seenStatements: Set<string>,
  ): GeneratedQuestionPayload | null {
    if (!raw || typeof raw !== 'object') return null;

    const statement = String(raw.statement ?? '').normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (statement.length < 8) return null;

    const lowerStmt = statement.toLowerCase();
    // Prevent fabricating PYQ attribution
    if (
      /\b(official\s*pyq|previous\s*year\s*question|asked\s+in\s+(upsc|gate|jee|neet|ssc)\s*\d{4})\b/i.test(
        lowerStmt,
      )
    ) {
      return null;
    }

    const normStmt = this.normalizeStatement(statement);
    if (seenStatements.has(normStmt)) return null;

    let qType = String(raw.questionType ?? 'MCQ').toUpperCase() as QuestionType;
    if (!allowedTypes.includes(qType)) {
      qType = allowedTypes[0];
    }

    const explanation = String(raw.explanation ?? '').normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    if (explanation.length < 8) return null;

    const rawOptions: string[] = Array.isArray(raw.options)
      ? raw.options
          .map((o: unknown) =>
            String(o ?? '')
              .normalize('NFC')
              .replace(/[\u200B-\u200D\uFEFF]/g, '')
              .trim(),
          )
          .filter(Boolean)
      : [];

    const dedupeOptions = (list: string[]): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const item of list) {
        const key = this.normalizeAnswerKey(item);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(item);
      }
      return out;
    };

    let options: string[] = [];
    let correctAnswer: string | string[];

    if (qType === 'TRUE_FALSE') {
      options = ['True', 'False'];
      const ans = this.normalizeAnswerKey(String(raw.correctAnswer ?? ''));
      if (ans === 'true' || ans === 't' || ans === 'सत्य' || ans === 'सही' || ans === 'हाँ') {
        correctAnswer = 'True';
      } else if (ans === 'false' || ans === 'f' || ans === 'असत्य' || ans === 'गलत' || ans === 'नहीं') {
        correctAnswer = 'False';
      } else {
        return null;
      }
    } else if (qType === 'NUMERICAL') {
      options = [];
      const numericRaw = String(raw.correctAnswer ?? '').trim();
      const parsed = Number(numericRaw);
      if (!numericRaw || !Number.isFinite(parsed)) {
        return null;
      }
      correctAnswer = String(parsed);
    } else if (qType === 'MULTI_SELECT') {
      const uniqueOptions = dedupeOptions(rawOptions);
      if (uniqueOptions.length < 4) return null;
      options = uniqueOptions.slice(0, 4);

      const candidateList: string[] = Array.isArray(raw.correctAnswersList)
        ? raw.correctAnswersList.map((v: unknown) => String(v ?? '').trim())
        : String(raw.correctAnswer ?? '')
            .split(/\||,(?![^(]*\))/)
            .map((v) => v.trim());

      const matched = Array.from(
        new Set(
          candidateList
            .map((ans) => {
              const target = this.normalizeAnswerKey(ans);
              return (
                options.find((opt) => this.normalizeAnswerKey(opt) === target) ||
                this.matchOptionLetterFallback(ans, options)
              );
            })
            .filter((x): x is string => Boolean(x)),
        ),
      );
      if (matched.length === 0) return null;
      correctAnswer = matched;
    } else {
      // Standard single-answer MCQ (Unicode NFC & Devanagari-safe matching)
      const uniqueOptions = dedupeOptions(rawOptions);
      if (uniqueOptions.length < 4) return null;
      options = uniqueOptions.slice(0, 4);
      const ansStr = String(raw.correctAnswer ?? '').trim();
      const ansKey = this.normalizeAnswerKey(ansStr);
      const exactMatch =
        options.find((opt) => this.normalizeAnswerKey(opt) === ansKey) ||
        options.find((opt) => {
          const optKey = this.normalizeAnswerKey(opt);
          return Boolean(ansKey && optKey && (optKey.includes(ansKey) || ansKey.includes(optKey)));
        }) ||
        this.matchOptionLetterFallback(ansStr, options);
      if (!exactMatch) return null;
      correctAnswer = exactMatch;
    }

    const difficultyRaw = String(raw.difficulty ?? targetDifficulty).toUpperCase();
    const difficulty: DifficultyLevel =
      difficultyRaw === 'EASY' || difficultyRaw === 'MEDIUM' || difficultyRaw === 'HARD'
        ? difficultyRaw
        : targetDifficulty;

    const chosenTopic =
      topicNames.find(
        (t) => t.toLowerCase() === String(raw.topicName ?? '').trim().toLowerCase(),
      ) ||
      String(raw.topicName ?? '').trim() ||
      topicNames[0] ||
      fallbackSubject;

    return {
      questionType: qType,
      statement,
      options,
      correctAnswer,
      explanation,
      difficulty,
      subjectName: fallbackSubject,
      topicName: chosenTopic,
    };
  }

  /**
   * Powers the Gemini StudyMate AI Tutor assistant across 8 structured learning workflows.
   */
  async runStudyAssistant(params: {
    mode: AssistantMode;
    examName?: string;
    subjectName?: string;
    topicName?: string;
    difficulty?: string;
    language?: string;
    message?: string;
    questionStatement?: string;
    userAnswer?: string;
    correctAnswer?: string;
    weakTopics?: string[];
    extractedImageContext?: string | null;
    history?: Array<{ role: 'user' | 'model'; text: string }>;
  }): Promise<{ reply: string; model: string }> {
    const { ai, models } = this.getClient();
    const languageLabel = resolveLanguageLabel(params.language);

    const contextSummary = [
      params.examName ? `Target Exam: ${params.examName}` : null,
      params.subjectName ? `Subject: ${params.subjectName}` : null,
      params.topicName ? `Topic: ${params.topicName}` : null,
      params.difficulty ? `Target Difficulty: ${params.difficulty}` : null,
      `Response Language: ${languageLabel}`,
      params.weakTopics?.length
        ? `Recent Weak Topics Needing Focus: ${params.weakTopics.join(', ')}`
        : null,
    ]
      .filter(Boolean)
      .join(' | ');

    const imageCtxBlock = params.extractedImageContext?.trim()
      ? `\n\n[ACTIVE UPLOADED STUDY IMAGE CONTEXT — rely strictly on what is visible here and never invent missing text]\n${params.extractedImageContext.trim().slice(0, 6000)}\n[/ACTIVE UPLOADED STUDY IMAGE CONTEXT]`
      : '';

    const userPrompt = this.buildAssistantPrompt(params);
    // Keep only the last 4 compact turns so Gemini responds rapidly
    const contents = [
      ...(params.history || []).slice(-4).map((turn) => ({
        role: turn.role,
        parts: [{ text: (turn.text || '').slice(0, 500) }],
      })),
      { role: 'user' as const, parts: [{ text: userPrompt }] },
    ];

    try {
      const { text: reply, modelUsed } = await this.generateWithFallback(
        ai,
        models,
        contents,
        {
          systemInstruction: `You are Momentum AI, a sharp exam tutor. Context: ${contextSummary || 'General Study'}. Reply in ${languageLabel} (keep technical terms accurate). Be direct, concise, structured with clean bullet points, skip filler intros, and never invent official past exam claims. If an image context is attached, solve/explain using strictly what is present and flag unclear details.${imageCtxBlock}`,
          temperature: 0.45,
          maxOutputTokens: params.mode === 'revision_plan' ? 1400 : 1100,
        },
        'Gemini study assistant',
        12000,
      );

      return { reply, model: modelUsed };
    } catch (err: any) {
      this.logger.error(`Gemini study assistant failed across fallbacks: ${err?.message}`);
      throw new ServiceUnavailableException(
        'AI Tutor is experiencing heavy demand right now. Please tap Retry in a few seconds.',
      );
    }
  }

  /**
   * Multimodal OCR & structured extraction for textbook pages, handwritten notes,
   * math equations, diagrams, and question screenshots via Gemini vision.
   */
  async extractImageContent(params: {
    dataUrl: string;
    language?: string;
    promptHint?: string;
  }): Promise<{ extractedText: string; summary: string; model: string }> {
    const match = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(
      (params.dataUrl || '').trim(),
    );
    if (!match) {
      throw new ServiceUnavailableException('Invalid image format for AI extraction.');
    }
    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const base64Data = match[2];
    const { ai, models } = this.getClient();
    const languageLabel = resolveLanguageLabel(params.language);

    const prompt = `Carefully inspect this study image (printed textbook page, handwritten notes, math equation, diagram, flowchart, table, or exam question screenshot).
Extract ALL visible content faithfully into clean structured markdown:
1. **Summary** (1 concise line describing what the image shows).
2. **Extracted Text & Questions** (transcribe verbatim; preserve numbering, options A/B/C/D, math formulas in clean notation, and tables).
3. **Diagrams / Visual Elements** (briefly describe labeled parts, arrows, axes, or relationships visible — ONLY what is visibly drawn).
4. **Unclear Regions** (explicitly note any blurry/cropped/illegible word or symbol; NEVER invent missing information).
Respond primarily in ${languageLabel} while preserving original question text/equations verbatim.${params.promptHint ? `\nStudent focus note: ${params.promptHint}` : ''}`;

    const { text, modelUsed } = await this.generateWithFallback(
      ai,
      models,
      [
        {
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: base64Data } },
          ],
        },
      ],
      {
        temperature: 0.15,
        maxOutputTokens: 1600,
      },
      'Gemini image extraction',
      18000,
    );

    const firstLine = text.split('\n').find((l) => l.trim().length > 10) || 'Image content extracted';
    return {
      extractedText: text,
      summary: firstLine.replace(/^#+\s*|\*\*|Summary:\s*/gi, '').trim().slice(0, 140),
      model: modelUsed,
    };
  }

  /**
   * Translates displayed quiz question stems, options (preserving exact order for server grading),
   * and optional completed explanations into the student's chosen language via Gemini.
   */
  async translateQuestionsBatch(
    questions: Array<{
      id: string;
      questionType: string;
      statement: string;
      options: string[];
      explanation?: string;
    }>,
    targetLanguage: string,
    includeExplanations: boolean,
  ): Promise<
    Array<{
      id: string;
      statement: string;
      options: string[];
      explanation?: string;
    }>
  > {
    const { ai, models } = this.getClient();
    const languageLabel = resolveLanguageLabel(targetLanguage);
    const payload = questions.map((q) => ({
      id: q.id,
      questionType: q.questionType,
      statement: q.statement,
      options: q.questionType === 'TRUE_FALSE' ? [] : q.options,
      ...(includeExplanations && q.explanation ? { explanation: q.explanation } : {}),
    }));

    try {
      const { text } = await this.generateWithFallback(
        ai,
        models,
        `Translate the following quiz questions into ${languageLabel}. Preserve the exact "id" values, keep the "options" array in the exact same count and index order as provided (leaving empty array if empty), preserve mathematical symbols/numbers accurately, and translate "explanation" when present:\n${JSON.stringify(payload)}`,
        {
          systemInstruction: `You are a precision academic translator. Translate exam questions cleanly into ${languageLabel}. Return valid JSON matching the schema without changing any question meaning or option ordering.`,
          responseMimeType: 'application/json',
          responseSchema: TRANSLATION_RESPONSE_SCHEMA,
          temperature: 0.2,
        },
        'Gemini question translation',
      );

      const parsed = JSON.parse(text);
      const items: Array<{ id: string; statement: string; options: string[]; explanation?: string }> =
        Array.isArray(parsed?.items) ? parsed.items : [];
      const byId = new Map(items.map((item) => [item.id, item]));

      return questions.map((orig) => {
        const translated = byId.get(orig.id);
        if (!translated) {
          return {
            id: orig.id,
            statement: orig.statement,
            options: orig.options,
            ...(includeExplanations ? { explanation: orig.explanation } : {}),
          };
        }
        const safeOptions =
          orig.questionType === 'TRUE_FALSE' ||
          !Array.isArray(translated.options) ||
          translated.options.length !== orig.options.length
            ? orig.options
            : translated.options;

        return {
          id: orig.id,
          statement: translated.statement?.trim() || orig.statement,
          options: safeOptions,
          ...(includeExplanations
            ? { explanation: translated.explanation?.trim() || orig.explanation }
            : {}),
        };
      });
    } catch (err: any) {
      const msg = String(err?.message || err || 'Unknown error');
      const causeCode = err?.cause?.code ? String(err.cause.code) : '';
      const detail =
        causeCode === 'ENOTFOUND' || (/fetch failed/i.test(msg) && !causeCode)
          ? 'Cannot reach the AI service right now. Please check your internet connection.'
          : causeCode
            ? `${msg} (${causeCode})`
            : msg;
      this.logger.error(`Gemini question translation failed: ${detail}`);
      throw new ServiceUnavailableException(
        `Could not translate questions into ${languageLabel}: ${detail}`,
      );
    }
  }

  /**
   * Unicode-safe statement normalization (preserves Hindi/Devanagari letters & combining matras,
   * preventing non-English questions from collapsing to "" and getting rejected as duplicates).
   */
  private normalizeStatement(text: string): string {
    return text
      .normalize('NFC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '')
      .trim();
  }

  private normalizeAnswerKey(text: string): string {
    return text
      .normalize('NFC')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/^\s*(?:\(?[A-Da-d1-4क-घ]\)?[.)\-:]\s*)/, '')
      .replace(/[।.,;:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  private matchOptionLetterFallback(ans: string, options: string[]): string | null {
    const cleaned = ans.normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
    const letterMatch = cleaned.match(/^(?:option\s*|विकल्प\s*)?\(?([A-Da-d1-4क-घ])\)?[.)]?$/i);
    if (!letterMatch) return null;
    const ch = letterMatch[1].toUpperCase();
    const map: Record<string, number> = {
      A: 0, B: 1, C: 2, D: 3,
      '1': 0, '2': 1, '3': 2, '4': 3,
      'क': 0, 'ख': 1, 'ग': 2, 'घ': 3,
    };
    const idx = map[ch];
    return idx !== undefined ? (options[idx] ?? null) : null;
  }

  private buildQuestionGenerationPrompt(
    params: GenerateQuestionsRequest & { excludeList: string[] },
  ): string {
    const difficultyGuide: Record<DifficultyLevel, string> = {
      EASY: 'Basic conceptual clarity, direct factual accuracy, straightforward single-step applications.',
      MEDIUM:
        'Conceptual application, analytical reasoning across 1-2 concepts, realistic competitive prelims/mid-level standard.',
      HARD: 'Advanced multi-concept synthesis, subtle elimination traps, deep analytical / numerical rigor at top competitive exam level.',
    };

    const distribution = params.questionTypes.join(', ');
    const languageLabel = resolveLanguageLabel(params.language);
    const excludeBlock =
      params.excludeList.length > 0
        ? `\nAvoid duplicating or paraphrasing any of these existing question stems:\n- ${params.excludeList.join('\n- ')}`
        : '';

    return `Generate exactly ${params.count} original exam questions as JSON.
Examination: ${params.examName}${params.universityContext ? ` (${params.universityContext})` : ''}
Subject: ${params.subjectName}
Selected Topic(s): ${params.topicNames.join(', ')}
Difficulty Level: ${params.difficulty} (${difficultyGuide[params.difficulty]})
Allowed Question Types: ${distribution}
Output Language: ${languageLabel}

Strict rules:
1. Write every question statement, MCQ/MULTI_SELECT option, and pedagogical explanation clearly in ${languageLabel} (keeping standard scientific/mathematical notation accurate).
2. Every MCQ and MULTI_SELECT question MUST have exactly 4 distinct plausible options.
3. Never put option labels like "A)" or "क)" inside the option strings; put the EXACT character-for-character matching option text (Unicode NFC) in both options and correctAnswer (and correctAnswersList for MULTI_SELECT).
4. For TRUE_FALSE, keep options strictly as ["True", "False"] and correctAnswer as "True" or "False".
5. For NUMERICAL, set options to [] and correctAnswer to an exact clean number string (e.g. "42" or "3.14").
6. Set subjectName to "${params.subjectName}" and topicName to whichever selected topic the question tests.
7. Do NOT fabricate PYQ tags or claim a question appeared in a past official exam.${excludeBlock}`;
  }

  private buildAssistantPrompt(params: {
    mode: AssistantMode;
    examName?: string;
    subjectName?: string;
    topicName?: string;
    difficulty?: string;
    message?: string;
    questionStatement?: string;
    userAnswer?: string;
    correctAnswer?: string;
    weakTopics?: string[];
  }): string {
    const scope = `${params.examName || 'Competitive Exam'} — ${params.subjectName || 'General Subject'}${params.topicName ? ` — Topic: ${params.topicName}` : ''}`;

    switch (params.mode) {
      case 'explain_topic':
        return `Give a structured, high-yield conceptual explanation of "${params.topicName || params.message || params.subjectName}" tailored for ${scope}. Include core definitions, mental models, exam traps, and key takeaways.`;
      case 'simplify_concept':
        return `Break down "${params.topicName || params.message || params.subjectName}" into simple intuitive intuition first ("Explain like I'm learning it fresh"), using analogies and step-by-step reasoning relevant to ${scope}.`;
      case 'practice_questions':
        return `Provide 3 original exam-style practice questions (difficulty: ${params.difficulty || 'MEDIUM'}) for ${scope}${params.message ? ` focusing on ${params.message}` : ''}. Put all questions first, then include a collapsible/separated Answer Key & Detailed Explanations section at the bottom.`;
      case 'short_notes':
        return `Create crisp one-page rapid-revision short notes (formulas, key rules, comparisons, mnemonics, high-frequency pitfalls) for ${scope}${params.message ? `: ${params.message}` : ''}.`;
      case 'explain_incorrect':
        return `Help me understand why my answer was wrong and how to solve it reliably:
Context: ${scope}
Question: ${params.questionStatement || params.message || 'Not specified'}
My Submitted Answer: ${params.userAnswer || 'Not specified'}
Correct Answer: ${params.correctAnswer || 'Not specified'}
Explain the exact conceptual gap, step-by-step derivation, and how to avoid this mistake under exam time pressure.`;
      case 'examples':
        return `Provide 3 concrete worked examples with step-by-step solutions demonstrating "${params.topicName || params.message || params.subjectName}" for ${scope}.`;
      case 'revision_plan':
        return `Build an actionable 7-day revision plan for ${scope}${params.weakTopics?.length ? `, prioritizing weak topics: ${params.weakTopics.join(', ')}` : ''}${params.message ? `. Extra goal: ${params.message}` : ''}. Include daily topic focus, active recall quizzes, and spaced repetition checkpoints.`;
      case 'chat':
      default:
        return params.message || `Summarize the top exam priorities for ${scope}.`;
    }
  }
}
