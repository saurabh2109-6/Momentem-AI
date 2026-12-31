'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Clock, Loader2, ShieldCheck, Swords } from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';
import { StudyMateShell } from '@/components/StudyMateShell';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizeQuestionLanguage, type SupportedLanguageCode } from '@/utils/i18n';
import { AnimatedProgressBar, SpotlightCard } from '@/components/ui/MotionPrimitives';
import { UserAvatar, formatDisplayName } from '@/components/ui/UiKit';

interface BattleParticipant {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isReady: boolean;
  score: number;
  correctCount: number;
  hasAnsweredCurrent: boolean;
}

interface BattleQuestion {
  id: string;
  orderIndex: number;
  questionType: 'MCQ' | 'MULTI_SELECT' | 'TRUE_FALSE' | 'NUMERICAL';
  statement: string;
  options: string[];
  difficulty: string;
  topicName: string;
}

interface BattleStatePayload {
  battle: {
    id: string;
    status: 'WAITING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
    currentQuestionIndex: number;
    totalQuestions: number;
    timePerQuestionSec: number;
    remainingMs: number;
    language?: string;
  };
  quiz: {
    title: string;
    examName: string;
    subjectName: string;
    difficulty: string;
  };
  participants: BattleParticipant[];
  submittedUserIdsForCurrent: string[];
  currentQuestion: BattleQuestion | null;
}

