import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterKeysDto, CreateRoomDto, SendMessageDto } from './dto/keys.dto';
import * as crypto from 'crypto';

@Injectable()
export class ChatService {
  constructor(private prisma: PrismaService) {}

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
        'SELECT "id", "isGroup", "name", "participants", "lastMessage", "createdAt", "updatedAt" FROM "ChatRoom"',
      );
      rooms = rows.map((r) => this.parseRoomRow(r)).filter((r) => r.participants.includes(userId));

      const recipientIds = Array.from(
        new Set(rooms.flatMap((r) => r.participants).filter((id: string) => id && id !== userId)),
      );

      if (recipientIds.length > 0) {
        const users = await this.prisma.user.findMany({
          where: { id: { in: recipientIds } },
          include: { profile: true },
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
   * Saves an encrypted message to the room.
   */
  async sendMessage(userId: string, roomId: string, dto: SendMessageDto) {
    if (this.prisma.isFallbackMode) {
      const rooms = this.prisma.getMockChatRooms();
      const roomIndex = rooms.findIndex((r) => r.id === roomId);
      if (roomIndex === -1) throw new NotFoundException('Chat room not found');

      const room = rooms[roomIndex];
      if (!room.participants.includes(userId)) {
        throw new ForbiddenException('You are not authorized to send messages in this room');
      }

      const messages = this.prisma.getMockChatMessages();
      const newMessage = {
        id: crypto.randomUUID(),
        roomId,
        senderId: userId,
        encryptedBody: dto.encryptedBody,
        nonce: dto.nonce,
        isMedia: dto.isMedia || false,
        mediaUrl: dto.mediaUrl || null,
        sentAt: new Date().toISOString(),
      };
      messages.push(newMessage);
      this.prisma.saveMockChatMessages(messages);

      rooms[roomIndex].lastMessage = {
        text: '🔒 Encrypted Message',
        senderId: userId,
        sentAt: newMessage.sentAt,
      };
      rooms[roomIndex].updatedAt = new Date().toISOString();
      this.prisma.saveMockChatRooms(rooms);
      return newMessage;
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
      throw new ForbiddenException('You are not authorized to send messages in this room');
    }

    const id = crypto.randomUUID();
    const now = new Date();
    const sentAt = now.toISOString();

    await this.prisma.$executeRawUnsafe(
      `INSERT INTO "ChatMessage" ("id", "roomId", "senderId", "encryptedBody", "nonce", "isMedia", "mediaUrl", "sentAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      id,
      roomId,
      userId,
      dto.encryptedBody,
      dto.nonce,
      Boolean(dto.isMedia),
      dto.mediaUrl || null,
      now,
    );

    const lastMessage = {
      text: '🔒 Encrypted Message',
      senderId: userId,
      sentAt,
    };

    await this.prisma.$executeRawUnsafe(
      'UPDATE "ChatRoom" SET "lastMessage" = $1, "updatedAt" = $2 WHERE "id" = $3',
      JSON.stringify(lastMessage),
      now,
      roomId,
    );

    return {
      id,
      roomId,
      senderId: userId,
      encryptedBody: dto.encryptedBody,
      nonce: dto.nonce,
      isMedia: Boolean(dto.isMedia),
      mediaUrl: dto.mediaUrl || null,
      sentAt,
    };
  }

  /**
   * Lists historical messages in a room.
   */
  async listMessages(userId: string, roomId: string) {
    if (this.prisma.isFallbackMode) {
      const rooms = this.prisma.getMockChatRooms();
      const room = rooms.find((r) => r.id === roomId);
      if (!room) throw new NotFoundException('Chat room not found');
      if (!room.participants.includes(userId)) {
        throw new ForbiddenException('You are not authorized to view messages in this room');
      }

      const messages = this.prisma.getMockChatMessages().filter((m) => m.roomId === roomId);
      messages.sort((a: any, b: any) => a.sentAt.localeCompare(b.sentAt));
      return messages;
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

    const rows = await this.prisma.$queryRawUnsafe<Array<any>>(
      'SELECT "id", "roomId", "senderId", "encryptedBody", "nonce", "isMedia", "mediaUrl", "sentAt" FROM "ChatMessage" WHERE "roomId" = $1 ORDER BY "sentAt" ASC',
      roomId,
    );

    return rows.map((m) => ({
      ...m,
      sentAt: m.sentAt instanceof Date ? m.sentAt.toISOString() : m.sentAt,
    }));
  }
}
