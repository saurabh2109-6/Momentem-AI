import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  SUPPORTED_LANGUAGE_CODES,
  type AssistantMode,
  type DifficultyLevel,
  type QuestionType,
} from '../studymate.types';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCustomExamDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsIn(['COMPETITIVE', 'UNIVERSITY', 'CUSTOM'])
  category?: 'COMPETITIVE' | 'UNIVERSITY' | 'CUSTOM';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  university?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  course?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(40)
  semester?: string;

  @IsOptional()
  @IsBoolean()
  negativeMarkingDefault?: boolean;
}

export class CreateCustomSubjectDto {
  @IsString()
  @IsNotEmpty()
  examId!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  university?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  course?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(40)
  semester?: string;
}

export class CreateCustomTopicDto {
  @IsString()
  @IsNotEmpty()
  subjectId!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(240)
  description?: string;
}

export class ResolveQuizInputDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  course?: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Exam name is required' })
  @MaxLength(100)
  examName!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Subject name is required' })
  @MaxLength(100)
  subjectName!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Topic name is required' })
  @MaxLength(140)
  topicName!: string;
}

export class StartSoloQuizDto {
  @IsString()
  @IsNotEmpty()
  examId!: string;

  @IsString()
  @IsNotEmpty()
  subjectId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'Select at least one topic' })
  @ArrayMaxSize(10)
  @IsString({ each: true })
  topicIds!: string[];

  @IsIn(['EASY', 'MEDIUM', 'HARD'])
  difficulty!: DifficultyLevel;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  questionCount!: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(['MCQ', 'MULTI_SELECT', 'TRUE_FALSE', 'NUMERICAL'], { each: true })
  questionTypes?: QuestionType[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(180)
  timePerQuestionSec?: number;

  @IsOptional()
  @IsBoolean()
  progressiveMode?: boolean;

  @IsOptional()
  @IsBoolean()
  negativeMarking?: boolean;

  @IsOptional()
  @IsIn(SUPPORTED_LANGUAGE_CODES)
  language?: string;
}

export class TranslateQuizDto {
  @IsString()
  @IsNotEmpty()
  @IsIn(SUPPORTED_LANGUAGE_CODES)
  targetLanguage!: string;
}

export class QuizAnswerItemDto {
  @IsString()
  @IsNotEmpty()
  questionId!: string;

  @IsOptional()
  submittedAnswer?: unknown;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  timeSpentSec?: number;
}

export class SubmitSoloQuizDto {
  @IsArray()
  answers!: QuizAnswerItemDto[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  timeTakenSec?: number;
}

export class CreateChallengeDto {
  @IsString()
  @IsNotEmpty()
  friendUserId!: string;

  @IsString()
  @IsNotEmpty()
  examId!: string;

  @IsString()
  @IsNotEmpty()
  subjectId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  topicIds!: string[];

  @IsIn(['EASY', 'MEDIUM', 'HARD'])
  difficulty!: DifficultyLevel;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(15)
  questionCount!: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(['MCQ', 'MULTI_SELECT', 'TRUE_FALSE', 'NUMERICAL'], { each: true })
  questionTypes?: QuestionType[];

  @Type(() => Number)
  @IsInt()
  @Min(10)
  @Max(120)
  timePerQuestionSec!: number;

  @IsOptional()
  @IsBoolean()
  negativeMarking?: boolean;

  @IsOptional()
  @IsIn(SUPPORTED_LANGUAGE_CODES)
  language?: string;
}

export class StudyAssistantDto {
  @IsOptional()
  @IsIn([
    'chat',
    'explain_topic',
    'simplify_concept',
    'practice_questions',
    'short_notes',
    'explain_incorrect',
    'examples',
    'revision_plan',
  ])
  mode?: AssistantMode;

  @IsOptional()
  @IsString()
  examName?: string;

  @IsOptional()
  @IsString()
  subjectName?: string;

  @IsOptional()
  @IsString()
  topicName?: string;

  @IsOptional()
  @IsString()
  difficulty?: string;

  @IsOptional()
  @IsString()
  message?: string;

  @IsOptional()
  @IsString()
  questionStatement?: string;

  @IsOptional()
  @IsString()
  userAnswer?: string;

  @IsOptional()
  @IsString()
  correctAnswer?: string;

  @IsOptional()
  @IsIn(SUPPORTED_LANGUAGE_CODES)
  language?: string;

  @IsOptional()
  @IsArray()
  history?: Array<{ role: 'user' | 'model'; text: string }>;
}

export class ExtractAiImageDto {
  @IsString()
  @IsNotEmpty()
  dataUrl!: string;

  @IsOptional()
  @IsIn(SUPPORTED_LANGUAGE_CODES)
  language?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  promptHint?: string;
}
