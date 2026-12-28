'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Crown,
  Lightbulb,
  Loader2,
  Swords,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';
import { LanguageSelector } from '@/components/LanguageSelector';
import { normalizeQuestionLanguage, type SupportedLanguageCode } from '@/utils/i18n';
import {
  AnimatedCounter,
  AnimatedProgressBar,
  SpotlightCard,
} from '@/components/ui/MotionPrimitives';

interface ResultParticipant {
  userId: string;
  username: string;
  displayName: string;
  score: number;
  correctCount: number;
  incorrectCount: number;
  accuracy: number;
  xpEarned: number;
}

interface ResultQuestion {
  id: string;
  statement: string;
  options?: string[];
  topicName: string;
  difficulty: string;
  correctAnswer: string | string[];
  explanation: string;
  participantAnswers?: Record<
    string,
    {
      submittedAnswer: unknown;
      isCorrect: boolean;
      totalPoints: number;
      speedBonus: number;
    }
  >;
}

interface BattleResultsPayload {
  battle: {
    id: string;
    status: string;
    winnerId: string | null;
    isDraw: boolean;
    language?: string;
  };
  quiz: {
    title: string;
    examName: string;
    subjectName: string;
  };
  participants: ResultParticipant[];
  questions: ResultQuestion[];
}

interface TranslatedItem {
  id: string;
  statement: string;
  options: string[];
  explanation?: string;
}

function difficultyBadge(level: string): string {
  switch (level) {
    case 'EASY':
      return 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300';
    case 'HARD':
      return 'bg-rose-500/12 border-rose-400/30 text-rose-300';
    default:
      return 'bg-amber-500/12 border-amber-400/30 text-amber-200';
  }
}

