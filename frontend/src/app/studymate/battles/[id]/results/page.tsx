'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Crown, Loader2, Swords, XCircle } from 'lucide-react';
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

  return (
    <StudyMateShell
      title={`${data.quiz.title} — Battle Results`}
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
            className="btn-shimmer px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Swords className="w-3.5 h-3.5" />
            New Battle
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Winner Card */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        >
          <SpotlightCard
            hoverLift={false}
            className="p-6 border-indigo-400/45 text-center space-y-2"
            spotlightColor="rgba(245,158,11,0.22)"
          >
            <Crown className="w-9 h-9 text-amber-400 mx-auto animate-float" />
            <h2 className="text-2xl font-extrabold text-white">
              {data.battle.isDraw
                ? "It's an Exact Draw!"
                : `${winner?.displayName || 'Champion'} Wins the Battle!`}
            </h2>
            <p className="text-xs text-slate-300">
              Both competitors answered the exact same AI-generated question set under synced
              timing.
            </p>
          </SpotlightCard>
        </motion.div>

        {/* Participant Scorecards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.participants.map((p) => {
            const isWinner = p.userId === data.battle.winnerId;
            return (
              <SpotlightCard
                key={p.userId}
                className={`p-5 ${isWinner ? 'border-amber-400/50' : ''}`}
                spotlightColor={isWinner ? 'rgba(245,158,11,0.22)' : 'rgba(99,102,241,0.2)'}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-base font-bold text-white flex items-center gap-2">
                      {p.displayName}
                      {isWinner && <Crown className="w-4 h-4 text-amber-400" />}
                    </p>
                    <p className="text-xs text-slate-400">@{p.username}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-extrabold text-indigo-300 font-mono">
                      <AnimatedCounter value={p.score} suffix=" pts" />
                    </p>
                    <p className="text-xs text-emerald-400 font-semibold">+{p.xpEarned} XP</p>
                  </div>
                </div>
                <div className="mt-4">
                  <AnimatedProgressBar
                    value={p.accuracy}
                    max={100}
                    tone={isWinner ? 'amber' : 'primary'}
                    heightClass="h-1.5"
                    label="Accuracy"
                    showPercent
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-white/10 text-center text-xs">
                  <div>
                    <p className="text-slate-400">Correct</p>
                    <p className="font-bold text-emerald-400">{p.correctCount}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Incorrect</p>
                    <p className="font-bold text-rose-400">{p.incorrectCount}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Accuracy</p>
                    <p className="font-bold text-white">{p.accuracy}%</p>
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </div>

        {/* Question Explanations with smooth EN ⇄ HI transition */}
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-bold text-white">Question Breakdown &amp; Explanations</h3>
            <span className="text-[11px] text-slate-400">
              Showing questions in{' '}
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
              className="space-y-4"
            >
              {data.questions.map((q, idx) => {
                const tr = activeTranslations[q.id];
                const mapAnswer = (val: unknown) => {
                  if (val === undefined || val === null || String(val).trim() === '') {
                    return 'No answer';
                  }
                  const mapOne = (item: string) => {
                    const optIdx = q.options ? q.options.indexOf(item) : -1;
                    return optIdx >= 0 && tr?.options?.[optIdx] ? tr.options[optIdx] : item;
                  };
                  return Array.isArray(val)
                    ? val.map((v) => mapOne(String(v))).join(', ')
                    : mapOne(String(val));
                };

                return (
                  <SpotlightCard key={q.id} hoverLift={false} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-indigo-300">
                        Q{idx + 1} &middot; {q.topicName} &middot; {q.difficulty}
                      </span>
                      <span className="text-emerald-300 font-semibold">
                        Correct: {mapAnswer(q.correctAnswer)}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-white">
                      {tr?.statement || q.statement}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {data.participants.map((p) => {
                        const ans = q.participantAnswers?.[p.userId];
                        return (
                          <div
                            key={p.userId}
                            className={`p-3 rounded-xl border ${
                              ans?.isCorrect
                                ? 'bg-emerald-500/10 border-emerald-400/30'
                                : 'bg-rose-500/10 border-rose-500/25'
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold mb-1">
                              <span>{p.displayName}</span>
                              <span className="inline-flex items-center gap-1">
                                {ans?.isCorrect ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5 text-rose-400" />
                                )}
                                +{ans?.totalPoints ?? 0}
                              </span>
                            </div>
                            <p className="text-slate-300">{mapAnswer(ans?.submittedAnswer)}</p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/20 text-xs text-slate-200 leading-relaxed">
                      <strong className="text-sky-300">Explanation:</strong>{' '}
                      {tr?.explanation || q.explanation}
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