export default function LiveBattleArenaPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const battleId = params.id;

  const [state, setState] = useState<BattleStatePayload | null>(null);
  const [myUserId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const rawUser = JSON.parse(localStorage.getItem('momentum_user') || '{}');
      return rawUser?.id || '';
    } catch {
      return '';
    }
  });
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [selectedAnswer, setSelectedAnswer] = useState<unknown>(null);
  const [hasSubmittedCurrent, setHasSubmittedCurrent] = useState(false);
  const [opponentSubmitted, setOpponentSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { setLanguage } = useLanguage();
  const [battleDisplayLang, setBattleDisplayLang] = useState<SupportedLanguageCode>('en');
  const [translationCache, setTranslationCache] = useState<
    Partial<Record<SupportedLanguageCode, Record<string, { statement: string; options: string[] }>>>
  >({});
  const [translating, setTranslating] = useState(false);
  const currentQuestionIdRef = useRef<string | null>(null);
  const advancingRef = useRef(false);
  const initializedLangRef = useRef(false);

  const applySyncedState = useCallback(
    (nextState: BattleStatePayload, uid: string) => {
      if (nextState.battle.status === 'COMPLETED') {
        router.replace(`/studymate/battles/${battleId}/results`);
        return;
      }

      const nextQId = nextState.currentQuestion?.id ?? null;
      if (currentQuestionIdRef.current && nextQId && nextQId !== currentQuestionIdRef.current) {
        setSelectedAnswer(null);
      }
      currentQuestionIdRef.current = nextQId;

      setState(nextState);
      if (!initializedLangRef.current && nextState.battle?.language) {
        initializedLangRef.current = true;
        setBattleDisplayLang(normalizeQuestionLanguage(nextState.battle.language));
      }
      setSecondsLeft(Math.max(0, Math.ceil((nextState.battle.remainingMs || 0) / 1000)));

      const submittedSet = new Set(nextState.submittedUserIdsForCurrent || []);
      setHasSubmittedCurrent(submittedSet.has(uid));
      const opp = nextState.participants.find((p) => p.userId !== uid);
      setOpponentSubmitted(opp ? submittedSet.has(opp.userId) : false);
    },
    [battleId, router],
  );

  const fetchBattleState = useCallback(async () => {
    try {
      const res = await api.get(`/studymate/battles/${battleId}`);
      applySyncedState(res.data, myUserId);
    } catch {
      // Keep current state on transient poll error
    }
  }, [applySyncedState, battleId, myUserId]);

  useEffect(() => {
    const userIdLocal = myUserId;

    api
      .get(`/studymate/battles/${battleId}`)
      .then((res) => applySyncedState(res.data, userIdLocal))
      .catch(() => setError('Could not load battle arena.'));

    const socket = getBattleSocket();

    const joinAndSync = () => {
      socket?.emit('battle:join', { battleId });
    };

    const onSync = (payload: BattleStatePayload) => {
      applySyncedState(payload, userIdLocal);
    };

    const onNextQuestion = (payload: BattleStatePayload) => {
      setSelectedAnswer(null);
      applySyncedState(payload, userIdLocal);
    };

    const onAnswerStatus = (evt: { userId: string; questionIndex: number }) => {
      if (evt.userId === userIdLocal) {
        setHasSubmittedCurrent(true);
      } else {
        setOpponentSubmitted(true);
      }
    };

    const onCompleted = () => {
      router.replace(`/studymate/battles/${battleId}/results`);
    };

    if (socket) {
      socket.on('connect', joinAndSync);
      socket.on('battle:state_sync', onSync);
      socket.on('battle:started', onSync);
      socket.on('battle:next_question', onNextQuestion);
      socket.on('battle:answer_status', onAnswerStatus);
      socket.on('battle:completed', onCompleted);
      if (socket.connected) {
        joinAndSync();
      }
    }

    // Serverless-safe sync poll guarantees both players stay synchronized across instances
    const syncTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchBattleState();
      }
    }, 1500);

    return () => {
      clearInterval(syncTimer);
      if (socket) {
        socket.off('connect', joinAndSync);
        socket.off('battle:state_sync', onSync);
        socket.off('battle:started', onSync);
        socket.off('battle:next_question', onNextQuestion);
        socket.off('battle:answer_status', onAnswerStatus);
        socket.off('battle:completed', onCompleted);
      }
    };
  }, [applySyncedState, battleId, fetchBattleState, myUserId, router]);

  useEffect(() => {
    if (!state || state.battle.status !== 'IN_PROGRESS') return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0 && !advancingRef.current) {
          advancingRef.current = true;
          api
            .post(`/studymate/battles/${battleId}/advance`)
            .then((res) => {
              if (res.data?.state) applySyncedState(res.data.state, myUserId);
            })
            .catch(() => {
              // Next sync poll will reconcile
            })
            .finally(() => {
              setTimeout(() => {
                advancingRef.current = false;
              }, 1200);
            });
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [applySyncedState, battleId, myUserId, state]);

  const handleReady = async () => {
    setError(null);
    try {
      const res = await api.post(`/studymate/battles/${battleId}/ready`);
      if (res.data?.state) {
        applySyncedState(res.data.state, myUserId);
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setError(typeof msg === 'string' ? msg : 'Could not signal ready state.');
    }
  };

  const handleSubmitAnswer = async () => {
    const q = state?.currentQuestion;
    if (!q || hasSubmittedCurrent || submitting) return;
    if (
      selectedAnswer === null ||
      selectedAnswer === undefined ||
      (typeof selectedAnswer === 'string' && selectedAnswer.trim() === '') ||
      (Array.isArray(selectedAnswer) && selectedAnswer.length === 0)
    ) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await api.post(`/studymate/battles/${battleId}/answer`, {
        questionId: q.id,
        submittedAnswer: selectedAnswer,
      });
      setHasSubmittedCurrent(true);
      if (res.data?.state) {
        applySyncedState(res.data.state, myUserId);
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      const errText = Array.isArray(msg) ? msg.join(' • ') : String(msg || '');
      // Re-sync smoothly if already answered, expired, or moved ahead
      if (
        err?.response?.status === 409 ||
        (err?.response?.status === 400 && /expired|not match/i.test(errText))
      ) {
        setHasSubmittedCurrent(true);
        void fetchBattleState();
      } else {
        setError(errText || 'Failed to submit answer. Please try again.');
        void fetchBattleState();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBattleLanguageSwitch = async (targetCode: SupportedLanguageCode) => {
    const normalized = normalizeQuestionLanguage(targetCode);
    setBattleDisplayLang(normalized);
    void setLanguage(normalized, true);

    const baseLang = normalizeQuestionLanguage(state?.battle?.language);
    if (normalized === baseLang) {
      setError(null);
      return;
    }

    if (translationCache[normalized] && state?.currentQuestion && translationCache[normalized]?.[state.currentQuestion.id]) {
      setError(null);
      return;
    }

    setTranslating(true);
    setError(null);
    try {
      const res = await api.post(`/studymate/battles/${battleId}/translate`, {
        targetLanguage: normalized,
      });
      const items: Array<{ id: string; statement: string; options: string[] }> =
        Array.isArray(res.data?.items) ? res.data.items : [];
      setTranslationCache((prev) => ({
        ...prev,
        [normalized]: Object.fromEntries(items.map((it) => [it.id, it])),
      }));
    } catch {
      setError('Could not translate battle questions right now.');
    } finally {
      setTranslating(false);
    }
  };

  if (!state) {
    return (
      <StudyMateShell
        title="Multiplayer Battle Arena"
        subtitle="Synchronizing room via Socket.IO..."
      >
        <div className="h-72 rounded-2xl bg-white/5 border border-white/10 animate-pulse flex items-center justify-center">
          {error ? (
            <p className="text-[#F29B9B] text-sm">{error}</p>
          ) : (
            <Loader2 className="w-6 h-6 animate-spin text-[#93AEFF]" />
          )}
        </div>
      </StudyMateShell>
    );
  }

  const baseLang = normalizeQuestionLanguage(state.battle?.language);
  const activeTranslations =
    battleDisplayLang !== baseLang ? translationCache[battleDisplayLang] || {} : {};
  const me = state.participants.find((p) => p.userId === myUserId) || state.participants[0];
  const opponent = state.participants.find((p) => p.userId !== me?.userId) || state.participants[1];
  const q = state.currentQuestion;
  const maxTime = Math.max(1, state.battle.timePerQuestionSec || 30);

  return (
    <StudyMateShell
      title={state.quiz.title}
      subtitle={`${state.quiz.examName} • ${state.quiz.subjectName} • ${state.quiz.difficulty}`}
      headerAction={
        <div className="flex items-center gap-2.5 flex-wrap">
          <LanguageSelector
            compact
            value={battleDisplayLang}
            loading={translating}
            onChange={handleBattleLanguageSwitch}
            ariaLabel="Switch battle question language between English and Hindi"
          />
          {state.battle.status === 'IN_PROGRESS' && (
            <div
              className={`px-4 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 ${
                secondsLeft <= 8
                  ? 'bg-[#F29B9B]/20 border-[#F29B9B]/45 text-[#F29B9B] animate-pulse'
                  : 'bg-amber-500/15 border-amber-500/35 text-[#F6C87E]'
              }`}
            >
              <Clock className="w-4 h-4" />
              {secondsLeft}s
            </div>
          )}
        </div>
      }
    >
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="mb-4 p-3 rounded-xl bg-[#F29B9B]/10 border border-[#F29B9B]/30 text-xs text-[#F29B9B]"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scoreboard Header */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6 items-center">
        {me && (
          <SpotlightCard className="p-4 border-[#7C9BFF]/35 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <UserAvatar
                name={me.displayName}
                src={me.avatarUrl}
                size="md"
                borderTone="border-[#171E2E]"
              />
              <div>
                <p className="text-xs font-bold text-[#E2E8F0]">
                  {formatDisplayName(me.displayName)} (You)
                </p>
                <p className="text-[11px] text-[#94A3B8]">@{me.username}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xl font-extrabold text-[#93AEFF] font-mono">{me.score}</p>
              <p className="text-[10px] text-slate-400">
                {hasSubmittedCurrent ? 'Answer submitted' : 'Answering'}
              </p>
            </div>
          </SpotlightCard>
        )}

        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-xs font-bold text-slate-200">
            <Swords className="w-3.5 h-3.5 text-slate-200" />
            Question {state.battle.currentQuestionIndex + 1} / {state.battle.totalQuestions}
          </div>
          <AnimatedProgressBar
            value={state.battle.currentQuestionIndex + 1}
            max={Math.max(1, state.battle.totalQuestions)}
            tone="arctic"
            heightClass="h-2"
            className="max-w-xs mx-auto"
          />
          {state.battle.status === 'IN_PROGRESS' && (
            <AnimatedProgressBar
              value={secondsLeft}
              max={maxTime}
              tone={secondsLeft <= 8 ? 'coral' : 'amber'}
              heightClass="h-1"
              className="max-w-xs mx-auto"
              delay={0}
            />
          )}
        </div>

        {opponent && (
          <SpotlightCard
            className="p-4 flex items-center justify-between"
            spotlightColor="rgba(124,155,255,0.2)"
          >
            <div className="flex items-center gap-3">
              <UserAvatar
                name={opponent.displayName}
                src={opponent.avatarUrl}
                size="md"
                borderTone="border-[#171E2E]"
              />
              <div>
                <p className="text-xs font-bold text-[#E2E8F0]">
                  {formatDisplayName(opponent.displayName)}
                </p>
                <p className="text-[11px] text-[#94A3B8]">@{opponent.username}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xl font-extrabold text-slate-200 font-mono">{opponent.score}</p>
              <p className="text-[10px] text-[#6EE7B7]">
                {opponentSubmitted ? 'Answer submitted' : 'Thinking...'}
              </p>
            </div>
          </SpotlightCard>
        )}
      </div>

      {state.battle.status === 'WAITING' ? (
        <SpotlightCard hoverLift={false} className="p-8 text-center space-y-5">
          <ShieldCheck className="w-10 h-10 text-[#93AEFF] mx-auto animate-float" />
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-white">Battle Lobby Ready Check</h2>
            <p className="text-xs text-slate-400">
              Both players receive identical AI-generated questions and synchronized server clocks.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-4 text-xs">
            {state.participants.map((p) => (
              <span
                key={p.userId}
                className={`px-3.5 py-2 rounded-xl border font-bold transition-all ${
                  p.isReady
                    ? 'bg-[#6EE7B7]/14 border-[#6EE7B7]/35 text-[#6EE7B7]'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {p.displayName}: {p.isReady ? 'Ready ✓' : 'Waiting'}
              </span>
            ))}
          </div>
          <motion.button
            whileHover={{ scale: me?.isReady ? 1 : 1.02 }}
            whileTap={{ scale: me?.isReady ? 1 : 0.98 }}
            onClick={handleReady}
            disabled={Boolean(me?.isReady)}
            className="btn-shimmer px-7 py-3 rounded-xl bg-gradient-to-r bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-sm font-bold disabled:opacity-50 cursor-pointer"
          >
            {me?.isReady ? 'Waiting for Opponent...' : 'I am Ready — Start Battle'}
          </motion.button>
        </SpotlightCard>
      ) : q ? (
        <SpotlightCard hoverLift={false} className="p-5 sm:p-7 space-y-5 overflow-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${q.id}-${battleDisplayLang}`}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-[#7C9BFF]/12 border border-[#7C9BFF]/28 text-[#93AEFF] font-bold">
                  {q.topicName} &middot; {q.questionType}
                </span>
                {hasSubmittedCurrent && (
                  <span className="inline-flex items-center gap-1.5 text-[#6EE7B7] font-bold">
                    <CheckCircle2 className="w-4 h-4" /> Answer submitted — waiting for next sync...
                  </span>
                )}
              </div>

              <h2 className="text-base sm:text-lg font-semibold text-white leading-relaxed">
                {activeTranslations[q.id]?.statement || q.statement}
              </h2>

              {q.questionType === 'NUMERICAL' ? (
                <input
                  type="text"
                  disabled={hasSubmittedCurrent}
                  value={String(selectedAnswer ?? '')}
                  onChange={(e) => setSelectedAnswer(e.target.value)}
                  placeholder="Enter numeric value..."
                  className="w-full sm:w-72 h-11 px-4 rounded-xl glass-input text-sm text-white font-mono disabled:opacity-60"
                />
              ) : (
                <div className="space-y-2.5">
                  {q.options.map((canonicalOpt, idx) => {
                    const displayOpt = activeTranslations[q.id]?.options?.[idx] || canonicalOpt;
                    const isSelected =
                      q.questionType === 'MULTI_SELECT'
                        ? Array.isArray(selectedAnswer) && selectedAnswer.includes(canonicalOpt)
                        : selectedAnswer === canonicalOpt;
                    return (
                      <motion.button
                        key={canonicalOpt}
                        type="button"
                        whileHover={hasSubmittedCurrent ? undefined : { x: 4 }}
                        whileTap={hasSubmittedCurrent ? undefined : { scale: 0.99 }}
                        disabled={hasSubmittedCurrent}
                        onClick={() => {
                          if (q.questionType === 'MULTI_SELECT') {
                            const prev = Array.isArray(selectedAnswer)
                              ? (selectedAnswer as string[])
                              : [];
                            setSelectedAnswer(
                              prev.includes(canonicalOpt)
                                ? prev.filter((x) => x !== canonicalOpt)
                                : [...prev, canonicalOpt],
                            );
                          } else {
                            setSelectedAnswer(canonicalOpt);
                          }
                        }}
                        className={`w-full text-left p-4 rounded-xl border transition-all flex items-center gap-3 text-sm cursor-pointer disabled:cursor-not-allowed ${
                          isSelected
                            ? 'bg-[#7C9BFF]/18 border-[#7C9BFF] text-[#E2E8F0] font-semibold'
                            : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.07]'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                            isSelected
                              ? 'bg-[#202A3D] border border-white/10 text-white'
                              : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span>{displayOpt}</span>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="sticky bottom-3 pt-3 flex justify-end z-10">
            <motion.button
              type="button"
              whileHover={{ scale: hasSubmittedCurrent || submitting ? 1 : 1.02 }}
              whileTap={{ scale: hasSubmittedCurrent || submitting ? 1 : 0.98 }}
              disabled={
                hasSubmittedCurrent ||
                submitting ||
                selectedAnswer === null ||
                selectedAnswer === undefined ||
                (typeof selectedAnswer === 'string' && selectedAnswer.trim() === '') ||
                (Array.isArray(selectedAnswer) && selectedAnswer.length === 0)
              }
              onClick={handleSubmitAnswer}
              className="btn-shimmer w-full sm:w-auto px-7 h-11 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold shadow-lg disabled:opacity-45 cursor-pointer"
            >
              {hasSubmittedCurrent
                ? 'Answer Locked'
                : submitting
                ? 'Submitting...'
                : 'Lock In Answer'}
            </motion.button>
          </div>
        </SpotlightCard>
      ) : null}
    </StudyMateShell>
  );
}
