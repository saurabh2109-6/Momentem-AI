import { Injectable, NotFoundException, ForbiddenException, BadRequestException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BattlesGateway } from '../studymate/battles.gateway';
import { RedisService } from '../redis/redis.service';
import { RegisterKeysDto, CreateRoomDto, SendMessageDto } from './dto/keys.dto';
import * as crypto from 'crypto';

export interface CallSignalPayload {
  id: string;
  callId: string;
  fromUserId: string;
  fromName: string;
  fromAvatarUrl?: string | null;
  toUserId: string;
  type: 'offer' | 'answer' | 'ice' | 'reject' | 'hangup';
  mode: 'audio' | 'video';
  sdp?: any;
  candidate?: any;
  candidates?: any[];
  renegotiate?: boolean;
  createdAt: string;
}

const DEFAULT_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

@Injectable()
export class ChatService {
  constructor(
    private prisma: PrismaService,
    @Optional() private battlesGateway?: BattlesGateway,
    @Optional() private redis?: RedisService,
  ) {}

  /**
   * Registers or updates a user's E2EE cryptographic public keys.
   */
  async registerKeys(userId: string, dto: RegisterKeysDto) {
    const oneTimePreKeysJson = JSON.stringify(dto.oneTimePreKeys);

    if (this.prisma.isFallbackMode) {
      const keys = this.prisma.getMockSecurityKeys();
      const index = keys.findIndex((k) => k.userId === userId);
      const keyRecord = {
        userId,
        identityPublicKey: dto.identityPublicKey,
        signedPreKey: dto.signedPreKey,
        preKeySignature: dto.preKeySignature,
        oneTimePreKeys: oneTimePreKeysJson,
        updatedAt: new Date().toISOString(),
      };

      if (index > -1) keys[index] = keyRecord;
      else keys.push(keyRecord);

      this.prisma.saveMockSecurityKeys(keys);
      return { message: 'Cryptographic security keys registered successfully' };
    }

    await this.prisma.$executeRawUnsafe(
      `INSERT INTO "SecurityKey" ("userId", "identityPublicKey", "signedPreKey", "preKeySignature", "oneTimePreKeys", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT ("userId") DO UPDATE SET
         "identityPublicKey" = EXCLUDED."identityPublicKey",
         "signedPreKey" = EXCLUDED."signedPreKey",
         "preKeySignature" = EXCLUDED."preKeySignature",
         "oneTimePreKeys" = EXCLUDED."oneTimePreKeys",
         "updatedAt" = NOW()`,
      userId,
      dto.identityPublicKey,
      dto.signedPreKey,
      dto.preKeySignature,
      oneTimePreKeysJson,
    );

    return { message: 'Cryptographic security keys registered successfully' };
  }

  /**
   * Fetches the key bundle of a recipient. Consumes one one-time prekey.
   */
  async getKeyBundle(recipientId: string) {
    if (this.prisma.isFallbackMode) {
      const keys = this.prisma.getMockSecurityKeys();
      const keyBundle = keys.find((k) => k.userId === recipientId);
      if (!keyBundle) {
        throw new NotFoundException('Security keys not registered for this recipient');
      }

      const oneTimePreKeys = JSON.parse(keyBundle.oneTimePreKeys || '[]');
      if (oneTimePreKeys.length === 0) {
        throw new BadRequestException('No one-time prekeys left for this recipient');
      }

      const poppedKey = oneTimePreKeys.shift();
      keyBundle.oneTimePreKeys = JSON.stringify(oneTimePreKeys);
      keyBundle.updatedAt = new Date().toISOString();
      this.prisma.saveMockSecurityKeys(keys);

      return {
        userId: recipientId,
        identityPublicKey: keyBundle.identityPublicKey,
        signedPreKey: keyBundle.signedPreKey,
        preKeySignature: keyBundle.preKeySignature,
        oneTimePreKey: poppedKey,
      };
    }

    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT "userId", "identityPublicKey", "signedPreKey", "preKeySignature", "oneTimePreKeys" FROM "SecurityKey" WHERE "userId" = $1 LIMIT 1',
      recipientId,
    );
    const keyBundle = rows?.[0];
    if (!keyBundle) {
      throw new NotFoundException('Security keys not registered for this recipient');
    }

    const oneTimePreKeys = JSON.parse(keyBundle.oneTimePreKeys || '[]');
    if (oneTimePreKeys.length === 0) {
      throw new BadRequestException('No one-time prekeys left for this recipient');
    }

    const poppedKey = oneTimePreKeys.shift();
    await this.prisma.$executeRawUnsafe(
      'UPDATE "SecurityKey" SET "oneTimePreKeys" = $1, "updatedAt" = NOW() WHERE "userId" = $2',
      JSON.stringify(oneTimePreKeys),
      recipientId,
    );

