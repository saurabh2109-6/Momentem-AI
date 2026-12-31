import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ChatService } from './chat.service';
import { RegisterKeysDto, CreateRoomDto, SendMessageDto, EditMessageDto, ReactMessageDto } from './dto/keys.dto';
import { FirebaseAuthGuard } from '../auth/guards/firebase-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';

@Controller('chat')
@UseGuards(FirebaseAuthGuard)
export class ChatController {
  constructor(private chatService: ChatService) {}

  @Post('keys')
  async registerKeys(
    @GetUser('id') userId: string,
    @Body() dto: RegisterKeysDto,
  ) {
    return this.chatService.registerKeys(userId, dto);
  }

  @Get('keys/:recipientId')
  async getKeyBundle(@Param('recipientId') recipientId: string) {
    return this.chatService.getKeyBundle(recipientId);
  }

  @Post('rooms')
  async createRoom(
    @GetUser('id') userId: string,
    @Body() dto: CreateRoomDto,
  ) {
    return this.chatService.createRoom(userId, dto);
  }

  @Get('rooms')
  async getRooms(@GetUser('id') userId: string) {
    return this.chatService.listRooms(userId);
  }

  @Get('rooms/:roomId/messages')
  async getMessages(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
    @Query('since') since?: string,
    @Query('before') before?: string,
    @Query('syncMeta') syncMeta?: string,
  ) {
    return this.chatService.listMessages(userId, roomId, since, syncMeta === '1', before);
  }

  @Post('rooms/:roomId/messages')
  async sendMessage(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendMessage(userId, roomId, dto);
  }

  @Delete('rooms/:roomId/messages/:messageId')
  async deleteMessage(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
    @Param('messageId') messageId: string,
  ) {
    return this.chatService.deleteMessage(userId, roomId, messageId);
  }

  @Post('rooms/:roomId/messages/:messageId/view-once')
  async markViewOnceViewed(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
    @Param('messageId') messageId: string,
  ) {
    return this.chatService.markViewOnceViewed(userId, roomId, messageId);
  }

  @Patch('rooms/:roomId/messages/:messageId')
  async editMessage(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
    @Param('messageId') messageId: string,
    @Body() dto: EditMessageDto,
  ) {
    return this.chatService.editMessage(userId, roomId, messageId, dto);
  }

  @Post('rooms/:roomId/messages/:messageId/react')
  async toggleReaction(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
    @Param('messageId') messageId: string,
    @Body() dto: ReactMessageDto,
  ) {
    return this.chatService.toggleReaction(userId, roomId, messageId, dto.emoji);
  }

  @Post('rooms/:roomId/messages/:messageId/pin')
  async togglePin(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
    @Param('messageId') messageId: string,
  ) {
    return this.chatService.togglePin(userId, roomId, messageId);
  }

  @Post('rooms/:roomId/read')
  async markRoomRead(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
  ) {
    return this.chatService.markRoomRead(userId, roomId);
  }

  @Post('rooms/:roomId/typing')
  async setTyping(
    @GetUser('id') userId: string,
    @Param('roomId') roomId: string,
    @Body() body: { isTyping: boolean },
  ) {
    return this.chatService.emitTyping(userId, roomId, Boolean(body?.isTyping));
  }

  @Get('call/ice-servers')
  async getIceServers() {
    return this.chatService.getIceServers();
  }

  @Post('call/signal')
  async sendCallSignal(
    @GetUser('id') userId: string,
    @Body()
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
    return this.chatService.sendCallSignal(userId, body);
  }

  @Get('call/signals')
  async popCallSignals(@GetUser('id') userId: string) {
    return this.chatService.popCallSignals(userId);
  }
}