export default function BattleResultsPage() {
  const params = useParams<{ id: string }>();
  const battleId = params.id;
  const [data, setData] = useState<BattleResultsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [questionLang, setQuestionLang] = useState<SupportedLanguageCode>('en');
  const [translationCache, setTranslationCache] = useState<
    Partial<Record<SupportedLanguageCode, Record<string, TranslatedItem>>>
  >({});
  const [translating, setTranslating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get(`/studymate/battles/${battleId}`)
      .then((res) => {
        setData(res.data);
        setQuestionLang(normalizeQuestionLanguage(res.data?.battle?.language));
      })
      .finally(() => setLoading(false));
  }, [battleId]);

  const handleLanguageSwitch = async (target: SupportedLanguageCode) => {
    const normalized = normalizeQuestionLanguage(target);
    setQuestionLang(normalized);
    const baseLang = normalizeQuestionLanguage(data?.battle?.language);
    if (normalized === baseLang) {
      setError(null);
      return;
    }
    const existing = translationCache[normalized];
    if (existing && data?.questions.every((q) => Boolean(existing[q.id]))) {
      setError(null);
      return;
    }
    setTranslating(true);
    setError(null);
    try {
      const res = await api.post(`/studymate/battles/${battleId}/translate`, {
        targetLanguage: normalized,
      });
      const items: TranslatedItem[] = Array.isArray(res.data?.items) ? res.data.items : [];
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

  if (loading || !data) {
    return (
      <StudyMateShell title="Battle Results">
        <div className="h-64 rounded-2xl bg-white/5 border border-white/10 animate-pulse flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
        </div>
      </StudyMateShell>
    );
  }

  const baseLang = normalizeQuestionLanguage(data.battle?.language);
  const activeTranslations =
    questionLang !== baseLang ? translationCache[questionLang] || {} : {};
  const winner = data.participants.find((p) => p.userId === data.battle.winnerId);
  const [playerA, playerB] = data.participants;

  return (
    <StudyMateShell
      title={`${data.quiz.title} — Results`}
      subtitle={`${data.quiz.examName} • ${data.quiz.subjectName}`}
      headerAction={
        <div className="flex items-center gap-2.5 flex-wrap">
          <LanguageSelector
            compact
            value={questionLang}
            loading={translating}
            onChange={handleLanguageSwitch}
            ariaLabel="Switch battle question review language between English and Hindi"
          />
          <Link
            href="/studymate/challenges"
            className="btn-shimmer px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-indigo-500/25"
          >
            <Swords className="w-3.5 h-3.5" />
            New Battle
          </Link>
        </div>
      }
    >
      <div className="space-y-6 min-w-0">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Celebratory Arena Podium Hero */}
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        >
          <SpotlightCard
            hoverLift={false}
            className="relative overflow-hidden p-6 sm:p-8 border-amber-400/35"
            spotlightColor="rgba(245,158,11,0.2)"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(245,158,11,0.16),transparent_70%)]"
            />
            <div className="relative flex flex-col items-center text-center space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 flex items-center justify-center shadow-[0_0_32px_rgba(245,158,11,0.35)] animate-float">
                {data.battle.isDraw ? (
                  <Trophy className="w-8 h-8 text-white" />
                ) : (
                  <Crown className="w-8 h-8 text-white" />
                )}
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300">
                  {data.battle.isDraw ? 'Match Complete · Draw' : 'Match Complete · Champion'}
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white mt-1">
                  {data.battle.isDraw
                    ? "It's an Exact Tie!"
                    : `${winner?.displayName || 'Champion'} Wins the Battle!`}
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Both competitors raced on the exact same question set under synced timing
                </p>
              </div>

              {/* Head-to-Head VS Strip */}
              {playerA && playerB && (
                <div className="w-full max-w-xl mt-3 pt-5 border-t border-white/10 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-5">
                  <div className="flex flex-col items-center sm:items-end text-center sm:text-right min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-white truncate max-w-full">
                      {playerA.displayName}
                    </span>
                    <span className="text-xl sm:text-2xl font-black font-mono text-indigo-300">
                      <AnimatedCounter value={playerA.score} suffix=" pts" />
                    </span>
                  </div>
                  <div className="px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/15 text-[11px] font-black tracking-widest text-slate-300">
                    VS
                  </div>
                  <div className="flex flex-col items-center sm:items-start text-center sm:text-left min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-white truncate max-w-full">
                      {playerB.displayName}
                    </span>
                    <span className="text-xl sm:text-2xl font-black font-mono text-amber-300">
                      <AnimatedCounter value={playerB.score} suffix=" pts" />
                    </span>
                  </div>
                </div>
              )}
            </div>
          </SpotlightCard>
        </motion.div>

        {/* Participant Scorecards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
          {data.participants.map((p, idx) => {
            const isWinner = p.userId === data.battle.winnerId;
            return (
              <motion.div
                key={p.userId}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 * idx, duration: 0.35 }}
                className="min-w-0"
              >
                <SpotlightCard
                  className={`p-5 h-full ${isWinner ? 'border-amber-400/45' : ''}`}
                  spotlightColor={isWinner ? 'rgba(245,158,11,0.2)' : 'rgba(99,102,241,0.18)'}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-12 h-12 rounded-2xl flex items-center justify-center text-lg font-black text-white shrink-0 ${
                          isWinner
                            ? 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-amber-500/25'
                            : 'bg-gradient-to-br from-indigo-500 to-purple-600'
                        }`}
                      >
                        {p.displayName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-base font-bold text-white truncate">
                            {p.displayName}
                          </p>
                          {isWinner && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-400/15 border border-amber-400/40 text-amber-300">
                              Winner
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 truncate">@{p.username}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-2xl font-black font-mono ${
                          isWinner ? 'text-amber-300' : 'text-indigo-300'
                        }`}
                      >
                        <AnimatedCounter value={p.score} suffix=" pts" />
                      </p>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-[11px] font-bold text-emerald-300 mt-1">
                        <Zap className="w-3 h-3" />+{p.xpEarned} XP
                      </span>
                    </div>
                  </div>

                  <div className="mt-4">
                    <AnimatedProgressBar
                      value={p.accuracy}
                      max={100}
                      tone={isWinner ? 'amber' : 'primary'}
                      heightClass="h-2"
                      label="Accuracy"
                      showPercent
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 mt-4 pt-3.5 border-t border-white/[0.08] text-center">
                    <div className="p-2 rounded-xl bg-emerald-500/[0.07] border border-emerald-400/15">
                      <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                        Correct
                      </p>
                      <p className="text-base font-extrabold text-emerald-300 mt-0.5">
                        {p.correctCount}
                      </p>
                    </div>
                    <div className="p-2 rounded-xl bg-rose-500/[0.07] border border-rose-400/15">
                      <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                        Missed
                      </p>
                      <p className="text-base font-extrabold text-rose-300 mt-0.5">
                        {p.incorrectCount}
                      </p>
                    </div>
                    <div className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                      <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                        Accuracy
                      </p>
                      <p className="text-base font-extrabold text-white mt-0.5">{p.accuracy}%</p>
                    </div>
                  </div>
                </SpotlightCard>
              </motion.div>
            );
          })}
        </div>

        {/* Question Explanations with smooth EN ⇄ HI transition */}
        <div className="space-y-4 min-w-0">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-base font-extrabold text-white">
                Question Breakdown &amp; Explanations
              </h3>
              <p className="text-xs text-slate-400">
                Review each answer side by side with clear explanations
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 text-[11px] text-slate-300">
              Language:{' '}
              <strong className="text-indigo-300">
                {questionLang === 'hi' ? 'Hindi (हिन्दी)' : 'English'}
              </strong>
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={questionLang}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4 min-w-0"
            >
              {data.questions.map((q, idx) => {
                const tr = activeTranslations[q.id];
                const mapAnswer = (val: unknown) => {
                  if (val === undefined || val === null || String(val).trim() === '') {
                    return null;
                  }
                  const mapOne = (item: string) => {
                    const optIdx = q.options ? q.options.indexOf(item) : -1;
                    return optIdx >= 0 && tr?.options?.[optIdx] ? tr.options[optIdx] : item;
                  };
                  return Array.isArray(val)
                    ? val.map((v) => mapOne(String(v))).join(', ')
                    : mapOne(String(val));
                };

                const correctText = mapAnswer(q.correctAnswer) || '—';

                return (
                  <SpotlightCard
                    key={q.id}
                    hoverLift={false}
                    className="p-5 sm:p-6 space-y-4 min-w-0"
                  >
                    {/* Clean Non-Crowded Meta Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-400/35 text-xs font-extrabold text-indigo-200">
                        Q{idx + 1}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] font-semibold text-slate-300">
                        {q.topicName}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${difficultyBadge(
                          q.difficulty,
                        )}`}
                      >
                        {q.difficulty}
                      </span>
                    </div>

                    {/* Question Statement */}
                    <p className="text-[15px] font-semibold text-white leading-relaxed break-words">
                      {tr?.statement || q.statement}
                    </p>

                    {/* Dedicated Correct Answer Box (no collision on header line!) */}
                    <div className="p-3 rounded-xl bg-emerald-500/[0.08] border border-emerald-400/25 flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="text-xs min-w-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                          Correct Answer
                        </span>
                        <span className="text-emerald-100 font-medium break-words">
                          {correctText}
                        </span>
                      </div>
                    </div>

                    {/* Side-by-Side Player Answers */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs min-w-0">
                      {data.participants.map((p) => {
                        const ans = q.participantAnswers?.[p.userId];
                        const answerText = mapAnswer(ans?.submittedAnswer);
                        return (
                          <div
                            key={p.userId}
                            className={`p-3.5 rounded-xl border min-w-0 ${
                              ans?.isCorrect
                                ? 'bg-emerald-500/[0.09] border-emerald-400/30'
                                : 'bg-rose-500/[0.08] border-rose-500/25'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[10px] font-bold text-white shrink-0">
                                  {p.displayName.charAt(0).toUpperCase()}
                                </span>
                                <span className="font-bold text-white truncate">
                                  {p.displayName}
                                </span>
                              </div>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                                  ans?.isCorrect
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {ans?.isCorrect ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : (
                                  <XCircle className="w-3 h-3" />
                                )}
                                +{ans?.totalPoints ?? 0}
                                {ans?.speedBonus ? ` (⚡${ans.speedBonus})` : ''}
                              </span>
                            </div>
                            <p
                              className={`break-words leading-relaxed ${
                                answerText ? 'text-slate-200' : 'text-slate-400 italic'
                              }`}
                            >
                              {answerText || 'No answer submitted'}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Explanation Callout */}
                    <div className="p-3.5 rounded-xl bg-sky-500/[0.08] border border-sky-400/20 border-l-2 border-l-sky-400 text-xs text-slate-200 leading-relaxed flex items-start gap-2.5">
                      <Lightbulb className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <strong className="text-sky-300 font-bold">Explanation:</strong>{' '}
                        <span className="break-words">{tr?.explanation || q.explanation}</span>
                      </div>
                    </div>
                  </SpotlightCard>
                );
              })}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </StudyMateShell>
  );
}
