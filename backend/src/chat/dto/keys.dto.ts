import { IsString, IsNotEmpty, IsOptional, IsArray, IsBoolean, IsIn, IsInt, MaxLength, Min, Max } from 'class-validator';

export class RegisterKeysDto {
  @IsString()
  @IsNotEmpty()
  identityPublicKey!: string;

  @IsString()
  @IsNotEmpty()
  signedPreKey!: string;

  @IsString()
  @IsNotEmpty()
  preKeySignature!: string;

  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty()
  oneTimePreKeys!: string[];
}

export class CreateRoomDto {
  @IsString()
  @IsOptional()
  recipientId?: string; // For 1-on-1 DM

  @IsString()
  @IsOptional()
  name?: string; // For group chats

  @IsBoolean()
  @IsOptional()
  isGroup?: boolean;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  participantIds?: string[]; // For group chats
}

export class SendMessageDto {
  @IsString()
  @IsNotEmpty()
  encryptedBody!: string;

  @IsString()
  @IsNotEmpty()
  nonce!: string; // IV for AES-GCM

  @IsBoolean()
  @IsOptional()
  isMedia?: boolean;

  @IsString()
  @IsOptional()
  mediaUrl?: string;

  @IsOptional()
  @IsIn(['image', 'file', 'audio'])
  mediaType?: 'image' | 'file' | 'audio';

  @IsOptional()
  @IsString()
  @MaxLength(160)
  fileName?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5_000_000)
  fileSize?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  audioDurationSec?: number;

  @IsBoolean()
  @IsOptional()
  isViewOnce?: boolean;

  @IsOptional()
  @IsString()
  replyToId?: string;
}

export class EditMessageDto {
  @IsString()
  @IsNotEmpty()
  encryptedBody!: string;

  @IsString()
  @IsNotEmpty()
  nonce!: string;
}

export class ReactMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  emoji!: string;
}