    return {
      userId: recipientId,
      identityPublicKey: keyBundle.identityPublicKey,
      signedPreKey: keyBundle.signedPreKey,
      preKeySignature: keyBundle.preKeySignature,
      oneTimePreKey: poppedKey,
    };
  }

  private parseRoomRow(row: any) {
    return {
      id: row.id,
      isGroup: Boolean(row.isGroup),
      name: row.name ?? null,
      participants: typeof row.participants === 'string' ? JSON.parse(row.participants) : row.participants || [],
      lastMessage: typeof row.lastMessage === 'string' ? JSON.parse(row.lastMessage) : row.lastMessage ?? null,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
    };
  }

  /**
   * Creates a DM or group chat room.
   */
  async createRoom(userId: string, dto: CreateRoomDto) {
    if (!dto.isGroup && !dto.recipientId) {
      throw new BadRequestException('Recipient ID is required for a DM');
    }

    if (this.prisma.isFallbackMode) {
      const rooms = this.prisma.getMockChatRooms();

      if (!dto.isGroup) {
        const existingRoom = rooms.find(
          (r) =>
            r.isGroup === false &&
            r.participants.includes(userId) &&
            r.participants.includes(dto.recipientId),
        );
        if (existingRoom) return existingRoom;

        const newRoom = {
          id: crypto.randomUUID(),
          isGroup: false,
          name: null,
          participants: [userId, dto.recipientId],
          lastMessage: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        rooms.push(newRoom);
        this.prisma.saveMockChatRooms(rooms);
        return newRoom;
      }

      const participantIds = [...(dto.participantIds || [])];
      if (!participantIds.includes(userId)) participantIds.push(userId);

      const newRoom = {
        id: crypto.randomUUID(),
        isGroup: true,
        name: dto.name || 'Group Chat',
        participants: participantIds,
        lastMessage: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      rooms.push(newRoom);
      this.prisma.saveMockChatRooms(rooms);
      return newRoom;
    }

    const allRows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT "id", "isGroup", "name", "participants", "lastMessage", "createdAt", "updatedAt" FROM "ChatRoom"',
    );
    const rooms = allRows.map((r) => this.parseRoomRow(r));

    if (!dto.isGroup) {
      const existingRoom = rooms.find(
        (r) =>
          !r.isGroup &&
          r.participants.includes(userId) &&
          r.participants.includes(dto.recipientId),
      );
      if (existingRoom) return existingRoom;
    }

    const id = crypto.randomUUID();
    const isGroup = Boolean(dto.isGroup);
    const name = isGroup ? dto.name || 'Group Chat' : null;
    const participants = isGroup
      ? Array.from(new Set([...(dto.participantIds || []), userId]))
      : [userId, dto.recipientId];

    const now = new Date();
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO "ChatRoom" ("id", "isGroup", "name", "participants", "lastMessage", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, NULL, $5, $5)`,
      id,
      isGroup,
      name,
      JSON.stringify(participants),
      now,
    );

    return {
      id,
      isGroup,
      name,
      participants,
      lastMessage: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
  }

  /**
   * Lists all rooms the user is participating in, hydrating participant profiles.
   */
  async listRooms(userId: string) {
    let rooms: any[] = [];
    let profileByUserId = new Map<string, any>();

    if (this.prisma.isFallbackMode) {
      rooms = this.prisma.getMockChatRooms().filter((r) => r.participants.includes(userId));
      const profiles = this.prisma.getMockProfiles();
      const users = this.prisma.getMockUsers();
      users.forEach((u) => {
        const profile = profiles.find((p) => p.userId === u.id) || {};
        profileByUserId.set(u.id, {
          ...profile,
          userId: u.id,
          username: u.username || '',
          displayName: profile.displayName || u.username || '',
        });
      });
    } else {
      const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
        'SELECT "id", "isGroup", "name", "participants", "lastMessage", "createdAt", "updatedAt" FROM "ChatRoom" WHERE "participants" LIKE $1',
        `%"${userId}"%`,
      );
      rooms = rows.map((r) => this.parseRoomRow(r)).filter((r) => r.participants.includes(userId));

      const recipientIds = Array.from(
        new Set(rooms.flatMap((r) => r.participants).filter((id: string) => id && id !== userId)),
      );

      if (recipientIds.length > 0) {
        const users = await this.prisma.user.findMany({
          where: { id: { in: recipientIds } },
          select: {
            id: true,
            username: true,
            profile: {
              select: {
                id: true,
                displayName: true,
                avatarUrl: true,
                friendCode: true,
              },
            },
          },
        });
        users.forEach((u) => {
          profileByUserId.set(u.id, {
            id: u.profile?.id,
            userId: u.id,
            displayName: u.profile?.displayName || u.username,
            avatarUrl: u.profile?.avatarUrl || null,
            friendCode: u.profile?.friendCode || '',
            username: u.username,
          });
        });
      }
    }

    const hydratedRooms = rooms.map((room) => {
      const recipients = room.participants
        .filter((pId: string) => pId !== userId)
        .map((pId: string) => profileByUserId.get(pId) || { userId: pId, displayName: 'Member', username: '' });

      return {
        ...room,
        recipients,
      };
    });

    hydratedRooms.sort((a, b) => {
      const timeA = a.lastMessage?.sentAt || a.createdAt;
      const timeB = b.lastMessage?.sentAt || b.createdAt;
      return String(timeB).localeCompare(String(timeA));
    });

    return hydratedRooms;
  }

  /**
   * Saves an encrypted message to the room and emits it in real time via Socket.IO.
   */
  async sendMessage(userId: string, roomId: string, dto: SendMessageDto) {
    const isMedia = Boolean(dto.isMedia && dto.mediaUrl);
    const mediaType: 'image' | 'file' | 'audio' | null = isMedia
      ? dto.mediaType || (dto.mediaUrl?.startsWith('data:audio/') ? 'audio' : dto.mediaUrl?.startsWith('data:image/') ? 'image' : 'file')
      : null;
    const isViewOnce = Boolean(isMedia && mediaType === 'image' && dto.isViewOnce);
    if (isMedia && dto.mediaUrl) {
      if (dto.mediaUrl.length > 3_500_000) {
        throw new BadRequestException('Attachment is too large (max ~2.5 MB).');
      }
      const allowedDataUrl =
        /^data:(image\/(jpeg|jpg|png|webp|gif)|audio\/(webm|ogg|mp4|mpeg|wav)|application\/pdf|text\/plain|application\/vnd\.openxmlformats-officedocument\.[a-z.]+|application\/msword);/i.test(
          dto.mediaUrl,
        );
      if (!allowedDataUrl && !/^https:\/\//i.test(dto.mediaUrl)) {
        throw new BadRequestException('Unsupported file format.');
      }
    }
    const lastTextLabel = isViewOnce
      ? '📷 View-once photo'
      : mediaType === 'audio'
        ? '🎤 Voice message'
        : mediaType === 'file'
          ? `📎 ${dto.fileName || 'Document'}`
          : isMedia
            ? '📷 Photo'
            : '🔒 Encrypted Message';

    if (this.prisma.isFallbackMode) {
      const rooms = this.prisma.getMockChatRooms();
      const roomIndex = rooms.findIndex((r) => r.id === roomId);
      if (roomIndex === -1) throw new NotFoundException('Chat room not found');

      const room = rooms[roomIndex];
      if (!room.participants.includes(userId)) {
        throw new ForbiddenException('You are not authorized to send messages in this room');
      }

      const senderUser = this.prisma.getMockUsers().find((u) => u.id === userId);
      const senderProfile = this.prisma.getMockProfiles().find((p) => p.userId === userId);
      const senderName = senderProfile?.displayName || senderUser?.username || 'Someone';

      const messages = this.prisma.getMockChatMessages();
      const sentAt = new Date().toISOString();
      const newMessage = {
        id: crypto.randomUUID(),
        roomId,
        senderId: userId,
        encryptedBody: dto.encryptedBody,
        nonce: dto.nonce,
        isMedia,
        mediaUrl: isMedia ? dto.mediaUrl || null : null,
        mediaType,
        fileName: dto.fileName || null,
        fileSize: dto.fileSize ?? null,
        audioDurationSec: dto.audioDurationSec ?? null,
        isViewOnce,
        viewedBy: [] as string[],
        replyToId: dto.replyToId || null,
        reactions: {} as Record<string, string[]>,
        editedAt: null as string | null,
        isPinned: false,
        readBy: [userId] as string[],
        sentAt,
      };
      messages.push(newMessage);
      this.prisma.saveMockChatMessages(messages);

      rooms[roomIndex].lastMessage = {
        messageId: newMessage.id,
        text: lastTextLabel,
        encryptedBody: dto.encryptedBody,
        nonce: dto.nonce,
        isMedia,
        mediaType,
        isViewOnce,
        senderId: userId,
        senderName,
        sentAt,
      };
      rooms[roomIndex].updatedAt = sentAt;
      this.prisma.saveMockChatRooms(rooms);

      this.battlesGateway?.emitChatMessage(room.participants, {
        ...newMessage,
        participants: room.participants,
        senderName,
      });

      return newMessage;
    }

    const [roomRows, sender] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<any>>(
        'SELECT "id", "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1',
        roomId,
      ),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { username: true, profile: { select: { displayName: true } } },
      }),
    ]);

    if (!roomRows?.[0]) {
      throw new NotFoundException('Chat room not found');
    }

    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) {
      throw new ForbiddenException('You are not authorized to send messages in this room');
    }

    const senderName = sender?.profile?.displayName || sender?.username || 'Someone';
    const id = crypto.randomUUID();
    const now = new Date();
    const sentAt = now.toISOString();
    const readByInit = [userId];

    const lastMessage = {
      messageId: id,
      text: lastTextLabel,
      encryptedBody: dto.encryptedBody,
      nonce: dto.nonce,
      isMedia,
      mediaType,
      isViewOnce,
      senderId: userId,
      senderName,
      sentAt,
    };

    await Promise.all([
      this.prisma.$executeRawUnsafe(
        `INSERT INTO "ChatMessage"
          ("id", "roomId", "senderId", "encryptedBody", "nonce", "isMedia", "mediaUrl", "mediaType", "fileName", "fileSize", "audioDurationSec", "isViewOnce", "viewedBy", "replyToId", "reactions", "isPinned", "readBy", "sentAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'[]',$13,'{}',FALSE,$14,$15)`,
        id,
        roomId,
        userId,
        dto.encryptedBody,
        dto.nonce,
        isMedia,
        isMedia ? dto.mediaUrl || null : null,
        mediaType,
        dto.fileName || null,
        dto.fileSize ?? null,
        dto.audioDurationSec ?? null,
        isViewOnce,
        dto.replyToId || null,
        JSON.stringify(readByInit),
        now,
      ),
      this.prisma.$executeRawUnsafe(
        'UPDATE "ChatRoom" SET "lastMessage" = $1, "updatedAt" = $2 WHERE "id" = $3',
        JSON.stringify(lastMessage),
        now,
        roomId,
      ),
    ]);

    const createdMessage = {
      id,
      roomId,
      senderId: userId,
      encryptedBody: dto.encryptedBody,
      nonce: dto.nonce,
      isMedia,
      mediaUrl: isMedia ? dto.mediaUrl || null : null,
      mediaType,
      fileName: dto.fileName || null,
      fileSize: dto.fileSize ?? null,
      audioDurationSec: dto.audioDurationSec ?? null,
      isViewOnce,
      viewedBy: [] as string[],
      replyToId: dto.replyToId || null,
      reactions: {} as Record<string, string[]>,
      editedAt: null as string | null,
      isPinned: false,
      readBy: readByInit,
      sentAt,
    };

    this.battlesGateway?.emitChatMessage(participants, {
      ...createdMessage,
      participants,
      senderName,
    });

    return isViewOnce ? { ...createdMessage, mediaUrl: null } : createdMessage;
  }

  /**
   * Marks a view-once photo as opened by the recipient and permanently wipes its mediaUrl bytes.
   */
  async markViewOnceViewed(userId: string, roomId: string, messageId: string) {
    if (this.prisma.isFallbackMode) {
      const room = this.prisma.getMockChatRooms().find((r) => r.id === roomId);
      if (!room) throw new NotFoundException('Chat room not found');
      if (!room.participants.includes(userId)) {
        throw new ForbiddenException('Not authorized for this chat room');
      }
      const messages = this.prisma.getMockChatMessages();
      const idx = messages.findIndex((m) => m.id === messageId && m.roomId === roomId);
      if (idx === -1) throw new NotFoundException('Message not found');
      const msg = messages[idx];
      if (!msg.isViewOnce) return { roomId, messageId, viewedBy: msg.viewedBy || [] };
      if (msg.senderId === userId) return { roomId, messageId, viewedBy: msg.viewedBy || [] };
      const viewedBy = Array.from(new Set([...(Array.isArray(msg.viewedBy) ? msg.viewedBy : []), userId]));
      messages[idx] = { ...msg, viewedBy, mediaUrl: null };
      this.prisma.saveMockChatMessages(messages);
      this.battlesGateway?.emitChatMessageViewed(room.participants, { roomId, messageId, viewedBy });
      return { roomId, messageId, viewedBy };
    }

    const [roomRows, msgRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<any>>(
        'SELECT "id", "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1',
        roomId,
      ),
      this.prisma.$queryRawUnsafe<Array<any>>(
        'SELECT "id", "senderId", "isViewOnce", "viewedBy" FROM "ChatMessage" WHERE "id" = $1 AND "roomId" = $2 LIMIT 1',
        messageId,
        roomId,
      ),
    ]);
    if (!roomRows?.[0]) throw new NotFoundException('Chat room not found');
    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) {
      throw new ForbiddenException('Not authorized for this chat room');
    }
    const msg = msgRows?.[0];
    if (!msg) throw new NotFoundException('Message not found');
    let viewedBy: string[] = [];
    try {
      viewedBy = JSON.parse(msg.viewedBy || '[]');
      if (!Array.isArray(viewedBy)) viewedBy = [];
    } catch {
      viewedBy = [];
    }
    if (!msg.isViewOnce || msg.senderId === userId) {
      return { roomId, messageId, viewedBy };
    }
    viewedBy = Array.from(new Set([...viewedBy, userId]));
    await this.prisma.$executeRawUnsafe(
      'UPDATE "ChatMessage" SET "viewedBy" = $1, "mediaUrl" = NULL WHERE "id" = $2 AND "roomId" = $3',
      JSON.stringify(viewedBy),
      messageId,
      roomId,
    );
    this.battlesGateway?.emitChatMessageViewed(participants, { roomId, messageId, viewedBy });
    return { roomId, messageId, viewedBy };
  }

  /**
   * Deletes a message sent by the requesting user and notifies room participants in real time.
   */
  async deleteMessage(userId: string, roomId: string, messageId: string) {
    if (this.prisma.isFallbackMode) {
      const rooms = this.prisma.getMockChatRooms();
      const roomIndex = rooms.findIndex((r) => r.id === roomId);
      if (roomIndex === -1) throw new NotFoundException('Chat room not found');

      const room = rooms[roomIndex];
      if (!room.participants.includes(userId)) {
        throw new ForbiddenException('You are not authorized to access this room');
      }

      const messages = this.prisma.getMockChatMessages();
      const msgIndex = messages.findIndex((m) => m.id === messageId && m.roomId === roomId);
      if (msgIndex === -1) {
        throw new NotFoundException('Message not found');
      }
      if (messages[msgIndex].senderId !== userId) {
        throw new ForbiddenException('You can only delete messages you have sent');
      }

      messages.splice(msgIndex, 1);
      this.prisma.saveMockChatMessages(messages);

      const remaining = messages
        .filter((m) => m.roomId === roomId)
        .sort((a: any, b: any) => String(b.sentAt).localeCompare(String(a.sentAt)));
      const newest = remaining[0];
      const lastMessage = newest
        ? {
            messageId: newest.id,
            text: newest.isViewOnce
              ? '📷 View-once photo'
              : newest.isMedia
                ? '📷 Photo'
                : '🔒 Encrypted Message',
            encryptedBody: newest.encryptedBody,
            nonce: newest.nonce,
            isMedia: Boolean(newest.isMedia),
            isViewOnce: Boolean(newest.isViewOnce),
            senderId: newest.senderId,
            sentAt: newest.sentAt,
          }
        : null;

      rooms[roomIndex].lastMessage = lastMessage;
      rooms[roomIndex].updatedAt = new Date().toISOString();
      this.prisma.saveMockChatRooms(rooms);

      this.battlesGateway?.emitChatMessageDeleted(room.participants, {
        roomId,
        messageId,
        lastMessage,
      });

      return { deleted: true, roomId, messageId, lastMessage };
    }

    const [roomRows, msgRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<any>>(
        'SELECT "id", "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1',
        roomId,
      ),
      this.prisma.$queryRawUnsafe<Array<any>>(
        'SELECT "id", "senderId" FROM "ChatMessage" WHERE "id" = $1 AND "roomId" = $2 LIMIT 1',
        messageId,
        roomId,
      ),
    ]);

    if (!roomRows?.[0]) {
      throw new NotFoundException('Chat room not found');
    }

    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) {
      throw new ForbiddenException('You are not authorized to access this room');
    }

    if (!msgRows?.[0]) {
      throw new NotFoundException('Message not found');
    }
    if (msgRows[0].senderId !== userId) {
      throw new ForbiddenException('You can only delete messages you have sent');
    }

    await this.prisma.$executeRawUnsafe(
      'DELETE FROM "ChatMessage" WHERE "id" = $1 AND "roomId" = $2 AND "senderId" = $3',
      messageId,
      roomId,
      userId,
    );

    const latestRows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT "id", "senderId", "encryptedBody", "nonce", "isMedia", "isViewOnce", "sentAt" FROM "ChatMessage" WHERE "roomId" = $1 ORDER BY "sentAt" DESC LIMIT 1',
      roomId,
    );
    const newest = latestRows?.[0];
    const lastMessage = newest
      ? {
          messageId: newest.id,
          text: newest.isViewOnce
            ? '📷 View-once photo'
            : newest.isMedia
              ? '📷 Photo'
              : '🔒 Encrypted Message',
          encryptedBody: newest.encryptedBody,
          nonce: newest.nonce,
          isMedia: Boolean(newest.isMedia),
          isViewOnce: Boolean(newest.isViewOnce),
          senderId: newest.senderId,
          sentAt: newest.sentAt instanceof Date ? newest.sentAt.toISOString() : newest.sentAt,
        }
      : null;

    await this.prisma.$executeRawUnsafe(
      'UPDATE "ChatRoom" SET "lastMessage" = $1, "updatedAt" = NOW() WHERE "id" = $2',
      lastMessage ? JSON.stringify(lastMessage) : null,
      roomId,
    );

    this.battlesGateway?.emitChatMessageDeleted(participants, {
      roomId,
      messageId,
      lastMessage,
    });

    return { deleted: true, roomId, messageId, lastMessage };
  }

  private normalizeMsgRow(m: any, userId: string) {
    let viewedBy: string[] = [];
    let readBy: string[] = [];
    let reactions: Record<string, string[]> = {};
    try {
      const p = JSON.parse(m.viewedBy || '[]');
      if (Array.isArray(p)) viewedBy = p;
    } catch { /* ignore */ }
    try {
      const p = JSON.parse(m.readBy || '[]');
      if (Array.isArray(p)) readBy = p;
    } catch { /* ignore */ }
    try {
      const p = JSON.parse(m.reactions || '{}');
      if (p && typeof p === 'object' && !Array.isArray(p)) reactions = p;
    } catch { /* ignore */ }
    const isViewOnce = Boolean(m.isViewOnce);
    return {
      ...m,
      isViewOnce,
      isPinned: Boolean(m.isPinned),
      mediaUrl: isViewOnce && m.senderId === userId ? null : m.mediaUrl,
      mediaType: m.mediaType || (m.isMedia ? 'image' : null),
      viewedBy,
      readBy,
      reactions,
      editedAt: m.editedAt instanceof Date ? m.editedAt.toISOString() : m.editedAt || null,
      sentAt: m.sentAt instanceof Date ? m.sentAt.toISOString() : m.sentAt,
    };
  }

  async editMessage(userId: string, roomId: string, messageId: string, dto: { encryptedBody: string; nonce: string }) {
    if (this.prisma.isFallbackMode) throw new NotFoundException('Message not found');
    const [roomRows, msgRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<any>>('SELECT "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1', roomId),
      this.prisma.$queryRawUnsafe<Array<any>>('SELECT "id", "senderId", "isMedia" FROM "ChatMessage" WHERE "id" = $1 AND "roomId" = $2 LIMIT 1', messageId, roomId),
    ]);
    if (!roomRows?.[0]) throw new NotFoundException('Chat room not found');
    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) throw new ForbiddenException('Not authorized');
    if (!msgRows?.[0]) throw new NotFoundException('Message not found');
    if (msgRows[0].senderId !== userId) throw new ForbiddenException('You can only edit your own messages');

    const now = new Date();
    const updatedRows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'UPDATE "ChatMessage" SET "encryptedBody" = $1, "nonce" = $2, "editedAt" = $3 WHERE "id" = $4 AND "roomId" = $5 RETURNING *',
      dto.encryptedBody,
      dto.nonce,
      now,
      messageId,
      roomId,
    );
    const payload = this.normalizeMsgRow(updatedRows[0], userId);
    this.battlesGateway?.emitChatMessageUpdated(participants, payload);
    return payload;
  }

  async toggleReaction(userId: string, roomId: string, messageId: string, emoji: string) {
    if (this.prisma.isFallbackMode) throw new NotFoundException('Message not found');
    const [roomRows, msgRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<any>>('SELECT "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1', roomId),
      this.prisma.$queryRawUnsafe<Array<any>>('SELECT "id", "reactions" FROM "ChatMessage" WHERE "id" = $1 AND "roomId" = $2 LIMIT 1', messageId, roomId),
    ]);
    if (!roomRows?.[0]) throw new NotFoundException('Chat room not found');
    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) throw new ForbiddenException('Not authorized');
    if (!msgRows?.[0]) throw new NotFoundException('Message not found');

    let reactions: Record<string, string[]> = {};
    try {
      reactions = JSON.parse(msgRows[0].reactions || '{}') || {};
    } catch {
      reactions = {};
    }
    const cleanEmoji = emoji.trim().slice(0, 12);
    const currentList = Array.isArray(reactions[cleanEmoji]) ? reactions[cleanEmoji] : [];
    const nextList = currentList.includes(userId)
      ? currentList.filter((id) => id !== userId)
      : [...currentList, userId];
    if (nextList.length === 0) delete reactions[cleanEmoji];
    else reactions[cleanEmoji] = nextList;

    await this.prisma.$executeRawUnsafe(
      'UPDATE "ChatMessage" SET "reactions" = $1 WHERE "id" = $2 AND "roomId" = $3',
      JSON.stringify(reactions),
      messageId,
      roomId,
    );
    const payload = { roomId, messageId, reactions };
    this.battlesGateway?.emitChatMessageUpdated(participants, payload);
    return payload;
  }

  async togglePin(userId: string, roomId: string, messageId: string) {
    if (this.prisma.isFallbackMode) throw new NotFoundException('Message not found');
    const [roomRows, msgRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<any>>('SELECT "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1', roomId),
      this.prisma.$queryRawUnsafe<Array<any>>('SELECT "id", "isPinned" FROM "ChatMessage" WHERE "id" = $1 AND "roomId" = $2 LIMIT 1', messageId, roomId),
    ]);
    if (!roomRows?.[0]) throw new NotFoundException('Chat room not found');
    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) throw new ForbiddenException('Not authorized');
    if (!msgRows?.[0]) throw new NotFoundException('Message not found');

    const nextPinned = !Boolean(msgRows[0].isPinned);
    await this.prisma.$executeRawUnsafe(
      'UPDATE "ChatMessage" SET "isPinned" = $1 WHERE "id" = $2 AND "roomId" = $3',
      nextPinned,
      messageId,
      roomId,
    );
    const payload = { roomId, messageId, isPinned: nextPinned };
    this.battlesGateway?.emitChatMessageUpdated(participants, payload);
    return payload;
  }

  async markRoomRead(userId: string, roomId: string) {
    if (this.prisma.isFallbackMode) return { ok: true };
    const roomRows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1',
      roomId,
    );
    if (!roomRows?.[0]) return { ok: false };
    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) throw new ForbiddenException('Not authorized');

    const unreadRows = await this.prisma.$queryRawUnsafe<Array<{ id: string; readBy: string }>>(
      'SELECT "id", "readBy" FROM "ChatMessage" WHERE "roomId" = $1 AND "senderId" <> $2 ORDER BY "sentAt" DESC LIMIT 60',
      roomId,
      userId,
    );
    const toUpdate: Array<{ id: string; readBy: string }> = [];
    for (const r of unreadRows) {
      let arr: string[] = [];
      try {
        arr = JSON.parse(r.readBy || '[]');
        if (!Array.isArray(arr)) arr = [];
      } catch {
        arr = [];
      }
      if (!arr.includes(userId)) {
        arr.push(userId);
        toUpdate.push({ id: r.id, readBy: JSON.stringify(arr) });
      }
    }
    if (toUpdate.length > 0) {
      await Promise.all(
        toUpdate.map((u) =>
          this.prisma.$executeRawUnsafe(
            'UPDATE "ChatMessage" SET "readBy" = $1 WHERE "id" = $2',
            u.readBy,
            u.id,
          ),
        ),
      );
    }
    const readAt = new Date().toISOString();
    this.battlesGateway?.emitChatRoomRead(participants, { roomId, userId, readAt });
    return { ok: true, updated: toUpdate.length, readAt };
  }

  async emitTyping(userId: string, roomId: string, isTyping: boolean) {
    if (this.prisma.isFallbackMode) return { ok: true };
    const roomRows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1',
      roomId,
    );
    if (!roomRows?.[0]) return { ok: false };
    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) throw new ForbiddenException('Not authorized');
    this.battlesGateway?.emitChatTyping(participants, { roomId, userId, isTyping });
    return { ok: true };
  }

  /**
   * Lists historical messages in a room (supports `since`, `before` pagination, and `syncMeta=true`).
   */
  async listMessages(userId: string, roomId: string, since?: string, syncMeta = false, before?: string) {
    const parsedSince = since && !Number.isNaN(new Date(since).getTime()) ? new Date(since) : null;
    const parsedBefore = before && !Number.isNaN(new Date(before).getTime()) ? new Date(before) : null;

    if (this.prisma.isFallbackMode) {
      const rooms = this.prisma.getMockChatRooms();
      const room = rooms.find((r) => r.id === roomId);
      if (!room) throw new NotFoundException('Chat room not found');
      if (!room.participants.includes(userId)) {
        throw new ForbiddenException('You are not authorized to view messages in this room');
      }

      let messages = this.prisma.getMockChatMessages().filter((m) => m.roomId === roomId);
      if (parsedSince) {
        messages = messages.filter((m: any) => new Date(m.sentAt).getTime() > parsedSince.getTime());
      } else if (parsedBefore) {
        messages = messages.filter((m: any) => new Date(m.sentAt).getTime() < parsedBefore.getTime());
      }
      messages.sort((a: any, b: any) => String(a.sentAt).localeCompare(String(b.sentAt)));
      const sliced = parsedSince ? messages : messages.slice(-60);
      if (syncMeta) {
        return sliced.map((m: any) => ({
          id: m.id,
          senderId: m.senderId,
          isMedia: Boolean(m.isMedia),
          isViewOnce: Boolean(m.isViewOnce),
          isPinned: Boolean(m.isPinned),
          reactions: m.reactions || {},
          readBy: Array.isArray(m.readBy) ? m.readBy : [],
          editedAt: m.editedAt || null,
          viewedBy: Array.isArray(m.viewedBy) ? m.viewedBy : [],
          sentAt: m.sentAt,
        }));
      }
      return sliced;
    }

    const roomRows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT "id", "participants" FROM "ChatRoom" WHERE "id" = $1 LIMIT 1',
      roomId,
    );
    if (!roomRows?.[0]) {
      throw new NotFoundException('Chat room not found');
    }

    const participants: string[] = JSON.parse(roomRows[0].participants || '[]');
    if (!participants.includes(userId)) {
      throw new ForbiddenException('You are not authorized to view messages in this room');
    }

    if (syncMeta) {
      const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
        'SELECT "id", "senderId", "isMedia", "isViewOnce", "isPinned", "reactions", "readBy", "editedAt", "viewedBy", "sentAt" FROM "ChatMessage" WHERE "roomId" = $1 ORDER BY "sentAt" DESC LIMIT 120',
        roomId,
      );
      return rows.reverse().map((m) => {
        let viewedBy: string[] = [];
        let readBy: string[] = [];
        let reactions: Record<string, string[]> = {};
        try { viewedBy = JSON.parse(m.viewedBy || '[]'); } catch { /* ignore */ }
        try { readBy = JSON.parse(m.readBy || '[]'); } catch { /* ignore */ }
        try { reactions = JSON.parse(m.reactions || '{}') || {}; } catch { /* ignore */ }
        return {
          id: m.id,
          senderId: m.senderId,
          isMedia: Boolean(m.isMedia),
          isViewOnce: Boolean(m.isViewOnce),
          isPinned: Boolean(m.isPinned),
          reactions,
          readBy: Array.isArray(readBy) ? readBy : [],
          editedAt: m.editedAt instanceof Date ? m.editedAt.toISOString() : m.editedAt || null,
          viewedBy: Array.isArray(viewedBy) ? viewedBy : [],
          sentAt: m.sentAt instanceof Date ? m.sentAt.toISOString() : m.sentAt,
        };
      });
    }

    const MSG_COLS = '"id", "roomId", "senderId", "encryptedBody", "nonce", "isMedia", "mediaUrl", "mediaType", "fileName", "fileSize", "audioDurationSec", "isViewOnce", "viewedBy", "replyToId", "reactions", "editedAt", "isPinned", "readBy", "sentAt"';

    if (parsedSince) {
      const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
        `SELECT ${MSG_COLS} FROM "ChatMessage" WHERE "roomId" = $1 AND "sentAt" > $2 ORDER BY "sentAt" ASC LIMIT 100`,
        roomId,
        parsedSince,
      );
      return rows.map((m) => this.normalizeMsgRow(m, userId));
    }

    if (parsedBefore) {
      const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
        `SELECT ${MSG_COLS} FROM "ChatMessage" WHERE "roomId" = $1 AND "sentAt" < $2 ORDER BY "sentAt" DESC LIMIT 40`,
        roomId,
        parsedBefore,
      );
      return rows.reverse().map((m) => this.normalizeMsgRow(m, userId));
    }

    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      `SELECT ${MSG_COLS} FROM "ChatMessage" WHERE "roomId" = $1 ORDER BY "sentAt" DESC LIMIT 60`,
      roomId,
    );
    return rows.reverse().map((m) => this.normalizeMsgRow(m, userId));
  }

  /**
   * Returns ICE server configuration from environment variables (never hardcoding
   * private TURN credentials in frontend source code).
   */
  getIceServers() {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      ...DEFAULT_STUN_SERVERS,
    ];
    let turnConfigured = false;

    const rawJson = process.env.ICE_SERVERS_JSON;
    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson);
        if (Array.isArray(parsed)) {
          for (const entry of parsed) {
            if (entry?.urls) {
              iceServers.push(entry);
              const urlList = Array.isArray(entry.urls) ? entry.urls : [entry.urls];
              if (urlList.some((u: string) => /^turns?:/i.test(String(u)))) {
                turnConfigured = true;
              }
            }
          }
        }
      } catch {
        // ignore malformed env JSON
      }
    } else if (process.env.TURN_URL) {
      const turnEntry: { urls: string[]; username?: string; credential?: string } = {
        urls: process.env.TURN_URL.split(',').map((u) => u.trim()).filter(Boolean),
      };
      if (process.env.TURN_USERNAME) turnEntry.username = process.env.TURN_USERNAME;
      if (process.env.TURN_CREDENTIAL) turnEntry.credential = process.env.TURN_CREDENTIAL;
      if (turnEntry.urls.length > 0) {
        iceServers.push(turnEntry);
        turnConfigured = true;
      }
    }

    return { iceServers, turnConfigured };
  }

  /**
   * Relays a WebRTC call signaling packet over Socket.IO AND queues it in
   * Postgres-backed cache so signaling succeeds even across separate serverless instances.
   * Uses a short-lived call authorization cache so ICE batches skip redundant DB joins.
   */
  async sendCallSignal(
    fromUserId: string,
    body: {
      toUserId: string;
      callId: string;
      type: 'offer' | 'answer' | 'ice' | 'reject' | 'hangup';
      mode?: 'audio' | 'video';
      sdp?: any;
      candidate?: any;
      candidates?: any[];
      renegotiate?: boolean;
    },
  ) {
    if (!body?.toUserId || !body?.callId || !body?.type) {
      throw new BadRequestException('Invalid call signal payload');
    }
    if (body.toUserId === fromUserId) {
      throw new BadRequestException('Cannot call yourself');
    }

    let isFriend = false;
    let fromName = 'Someone';
    let fromAvatarUrl: string | null = null;
    const callCacheKey = `call_auth:${body.callId}`;

    // Fast path for mid-call ICE / answer / hangup / renegotiate using short-lived call auth cache
    const canTryFastPath = (body.type !== 'offer' || Boolean(body.renegotiate)) && !this.prisma.isFallbackMode;
    if (canTryFastPath) {
      try {
        const cached = await this.prisma.$queryRawUnsafe<Array<{ value: string }>>(
          'SELECT "value" FROM "AppCache" WHERE "key" = $1 AND ("expiresAt" IS NULL OR "expiresAt" > NOW()) LIMIT 1',
          callCacheKey,
        );
        if (cached?.[0]?.value) {
          const parsed = JSON.parse(cached[0].value);
          if (
            Array.isArray(parsed.users) &&
            parsed.users.includes(fromUserId) &&
            parsed.users.includes(body.toUserId)
          ) {
            isFriend = true;
            fromName = parsed.names?.[fromUserId] || fromName;
            fromAvatarUrl = parsed.avatars?.[fromUserId] ?? null;
          }
        }
      } catch {
        // Fall through to full check
      }
    }

    if (!isFriend) {
      if (this.prisma.isFallbackMode) {
        isFriend = this.prisma.getMockFriendships().some(
          (f) =>
            f.status === 'ACCEPTED' &&
            ((f.senderId === fromUserId && f.receiverId === body.toUserId) ||
              (f.senderId === body.toUserId && f.receiverId === fromUserId)),
        );
        const u = this.prisma.getMockUsers().find((x) => x.id === fromUserId);
        const p = this.prisma.getMockProfiles().find((x) => x.userId === fromUserId);
        fromName = p?.displayName || u?.username || fromName;
        fromAvatarUrl = p?.avatarUrl || null;
      } else {
        const [link, sender, recipient] = await Promise.all([
          this.prisma.friendship.findFirst({
            where: {
              status: 'ACCEPTED',
              OR: [
                { senderId: fromUserId, receiverId: body.toUserId },
                { senderId: body.toUserId, receiverId: fromUserId },
              ],
            },
            select: { id: true },
          }),
          this.prisma.user.findUnique({
            where: { id: fromUserId },
            select: { username: true, profile: { select: { displayName: true, avatarUrl: true } } },
          }),
          body.type === 'offer'
            ? this.prisma.user.findUnique({
                where: { id: body.toUserId },
                select: { username: true, profile: { select: { displayName: true, avatarUrl: true } } },
              })
            : Promise.resolve(null),
        ]);
        isFriend = Boolean(link);
        fromName = sender?.profile?.displayName || sender?.username || fromName;
        fromAvatarUrl = sender?.profile?.avatarUrl || null;

        if (isFriend && body.type === 'offer') {
          const authMeta = JSON.stringify({
            users: [fromUserId, body.toUserId],
            names: {
              [fromUserId]: fromName,
              [body.toUserId]: recipient?.profile?.displayName || recipient?.username || 'Friend',
            },
            avatars: {
              [fromUserId]: fromAvatarUrl,
              [body.toUserId]: recipient?.profile?.avatarUrl || null,
            },
          });
          this.prisma
            .$executeRawUnsafe(
              `INSERT INTO "AppCache" ("key", "value", "expiresAt")
               VALUES ($1, $2, NOW() + INTERVAL '5 minutes')
               ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "expiresAt" = EXCLUDED."expiresAt"`,
              callCacheKey,
              authMeta,
            )
            .catch(() => {});
        }
      }
    }

    if (!isFriend) {
      throw new ForbiddenException('You can only call accepted friends');
    }

    const batchedCandidates = Array.isArray(body.candidates)
      ? body.candidates.slice(0, 40)
      : undefined;

    const signal: CallSignalPayload = {
      id: crypto.randomUUID(),
      callId: body.callId,
      fromUserId,
      fromName,
      fromAvatarUrl,
      toUserId: body.toUserId,
      type: body.type,
      mode: body.mode === 'video' ? 'video' : 'audio',
      sdp: body.sdp ?? undefined,
      candidate: body.candidate ?? undefined,
      candidates: batchedCandidates,
      renegotiate: Boolean(body.renegotiate),
      createdAt: new Date().toISOString(),
    };

    // Instant Socket.IO relay when stateful WebSocket server is connected
    this.battlesGateway?.emitCallSignal(body.toUserId, signal);

    if (!this.prisma.isFallbackMode) {
      const payloadJson = JSON.stringify({
        sdp: signal.sdp ?? null,
        candidate: signal.candidate ?? null,
        candidates: signal.candidates ?? null,
        fromAvatarUrl: signal.fromAvatarUrl ?? null,
        renegotiate: Boolean(signal.renegotiate),
      });
      await this.prisma.$executeRawUnsafe(
        `INSERT INTO "CallSignal" ("id", "callId", "fromUserId", "fromName", "toUserId", "type", "mode", "payload", "createdAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        signal.id,
        signal.callId,
        signal.fromUserId,
        signal.fromName,
        signal.toUserId,
        signal.type,
        signal.mode,
        payloadJson,
      );
      // Prune stale signals opportunistically on offers/hangups instead of every ICE batch
      if (body.type === 'offer' || body.type === 'hangup' || Math.random() < 0.08) {
        this.prisma
          .$executeRawUnsafe(`DELETE FROM "CallSignal" WHERE "createdAt" < NOW() - INTERVAL '2 minutes'`)
          .catch(() => {});
      }
      return { ok: true, id: signal.id };
    }

    if (this.redis) {
      const key = `call_signals:${body.toUserId}`;
      const existingRaw = await this.redis.get(key);
      let queue: CallSignalPayload[] = [];
      if (existingRaw) {
        try {
          const parsed = JSON.parse(existingRaw);
          if (Array.isArray(parsed)) queue = parsed;
        } catch {
          queue = [];
        }
      }
      queue.push(signal);
      if (queue.length > 60) queue = queue.slice(-60);
      await this.redis.set(key, JSON.stringify(queue), 90);
    }

    return { ok: true, id: signal.id };
  }

  /**
   * Atomically drains pending WebRTC signaling packets queued for the authenticated user.
   */
  async popCallSignals(userId: string) {
    if (!this.prisma.isFallbackMode) {
      const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
        `DELETE FROM "CallSignal"
         WHERE "id" IN (
           SELECT "id" FROM "CallSignal"
           WHERE "toUserId" = $1
           ORDER BY "createdAt" ASC
           LIMIT 50
         )
         RETURNING "id", "callId", "fromUserId", "fromName", "toUserId", "type", "mode", "payload", "createdAt"`,
        userId,
      );
      const signals: CallSignalPayload[] = rows
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .map((r) => {
          let extra: any = {};
          try {
            extra = r.payload ? JSON.parse(r.payload) : {};
          } catch {
            extra = {};
          }
          return {
            id: r.id,
            callId: r.callId,
            fromUserId: r.fromUserId,
            fromName: r.fromName,
            fromAvatarUrl: extra.fromAvatarUrl ?? null,
            toUserId: r.toUserId,
            type: r.type,
            mode: r.mode === 'video' ? 'video' : 'audio',
            sdp: extra.sdp ?? undefined,
            candidate: extra.candidate ?? undefined,
            candidates: Array.isArray(extra.candidates) ? extra.candidates : undefined,
            renegotiate: Boolean(extra.renegotiate),
            createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
          };
        });
      return { signals };
    }

    if (!this.redis) return { signals: [] };
    const key = `call_signals:${userId}`;
    const raw = await this.redis.get(key);
    if (!raw) return { signals: [] };
    await this.redis.del(key);
    try {
      const parsed = JSON.parse(raw);
      return { signals: Array.isArray(parsed) ? parsed : [] };
    } catch {
      return { signals: [] };
    }
  }
}
