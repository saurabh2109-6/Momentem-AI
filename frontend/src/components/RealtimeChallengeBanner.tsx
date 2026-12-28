'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Swords, X, Check, Loader2 } from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';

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
  } | null;
}

export function RealtimeChallengeBanner() {
  const pathname = usePathname();
  const router = useRouter();
  const [incoming, setIncoming] = useState<IncomingChallengeToast | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);

  useEffect(() => {
    if (
      pathname === '/' ||
      pathname === '/auth' ||
      pathname === '/login' ||
      pathname === '/signup' ||
      pathname === '/forgot-password'
    ) {
      return;
    }

    const socket = getBattleSocket();
    if (!socket) return;

    const onReceived = (challenge: IncomingChallengeToast) => {
      setIncoming(challenge);
    };

    const onAccepted = (payload: { battleId?: string }) => {
      if (payload?.battleId && !pathname.startsWith(`/studymate/battles/${payload.battleId}`)) {
        router.push(`/studymate/battles/${payload.battleId}`);
      }
    };

    socket.on('challenge:received', onReceived);
    socket.on('challenge:accepted', onAccepted);

    return () => {
      socket.off('challenge:received', onReceived);
      socket.off('challenge:accepted', onAccepted);
    };
  }, [pathname, router]);

  if (!incoming) return null;

  const handleAccept = async () => {
    setIsAccepting(true);
    try {
      const res = await api.post(`/studymate/challenges/${incoming.id}/accept`);
      const battleId = res.data?.battleId as string | undefined;
      setIncoming(null);
      if (battleId) {
        router.push(`/studymate/battles/${battleId}`);
      }
    } catch {
      setIncoming(null);
      router.push('/studymate/challenges');
    } finally {
      setIsAccepting(false);
    }
  };

  const handleReject = async () => {
    const challengeId = incoming.id;
    setIncoming(null);
    try {
      await api.post(`/studymate/challenges/${challengeId}/reject`);
    } catch {
      // ignore if already handled
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100%-2.5rem)] rounded-2xl border border-primary/40 bg-[#0b1024]/98 p-4 shadow-2xl shadow-primary/20">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-secondary flex items-center justify-center text-white shrink-0">
            <Swords className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Live Quiz Battle Challenge
            </p>
            <p className="text-sm font-semibold text-white">
              {incoming.sender?.displayName || incoming.sender?.username || 'A friend'} challenged you
            </p>
          </div>
        </div>
        <button
          onClick={handleReject}
          className="text-slate-400 hover:text-white p-1"
          aria-label="Dismiss challenge"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="mt-2.5 text-xs text-slate-300">
        {incoming.examName} &middot; {incoming.subjectName} &middot; {incoming.difficulty} &middot;{' '}
        {incoming.questionCount}Q ({incoming.timePerQuestionSec}s/Q)
      </p>

      <div className="mt-3 flex items-center gap-2">
        <button
          onClick={handleAccept}
          disabled={isAccepting}
          className="flex-1 h-9 rounded-xl bg-gradient-to-r from-primary to-secondary text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50"
        >
          {isAccepting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          {isAccepting ? 'Preparing Quiz...' : 'Accept Battle'}
        </button>
        <button
          onClick={handleReject}
          disabled={isAccepting}
          className="px-3 h-9 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-300 hover:bg-white/10"
        >
          Decline
        </button>
      </div>
    </div>
  );
}
