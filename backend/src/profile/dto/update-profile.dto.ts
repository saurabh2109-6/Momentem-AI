import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

export class UpdateProfileDto {
  @IsString()
  @IsOptional()
  displayName?: string;

  @IsString()
  @IsOptional()
  @MinLength(3, { message: 'Username must be at least 3 characters' })
  @Matches(/^[a-zA-Z0-9_]+$/, {
    message: 'Username can only contain alphanumeric characters and underscores',
  })
  username?: string;

  @IsString()
  @IsOptional()
  avatarUrl?: string;

  @IsString()
  @IsOptional()
  @Length(0, 160, { message: 'Bio must be under 160 characters' })
  bio?: string;

  @IsString()
  @IsOptional()
  timezone?: string;

  @IsString()
  @IsOptional()
  country?: string;

  @IsBoolean()
  @IsOptional()
  isPublic?: boolean;

  @IsString()
  @IsOptional()
  statusEmoji?: string;

  @IsString()
  @IsOptional()
  statusText?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  selectedExams?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  selectedSubjects?: string[];

  @IsOptional()
  @IsIn(['EASY', 'MEDIUM', 'HARD'])
  preferredDifficulty?: 'EASY' | 'MEDIUM' | 'HARD';

  @IsBoolean()
  @IsOptional()
  progressiveMode?: boolean;

  @IsBoolean()
  @IsOptional()
  negativeMarking?: boolean;

  @IsBoolean()
  @IsOptional()
  soundEnabled?: boolean;

  @IsString()
  @IsOptional()
  @IsIn(['en', 'hi', 'hinglish', 'bn', 'ta', 'te', 'mr', 'es', 'fr'])
  preferredLanguage?: string;
}
