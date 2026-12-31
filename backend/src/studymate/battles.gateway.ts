import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import { BattlesService } from './battles.service';

@WebSocketGateway({
  namespace: '/battles',
  cors: {
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      const allowedOrigins = [
        'http://localhost:3000',
        'http://localhost:3001',
        process.env.FRONTEND_URL,
        process.env.NEXT_PUBLIC_APP_URL,
      ].filter(Boolean);
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        /\.vercel\.app$/.test(origin) ||
        /\.onrender\.com$/.test(origin)
      ) {
        callback(null, true);
      } else {
        callback(null, true);
      }
    },
    credentials: true,
  },
})
export class BattlesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(BattlesGateway.name);
  private readonly onlineSockets = new Map<string, Set<string>>();
  private readonly activeQuestionTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly battlesService: BattlesService,
  ) {}

  isUserOnline(userId: string): boolean {
    return (this.onlineSockets.get(userId)?.size ?? 0) > 0;
  }

  getOnlineUserIds(): string[] {
    return Array.from(this.onlineSockets.keys());
  }

  async handleConnection(client: Socket) {
    try {
      const rawToken =
        (client.handshake.auth?.token as string | undefined) ||
        (client.handshake.headers?.authorization as string | undefined)?.replace(/^Bearer\s+/i, '');

      if (!rawToken) {
        client.disconnect(true);
        return;
      }

      const decoded = await this.jwtService.verifyAsync(rawToken, {
        secret:
          process.env.JWT_SECRET ||
          process.env.AUTH_SECRET ||
          'momentum-secure-access-token-secret-key-12345',
      });

      const userId = decoded?.sub;
      if (!userId) {
        client.disconnect(true);
        return;
      }

      client.data.userId = userId;
      await client.join(`user:${userId}`);

      const set = this.onlineSockets.get(userId) ?? new Set<string>();
      const wasOffline = set.size === 0;
      set.add(client.id);
      this.onlineSockets.set(userId, set);

      if (wasOffline && this.server) {
        this.server.emit('presence:update', { userId, isOnline: true });
      }
    } catch (err: any) {
      this.logger.warn(`Rejected unauthenticated socket ${client.id}: ${err.message}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data?.userId as string | undefined;
    if (!userId) return;

    const set = this.onlineSockets.get(userId);
    if (!set) return;

    set.delete(client.id);
    if (set.size === 0) {
      this.onlineSockets.delete(userId);
      if (this.server) {
        this.server.emit('presence:update', { userId, isOnline: false });
      }
    }
  }

  emitChallengeCreated(challenge: any) {
    if (!this.server || !challenge?.receiverId) return;
    this.server.to(`user:${challenge.receiverId}`).emit('challenge:received', challenge);
  }

  emitChallengeAccepted(payload: { challenge: any; battleId: string }) {
    if (!this.server || !payload?.challenge) return;
    this.server.to(`user:${payload.challenge.senderId}`).emit('challenge:accepted', payload);
    this.server.to(`user:${payload.challenge.receiverId}`).emit('challenge:accepted', payload);
  }

  emitChallengeRejected(challenge: any) {
    if (!this.server || !challenge) return;
    this.server.to(`user:${challenge.senderId}`).emit('challenge:rejected', challenge);
  }

  emitChatMessage(participantIds: string[], message: any) {
    if (!this.server || !Array.isArray(participantIds)) return;
    for (const userId of participantIds) {
      if (userId) {
        this.server.to(`user:${userId}`).emit('chat:message', message);
      }
    }
  }

  emitChatMessageDeleted(
    participantIds: string[],
    payload: { roomId: string; messageId: string; lastMessage: any },
  ) {
    if (!this.server || !Array.isArray(participantIds)) return;
    for (const userId of participantIds) {
      if (userId) {
        this.server.to(`user:${userId}`).emit('chat:message:deleted', payload);
      }
    }
  }

  emitChatMessageViewed(
    participantIds: string[],
    payload: { roomId: string; messageId: string; viewedBy: string[] },
  ) {
    if (!this.server || !Array.isArray(participantIds)) return;
    for (const userId of participantIds) {
      if (userId) {
        this.server.to(`user:${userId}`).emit('chat:message:viewed', payload);
      }
    }
  }

  emitChatMessageUpdated(participantIds: string[], payload: any) {
    if (!this.server || !Array.isArray(participantIds)) return;
    for (const userId of participantIds) {
      if (userId) {
        this.server.to(`user:${userId}`).emit('chat:message:updated', payload);
      }
    }
  }

  emitChatRoomRead(
    participantIds: string[],
    payload: { roomId: string; userId: string; readAt: string },
  ) {
    if (!this.server || !Array.isArray(participantIds)) return;
    for (const uid of participantIds) {
      if (uid) {
        this.server.to(`user:${uid}`).emit('chat:room:read', payload);
      }
    }
  }

  emitChatTyping(
    participantIds: string[],
    payload: { roomId: string; userId: string; isTyping: boolean },
  ) {
    if (!this.server || !Array.isArray(participantIds)) return;
    for (const uid of participantIds) {
      if (uid && uid !== payload.userId) {
        this.server.to(`user:${uid}`).emit('chat:typing', payload);
      }
    }
  }

  emitCallSignal(toUserId: string, signal: any) {
    if (!this.server || !toUserId) return;
    this.server.to(`user:${toUserId}`).emit('call:signal', signal);
  }

  emitBattleStateSync(userIds: string[], event: string, payload: any) {
    if (!this.server || !Array.isArray(userIds)) return;
    for (const uid of userIds) {
      if (uid) {
        this.server.to(`user:${uid}`).emit(event, payload);
      }
    }
  }

  emitBattleRoomEvent(battleId: string, event: string, payload: any) {
    if (!this.server || !battleId) return;
    this.server.to(`battle:${battleId}`).emit(event, payload);
  }

  private clearBattleTimer(battleId: string) {
    const existing = this.activeQuestionTimers.get(battleId);
    if (existing) {
      clearTimeout(existing);
      this.activeQuestionTimers.delete(battleId);
    }
  }

  private scheduleQuestionTimeout(battleId: string, questionIndex: number, delayMs: number) {
    this.clearBattleTimer(battleId);
    const timer = setTimeout(async () => {
      try {
        const res = await this.battlesService.advanceBattleQuestion(battleId, questionIndex);
        if (!res) return;
        await this.broadcastAdvance(battleId, res);
      } catch (err: any) {
        this.logger.error(`Battle timer error for ${battleId}: ${err.message}`);
      }
    }, Math.max(250, delayMs));
    this.activeQuestionTimers.set(battleId, timer);
  }

  private async broadcastAdvance(battleId: string, advanceRes: any) {
    if (!this.server) return;

    if (advanceRes.completed) {
      this.clearBattleTimer(battleId);
      const participantsState = await this.fetchRoomStatesForMembers(battleId);
      for (const { userId, state } of participantsState) {
        this.server.to(`user:${userId}`).emit('battle:completed', {
          ...state,
          progression: advanceRes.finalized?.progressions?.[userId] ?? null,
        });
      }
      return;
    }

    const participantsState = await this.fetchRoomStatesForMembers(battleId);
    const firstState = participantsState[0]?.state;
    if (firstState) {
      this.scheduleQuestionTimeout(
        battleId,
        firstState.battle.currentQuestionIndex,
        firstState.battle.remainingMs,
      );
    }
    for (const { userId, state } of participantsState) {
      this.server.to(`user:${userId}`).emit('battle:next_question', state);
    }
  }

  private async fetchRoomStatesForMembers(battleId: string) {
    const roomSockets = await this.server.in(`battle:${battleId}`).fetchSockets();
    const userIds = Array.from(
      new Set(roomSockets.map((s) => s.data?.userId).filter(Boolean) as string[]),
    );
    const results: Array<{ userId: string; state: any }> = [];
    for (const uid of userIds) {
      try {
        const state = await this.battlesService.formatBattleForUser(uid, battleId);
        results.push({ userId: uid, state });
      } catch {
        // ignore unauthorized sockets
      }
    }
    return results;
  }

  @SubscribeMessage('battle:join')
  async handleJoinBattle(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { battleId: string },
  ) {
    const userId = client.data?.userId as string | undefined;
    if (!userId || !payload?.battleId) {
      throw new WsException('Invalid battle join request');
    }

    const state = await this.battlesService.getBattleState(userId, payload.battleId);
    await client.join(`battle:${payload.battleId}`);
    client.emit('battle:state_sync', state);

    // Ensure server countdown timer is active if reconnecting during an active question
    if (
      state.battle.status === 'IN_PROGRESS' &&
      !this.activeQuestionTimers.has(payload.battleId)
    ) {
      this.scheduleQuestionTimeout(
        payload.battleId,
        state.battle.currentQuestionIndex,
        state.battle.remainingMs,
      );
    }

    return { ok: true, state };
  }

  @SubscribeMessage('battle:ready')
  async handleReady(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { battleId: string },
  ) {
    const userId = client.data?.userId as string | undefined;
    if (!userId || !payload?.battleId) {
      throw new WsException('Invalid ready signal');
    }

    const res = await this.battlesService.markParticipantReady(userId, payload.battleId);
    await client.join(`battle:${payload.battleId}`);

    if (res.startedNow) {
      this.scheduleQuestionTimeout(
        payload.battleId,
        res.state.battle.currentQuestionIndex,
        res.state.battle.remainingMs,
      );
      this.server.to(`battle:${payload.battleId}`).emit('battle:started', res.state);
    } else {
      this.server.to(`battle:${payload.battleId}`).emit('battle:state_sync', res.state);
    }

    return { ok: true, startedNow: res.startedNow };
  }

  @SubscribeMessage('battle:submit_answer')
  async handleSubmitAnswer(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: { battleId: string; questionId: string; submittedAnswer: unknown },
  ) {
    const userId = client.data?.userId as string | undefined;
    if (!userId || !payload?.battleId || !payload?.questionId) {
      throw new WsException('Invalid answer payload');
    }

    try {
      const submission = await this.battlesService.submitBattleAnswer(
        userId,
        payload.battleId,
        payload.questionId,
        payload.submittedAnswer,
      );

      // Inform room that this player submitted without revealing opponent's chosen answer
      this.server.to(`battle:${payload.battleId}`).emit('battle:answer_status', {
        battleId: payload.battleId,
        questionIndex: submission.questionIndex,
        userId,
        status: 'Answer submitted',
      });

      if (submission.bothAnswered) {
        this.clearBattleTimer(payload.battleId);
        // Brief 900ms synchronized pause so both players see both answers locked, then advance
        setTimeout(async () => {
          try {
            const advanceRes = await this.battlesService.advanceBattleQuestion(
              payload.battleId,
              submission.questionIndex,
            );
            if (advanceRes) {
              await this.broadcastAdvance(payload.battleId, advanceRes);
            }
          } catch (err: any) {
            this.logger.error(`Advance after submit error: ${err.message}`);
          }
        }, 900);
      }

      return { ok: true, questionIndex: submission.questionIndex };
    } catch (err: any) {
      return { ok: false, error: err.message || 'Could not submit answer' };
    }
  }
}
