'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Loader2, MessageSquare, Swords, X } from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';
import { decryptRoomText } from '@/utils/chatCrypto';
import { UserAvatar, formatDisplayName } from '@/components/ui/UiKit';
import {
  playChallengeChime,
  playMessageChime,
  showBrowserNotification,
} from '@/utils/sounds';

interface IncomingChallengeToast {
  id: string;
  examName: string;
  subjectName: string;
  difficulty: string;
  questionCount: number;
  timePerQuestionSec: number;
  sender?: {
    displayName?: string;
    username?: string;
    avatarUrl?: string | null;
  } | null;
}

interface IncomingMessageToast {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string | null;
  preview: string;
  sentAt: string;
}

declare global {
  interface Window {
    __momentumActiveRoomId?: string | null;
  }
}

const PUBLIC_PATHS = new Set(['/', '/auth', '/login', '/signup', '/forgot-password']);

function getMyUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = JSON.parse(localStorage.getItem('momentum_user') || '{}');
    return raw?.id || null;
  } catch {
    return null;
  }
}

function isRoomMuted(roomId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = JSON.parse(localStorage.getItem('momentum_chat_muted_rooms') || '[]');
    return Array.isArray(raw) && raw.includes(roomId);
  } catch {
    return false;
  }
}

export function RealtimeChallengeBanner() {
  const pathname = usePathname();
  const router = useRouter();
  const [incomingChallenge, setIncomingChallenge] = useState<IncomingChallengeToast | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const [messageToasts, setMessageToasts] = useState<IncomingMessageToast[]>([]);

  const seenChallengeIdsRef = useRef<Set<string>>(new Set());
  const seenMessageKeysRef = useRef<Set<string>>(new Set());
  const baselineReadyRef = useRef(false);
  const dismissTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const myUserIdRef = useRef<string | null>(null);

  const isAuthPage = PUBLIC_PATHS.has(pathname);

  const pushMessageToast = (toast: IncomingMessageToast) => {
    // Skip messages sent by me, muted rooms, or for the chat room currently open in the foreground
    const myId = myUserIdRef.current || getMyUserId();
    if (myId && toast.senderId === myId) return;
    if (isRoomMuted(toast.roomId)) return;
    if (typeof window !== 'undefined' && window.__momentumActiveRoomId === toast.roomId) return;
    if (seenMessageKeysRef.current.has(toast.id)) return;
    seenMessageKeysRef.current.add(toast.id);

    playMessageChime();
    showBrowserNotification(
      `Message from ${toast.senderName}`,
      toast.preview,
    );

    setMessageToasts((prev) => {
      const next = [...prev.filter((t) => t.id !== toast.id), toast];
      return next.slice(-3);
    });

    const existing = dismissTimersRef.current.get(toast.id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      setMessageToasts((prev) => prev.filter((t) => t.id !== toast.id));
      dismissTimersRef.current.delete(toast.id);
    }, 8000);
    dismissTimersRef.current.set(toast.id, timer);
  };

  useEffect(() => {
    if (isAuthPage) return;
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) return;

    myUserIdRef.current = getMyUserId();
    let cancelled = false;

    const showChallenge = (challenge: IncomingChallengeToast) => {
      if (!challenge?.id) return;
      if (pathname.startsWith('/studymate/battles/')) return;
      if (seenChallengeIdsRef.current.has(challenge.id)) return;
      seenChallengeIdsRef.current.add(challenge.id);
      playChallengeChime();
      showBrowserNotification(
        'Quiz Battle Challenge',
        `${challenge.sender?.displayName || challenge.sender?.username || 'A friend'} challenged you (${challenge.examName})`,
      );
      setIncomingChallenge(challenge);
    };

    // --- 1. Socket.IO Instant Real-Time Listeners ---
    const socket = getBattleSocket();

    const onChallengeReceived = (challenge: IncomingChallengeToast) => {
      showChallenge(challenge);
    };

    const onChallengeAccepted = (payload: { battleId?: string }) => {
      if (payload?.battleId && !pathname.startsWith(`/studymate/battles/${payload.battleId}`)) {
        router.push(`/studymate/battles/${payload.battleId}`);
      }
    };

    const onChatMessage = async (msg: any) => {
      if (!msg?.id || !msg?.roomId || !msg?.senderId) return;
      const myId = myUserIdRef.current || getMyUserId();
      if (myId && msg.senderId === myId) return;
      if (typeof window !== 'undefined' && window.__momentumActiveRoomId === msg.roomId) {
        seenMessageKeysRef.current.add(msg.id);
        return;
      }
      if (seenMessageKeysRef.current.has(msg.id)) return;
      if (isRoomMuted(msg.roomId)) {
        seenMessageKeysRef.current.add(msg.id);
        return;
      }

      let preview = msg.isMedia
        ? msg.mediaType === 'audio'
          ? '🎤 Voice message'
          : msg.mediaType === 'file'
            ? `📎 ${msg.fileName || 'Document'}`
            : msg.isViewOnce
              ? '📷 View-once photo'
              : '📷 Photo'
        : 'Sent you a message';
      if (!msg.isMedia && msg.encryptedBody && msg.nonce && Array.isArray(msg.participants)) {
        const res = await decryptRoomText(msg.encryptedBody, msg.nonce, msg.roomId, msg.participants);
        if (res.text) preview = res.text;
      }

      if (cancelled) return;
      pushMessageToast({
        id: msg.id,
        roomId: msg.roomId,
        senderId: msg.senderId,
        senderName: msg.senderName || 'A friend',
        preview: preview.length > 90 ? `${preview.slice(0, 87)}...` : preview,
        sentAt: msg.sentAt || new Date().toISOString(),
      });
    };

    if (socket) {
      socket.on('challenge:received', onChallengeReceived);
      socket.on('challenge:accepted', onChallengeAccepted);
      socket.on('chat:message', onChatMessage);
    }

    // --- 2. Lightweight Non-Overlapping Fallback Sync (paused when tab hidden) ---
    let chalInFlight = false;
    let msgInFlight = false;

    const checkPendingChallenges = async () => {
      if (cancelled || chalInFlight || document.visibilityState !== 'visible') return;
      if (pathname.startsWith('/studymate/battles/')) return;
      chalInFlight = true;
      try {
        const res = await api.get('/studymate/challenges');
        const incomingList = Array.isArray(res.data?.incoming) ? res.data.incoming : [];
        const pending = incomingList.find(
          (c: any) => c.status === 'PENDING' && !seenChallengeIdsRef.current.has(c.id),
        );
        if (pending && !cancelled) {
          showChallenge(pending);
        }
      } catch {
        // Silent — handled globally by api interceptor on 401
      } finally {
        chalInFlight = false;
      }
    };

    const checkNewMessages = async () => {
      if (cancelled || msgInFlight || document.visibilityState !== 'visible') return;
      msgInFlight = true;
      try {
        const res = await api.get('/chat/rooms');
        const rooms = Array.isArray(res.data) ? res.data : [];
        const myId = myUserIdRef.current || getMyUserId();

        if (!baselineReadyRef.current) {
          // Seed existing latest messages so old history does not pop up on page load
          for (const room of rooms) {
            const key = room?.lastMessage?.messageId || `${room.id}:${room?.lastMessage?.sentAt || ''}`;
            if (room?.lastMessage?.sentAt) {
              seenMessageKeysRef.current.add(key);
            }
          }
          baselineReadyRef.current = true;
          return;
        }

        for (const room of rooms) {
          const last = room?.lastMessage;
          if (!last?.sentAt || !last?.senderId) continue;
          if (myId && last.senderId === myId) continue;
          const dedupeKey = last.messageId || `${room.id}:${last.sentAt}`;
          if (typeof window !== 'undefined' && window.__momentumActiveRoomId === room.id) {
            seenMessageKeysRef.current.add(dedupeKey);
            continue;
          }
          if (seenMessageKeysRef.current.has(dedupeKey)) continue;
          if (isRoomMuted(room.id)) {
            seenMessageKeysRef.current.add(dedupeKey);
            continue;
          }

          const recipient = Array.isArray(room.recipients)
            ? room.recipients.find((r: any) => r.userId === last.senderId) || room.recipients[0]
            : null;
          const senderName =
            last.senderName || recipient?.displayName || recipient?.username || 'A friend';

          let preview = last.isMedia
            ? last.mediaType === 'audio'
              ? '🎤 Voice message'
              : last.mediaType === 'file'
                ? '📎 Document'
                : last.isViewOnce
                  ? '📷 View-once photo'
                  : '📷 Photo'
            : 'Sent you a message';
          if (!last.isMedia && last.encryptedBody && last.nonce && Array.isArray(room.participants)) {
            const decrypted = await decryptRoomText(
              last.encryptedBody,
              last.nonce,
              room.id,
              room.participants,
            );
            if (decrypted.text) preview = decrypted.text;
          }

          if (cancelled) return;
          pushMessageToast({
            id: dedupeKey,
            roomId: room.id,
            senderId: last.senderId,
            senderName: formatDisplayName(senderName, 'Friend'),
            senderAvatarUrl: recipient?.avatarUrl || null,
            preview: preview.length > 90 ? `${preview.slice(0, 87)}...` : preview,
            sentAt: last.sentAt,
          });
        }
      } catch {
        // Silent
      } finally {
        msgInFlight = false;
      }
    };

    // Initial baseline load (non-blocking)
    checkNewMessages();
    checkPendingChallenges();

    const msgTimer = setInterval(checkNewMessages, 8000);
    const chalTimer = setInterval(checkPendingChallenges, 15000);

    return () => {
      cancelled = true;
      clearInterval(msgTimer);
      clearInterval(chalTimer);
      if (socket) {
        socket.off('challenge:received', onChallengeReceived);
        socket.off('challenge:accepted', onChallengeAccepted);
        socket.off('chat:message', onChatMessage);
      }
    };
  }, [isAuthPage, pathname, router]);

  useEffect(() => {
    const timers = dismissTimersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  if (isAuthPage || (!incomingChallenge && messageToasts.length === 0)) return null;

  const dismissMessage = (id: string) => {
    const timer = dismissTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      dismissTimersRef.current.delete(id);
    }
    setMessageToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const openChatFromToast = (toast: IncomingMessageToast) => {
    dismissMessage(toast.id);
    if (pathname === '/dashboard') {
      window.dispatchEvent(
        new CustomEvent('momentum:open-chat', {
          detail: { friendId: toast.senderId, roomId: toast.roomId },
        }),
      );
      return;
    }
    router.push(`/dashboard?view=chat&friend=${encodeURIComponent(toast.senderId)}`);
  };

  const handleAccept = async () => {
    if (!incomingChallenge) return;
    setIsAccepting(true);
    try {
      const res = await api.post(`/studymate/challenges/${incomingChallenge.id}/accept`);
      const battleId = res.data?.battleId as string | undefined;
      setIncomingChallenge(null);
      if (battleId) {
        router.push(`/studymate/battles/${battleId}`);
      }
    } catch {
      setIncomingChallenge(null);
      router.push('/studymate/challenges');
    } finally {
      setIsAccepting(false);
    }
  };

  const handleReject = async () => {
    if (!incomingChallenge) return;
    const challengeId = incomingChallenge.id;
    setIncomingChallenge(null);
    try {
      await api.post(`/studymate/challenges/${challengeId}/reject`);
    } catch {
      // ignore if already handled
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100%-2.5rem)] flex flex-col gap-3 pointer-events-none">
      <AnimatePresence>
        {messageToasts.map((toast) => (
          <motion.div
            key={`msg-${toast.id}`}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="pointer-events-auto rounded-2xl border border-white/[0.10] bg-[#171E2E] p-3.5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {toast.senderAvatarUrl ? (
                  <UserAvatar
                    name={toast.senderName}
                    src={toast.senderAvatarUrl}
                    size="sm"
                    borderTone="border-[#171E2E]"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#202A3D] border border-white/[0.08] flex items-center justify-center text-[#7C9BFF] shrink-0">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#7C9BFF]">
                    New message
                  </p>
                  <p className="text-sm font-semibold text-[#E2E8F0] truncate">
                    {toast.senderName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => dismissMessage(toast.id)}
                className="text-[#94A3B8] hover:text-[#E2E8F0] p-1 shrink-0 cursor-pointer"
                aria-label="Dismiss message notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-[#94A3B8] line-clamp-2 break-words">
              {toast.preview}
            </p>

            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={() => openChatFromToast(toast)}
                className="flex-1 h-8 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-semibold transition-all active:scale-95 cursor-pointer"
              >
                Reply
              </button>
              <button
                onClick={() => dismissMessage(toast.id)}
                className="px-3 h-8 rounded-xl bg-[#202A3D] border border-white/[0.08] text-xs font-medium text-[#E2E8F0] hover:border-[#7C9BFF]/30 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </motion.div>
        ))}

        {incomingChallenge && (
          <motion.div
            key={`chal-${incomingChallenge.id}`}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="pointer-events-auto rounded-2xl border border-white/[0.10] bg-[#171E2E] p-3.5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {incomingChallenge.sender?.avatarUrl ? (
                  <UserAvatar
                    name={incomingChallenge.sender?.displayName || incomingChallenge.sender?.username || 'Friend'}
                    src={incomingChallenge.sender.avatarUrl}
                    size="sm"
                    borderTone="border-[#171E2E]"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#202A3D] border border-white/[0.08] flex items-center justify-center text-[#E6CFA8] shrink-0">
                    <Swords className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#F6C87E]">
                    Quiz battle invite
                  </p>
                  <p className="text-sm font-semibold text-[#E2E8F0] truncate">
                    {formatDisplayName(
                      incomingChallenge.sender?.displayName ||
                        incomingChallenge.sender?.username ||
                        'A friend',
                    )}{' '}
                    challenged you
                  </p>
                </div>
              </div>
              <button
                onClick={handleReject}
                className="text-[#94A3B8] hover:text-[#E2E8F0] p-1 shrink-0 cursor-pointer"
                aria-label="Dismiss challenge"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-[#94A3B8]">
              {incomingChallenge.examName} &middot; {incomingChallenge.subjectName} &middot;{' '}
              {incomingChallenge.difficulty} &middot; {incomingChallenge.questionCount}Q (
              {incomingChallenge.timePerQuestionSec}s/Q)
            </p>

            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={handleAccept}
                disabled={isAccepting}
                className="flex-1 h-8 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-all active:scale-95 cursor-pointer"
              >
                {isAccepting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                {isAccepting ? 'Starting...' : 'Accept'}
              </button>
              <button
                onClick={handleReject}
                disabled={isAccepting}
                className="px-3 h-8 rounded-xl bg-[#202A3D] border border-white/[0.08] text-xs font-medium text-[#E2E8F0] hover:border-[#7C9BFF]/30 cursor-pointer"
              >
                Decline
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
