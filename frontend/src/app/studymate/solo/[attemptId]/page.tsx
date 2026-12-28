'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Send,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizeQuestionLanguage, type SupportedLanguageCode } from '@/utils/i18n';
import {
  AnimatedCounter,
  AnimatedProgressBar,
  SpotlightCard,
  StaggerContainer,
  StaggerItem,
} from '@/components/ui/MotionPrimitives';

interface QuestionItem {
  id: string;
  orderIndex: number;
  questionType: 'MCQ' | 'MULTI_SELECT' | 'TRUE_FALSE' | 'NUMERICAL';
  statement: string;
  options: string[];
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  subjectName: string;
  topicName: string;
  correctAnswer?: string | string[];
  explanation?: string;
  submittedAnswer?: unknown;
  isCorrect?: boolean;
  pointsAwarded?: number;
}

interface WeakTopic {
  topicName: string;
  missed: number;
  total: number;
  accuracy: number;
}

interface QuizPayloadMeta {
  id: string;
  title: string;
  difficulty: string;
  progressiveMode: boolean;
  negativeMarking: boolean;
  language?: string;
  totalQuestions: number;
  timePerQuestionSec: number;
}

interface TranslatedOverlayItem {
  id: string;
  statement: string;
  options: string[];
  explanation?: string;
}

interface AttemptResponse {
  attemptId: string;
  quiz: QuizPayloadMeta;
  examName: string;
  subjectName: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  score?: number;
  maxScore?: number;
  correctCount?: number;
  incorrectCount?: number;
  accuracy?: number;
  timeTakenSec?: number;
  xpEarned?: number;
  weakTopics?: WeakTopic[];
  progression?: {
    newXp: number;
    newLevel: number;
    unlockedAchievements: Array<{ code: string; title: string; icon: string; xpReward: number }>;
  };
  questions: QuestionItem[];
}

export default function SoloQuizPlayerPage() {
  const params = useParams<{ attemptId: string }>();
  const router = useRouter();
  const { setLanguage } = useLanguage();
  const attemptId = params.attemptId;

  const [data, setData] = useState<AttemptResponse | null>(null);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  // Cache fetched translations per target language so switching EN ⇄ HI is instant after first fetch
  const [translationCache, setTranslationCache] = useState<
    Partial<Record<SupportedLanguageCode, Record<string, TranslatedOverlayItem>>>
  >({});
  const [questionLang, setQuestionLang] = useState<SupportedLanguageCode>('en');
  const [translating, setTranslating] = useState(false);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(300);
  const [totalDurationSec, setTotalDurationSec] = useState<number>(300);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submittedOnceRef = useRef(false);

  const activeTranslations = translationCache[questionLang] || {};

  useEffect(() => {
    let active = true;
    api
      .get(`/studymate/quizzes/attempts/${attemptId}`)
      .then((res) => {
        if (!active) return;
        const payload = res.data as AttemptResponse;
        setData(payload);
        setQuestions(payload.questions || []);
        const baseLang = normalizeQuestionLanguage(payload.quiz?.language);
        setQuestionLang(baseLang);
        const totalDuration =
          (payload.quiz?.totalQuestions || payload.questions?.length || 5) *
          (payload.quiz?.timePerQuestionSec || 45);
        setSecondsLeft(totalDuration);
        setTotalDurationSec(totalDuration);
      })
      .catch(() => {
        if (active) setError('Could not load quiz attempt.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attemptId]);

  const handleSubmitQuiz = useCallback(async () => {
    if (submittedOnceRef.current || !data || data.status === 'COMPLETED') return;
    submittedOnceRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        answers: questions.map((q) => ({
          questionId: q.id,
          submittedAnswer: answers[q.id] ?? null,
          timeSpentSec: Math.max(1, Math.round(elapsedSec / Math.max(1, questions.length))),
        })),
        timeTakenSec: Math.max(1, elapsedSec),
      };
      const res = await api.post(`/studymate/quizzes/attempts/${attemptId}/submit`, payload);
      setData(res.data);
      setQuestions(res.data.questions || []);

      const baseLang = normalizeQuestionLanguage(data.quiz?.language);
      if (questionLang !== baseLang) {
        const trRes = await api.post(`/studymate/quizzes/attempts/${attemptId}/translate`, {
          targetLanguage: questionLang,
        });
        const items: TranslatedOverlayItem[] = Array.isArray(trRes.data?.items)
          ? trRes.data.items
          : [];
        setTranslationCache((prev) => ({
          ...prev,
          [questionLang]: Object.fromEntries(items.map((it) => [it.id, it])),
        }));
      }
    } catch {
      submittedOnceRef.current = false;
      setError('Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }, [answers, attemptId, data, elapsedSec, questionLang, questions]);

  // Countdown timer while IN_PROGRESS
  useEffect(() => {
    if (!data || data.status !== 'IN_PROGRESS') return;
    const timer = setInterval(() => {
      setElapsedSec((e) => e + 1);
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          void handleSubmitQuiz();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [data, handleSubmitQuiz]);

  const handleAdvanceProgressive = async () => {
    if (!data || !data.quiz.progressiveMode) return;
    setAdvancing(true);
    setError(null);
    try {
      const res = await api.post(`/studymate/quizzes/attempts/${attemptId}/advance`, {
        answers: questions.map((q) => ({
          questionId: q.id,
          submittedAnswer: answers[q.id] ?? null,
        })),
      });
      const newQs = Array.isArray(res.data?.newQuestions)
        ? (res.data.newQuestions as QuestionItem[])
        : [];
      if (newQs.length > 0) {
        const nextIdx = questions.length;
        setSlideDirection(1);
        setQuestions((prev) => [...prev, ...newQs]);
        setCurrentIndex(nextIdx);
      }
    } catch {
      setError('Failed to generate next adaptive batch.');
    } finally {
      setAdvancing(false);
    }
  };

  const setQuestionAnswer = (question: QuestionItem, value: string) => {
    if (question.questionType === 'MULTI_SELECT') {
      setAnswers((prev) => {
        const curr = Array.isArray(prev[question.id]) ? (prev[question.id] as string[]) : [];
        const updated = curr.includes(value) ? curr.filter((x) => x !== value) : [...curr, value];
        return { ...prev, [question.id]: updated };
      });
    } else {
      setAnswers((prev) => ({ ...prev, [question.id]: value }));
    }
  };

  const handleQuestionLanguageSwitch = async (targetCode: SupportedLanguageCode) => {
    const normalized = normalizeQuestionLanguage(targetCode);
    setQuestionLang(normalized);
    void setLanguage(normalized, true);

    const baseLang = normalizeQuestionLanguage(data?.quiz?.language);
    if (normalized === baseLang) {
      setError(null);
      return;
    }

    // Instant cached toggle if already translated for this question set!
    const existing = translationCache[normalized];
    if (existing && questions.every((q) => Boolean(existing[q.id]))) {
      setError(null);
      return;
    }

    setTranslating(true);
    setError(null);
    try {
      const res = await api.post(`/studymate/quizzes/attempts/${attemptId}/translate`, {
        targetLanguage: normalized,
      });
      const items: TranslatedOverlayItem[] = Array.isArray(res.data?.items) ? res.data.items : [];
      setTranslationCache((prev) => ({
        ...prev,
        [normalized]: Object.fromEntries(items.map((it) => [it.id, it])),
      }));
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to translate quiz questions. Please check connection and try again.');
    } finally {
      setTranslating(false);
    }
  };

  const goToQuestion = (nextIdx: number) => {
    if (nextIdx === currentIndex || nextIdx < 0 || nextIdx >= questions.length) return;
    setSlideDirection(nextIdx > currentIndex ? 1 : -1);
    setCurrentIndex(nextIdx);
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <StudyMateShell title="Solo Study Quiz" subtitle="Loading your quiz session...">
        <div className="h-72 rounded-2xl bg-white/5 border border-white/10 animate-pulse" />
      </StudyMateShell>
    );
  }

  if (!data) {
    return (
      <StudyMateShell title="Solo Study Quiz">
        <div className="p-6 rounded-2xl glass-panel border border-rose-500/30 text-sm text-rose-300">
          {error || 'Quiz attempt not found.'}
        </div>
      </StudyMateShell>
    );
  }

  // COMPLETED RESULTS VIEW
  if (data.status === 'COMPLETED') {
    const unlocked = data.progression?.unlockedAchievements || [];
    return (
      <StudyMateShell
        title={`${data.quiz.title} — Results`}
        subtitle={`${data.examName} • ${data.subjectName}`}
        headerAction={
          <div className="flex items-center gap-2.5 flex-wrap">
            <LanguageSelector
              compact
              value={questionLang}
              loading={translating}
              onChange={handleQuestionLanguageSwitch}
              ariaLabel="Switch question review language between English and Hindi"
            />
            <Link
              href="/studymate/solo"
              className="btn-shimmer px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 text-white text-xs font-bold shadow-lg shadow-indigo-500/25"
            >
              New Solo Quiz
            </Link>
          </div>
        }
      >
        <div className="space-y-6">
          <AnimatePresence>
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
              >
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Animated Score Summary Banner */}
          <StaggerContainer className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
            <StaggerItem>
              <SpotlightCard className="p-4 h-full">
                <p className="text-[11px] text-slate-400">Total Score</p>
                <p className="text-2xl font-extrabold text-white mt-1 font-mono">
                  <AnimatedCounter value={data.score ?? 0} /> / {data.maxScore ?? 0}
                </p>
              </SpotlightCard>
            </StaggerItem>
            <StaggerItem>
              <SpotlightCard className="p-4 h-full" spotlightColor="rgba(16,185,129,0.22)">
                <p className="text-[11px] text-slate-400">Correct</p>
                <p className="text-2xl font-extrabold text-emerald-400 mt-1 font-mono">
                  <AnimatedCounter value={data.correctCount ?? 0} />
                </p>
              </SpotlightCard>
            </StaggerItem>
            <StaggerItem>
              <SpotlightCard className="p-4 h-full" spotlightColor="rgba(244,63,94,0.2)">
                <p className="text-[11px] text-slate-400">Incorrect</p>
                <p className="text-2xl font-extrabold text-rose-400 mt-1 font-mono">
                  <AnimatedCounter value={data.incorrectCount ?? 0} />
                </p>
              </SpotlightCard>
            </StaggerItem>
            <StaggerItem>
              <SpotlightCard className="p-4 h-full" spotlightColor="rgba(99,102,241,0.24)">
                <p className="text-[11px] text-slate-400">Accuracy</p>
                <p className="text-2xl font-extrabold text-indigo-300 mt-1 font-mono">
                  <AnimatedCounter value={data.accuracy ?? 0} suffix="%" />
                </p>
                <div className="mt-2">
                  <AnimatedProgressBar
                    value={data.accuracy ?? 0}
                    max={100}
                    tone="primary"
                    heightClass="h-1.5"
                  />
                </div>
              </SpotlightCard>
            </StaggerItem>
            <StaggerItem>
              <SpotlightCard className="p-4 h-full" spotlightColor="rgba(245,158,11,0.22)">
                <p className="text-[11px] text-slate-400">Time &amp; XP</p>
                <p className="text-xl font-extrabold text-amber-300 mt-1 font-mono">
                  +<AnimatedCounter value={data.xpEarned ?? 0} suffix=" XP" />
                </p>
                <p className="text-[11px] text-slate-400">{data.timeTakenSec}s taken</p>
              </SpotlightCard>
            </StaggerItem>
          </StaggerContainer>

          {unlocked.length > 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className="p-4 rounded-2xl bg-amber-500/10 border border-amber-400/35 flex flex-wrap items-center gap-3"
            >
              <Trophy className="w-5 h-5 text-amber-400" />
              <span className="text-xs font-bold text-amber-200">Unlocked Badges:</span>
              {unlocked.map((a) => (
                <span
                  key={a.code}
                  className="px-3 py-1 rounded-full bg-amber-500/20 text-amber-200 text-xs font-bold"
                >
                  {a.title} (+{a.xpReward} XP)
                </span>
              ))}
            </motion.div>
          )}

          {/* Weak Topics */}
          {data.weakTopics && data.weakTopics.length > 0 && (
            <SpotlightCard hoverLift={false} className="p-5">
              <h2 className="font-bold text-sm text-white mb-3">Topics Requiring Improvement</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.weakTopics.map((wt) => (
                  <div
                    key={wt.topicName}
                    className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-white">{wt.topicName}</p>
                      <p className="text-rose-300 mt-0.5">
                        {wt.missed}/{wt.total} missed ({wt.accuracy}% accuracy)
                      </p>
                    </div>
                    <Link
                      href={`/studymate/ai?exam=${encodeURIComponent(data.examName)}&subject=${encodeURIComponent(data.subjectName)}&topic=${encodeURIComponent(wt.topicName)}`}
                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-indigo-500 text-white font-bold shrink-0 transition-colors"
                    >
                      Revise AI
                    </Link>
                  </div>
                ))}
              </div>
            </SpotlightCard>
          )}

          {/* Question-by-Question Explanations with smooth EN ⇄ HI transition */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="font-bold text-base text-white">Detailed Answer Review</h2>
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
                {questions.map((q, idx) => {
                  const baseLang = normalizeQuestionLanguage(data.quiz?.language);
                  const tr = questionLang === baseLang ? undefined : activeTranslations[q.id];
                  const displayStatement = tr?.statement || q.statement;
                  const displayExplanation = tr?.explanation || q.explanation;
                  const mapTranslatedAnswer = (val: unknown) => {
                    if (val === undefined || val === null || String(val).trim() === '') {
                      return 'Not answered';
                    }
                    const mapOne = (item: string) => {
                      const optIdx = q.options.indexOf(item);
                      return optIdx >= 0 && tr?.options?.[optIdx] ? tr.options[optIdx] : item;
                    };
                    return Array.isArray(val)
                      ? val.map((v) => mapOne(String(v))).join(', ')
                      : mapOne(String(val));
                  };
                  return (
                    <SpotlightCard key={q.id} hoverLift={false} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-indigo-300">
                          Q{idx + 1} &middot; {q.topicName} &middot; {q.difficulty} ({q.questionType})
                        </span>
                        {q.isCorrect ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" /> Correct (+{q.pointsAwarded})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-400">
                            <XCircle className="w-4 h-4" /> Incorrect ({q.pointsAwarded})
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-white leading-relaxed">
                        {displayStatement}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                          <span className="text-slate-400">Your Answer: </span>
                          <span className="text-white font-semibold">
                            {mapTranslatedAnswer(q.submittedAnswer)}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/30">
                          <span className="text-emerald-300">Correct Answer: </span>
                          <span className="text-white font-semibold">
                            {mapTranslatedAnswer(q.correctAnswer)}
                          </span>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-400/20 text-xs text-slate-200 leading-relaxed">
                        <strong className="text-sky-300">Explanation:</strong> {displayExplanation}
                      </div>

                      {!q.isCorrect && (
                        <button
                          type="button"
                          onClick={() => {
                            const qp = new URLSearchParams({
                              mode: 'explain_incorrect',
                              exam: data.examName,
                              subject: data.subjectName,
                              topic: q.topicName,
                              question: q.statement,
                              userAnswer: String(q.submittedAnswer ?? 'None'),
                              correctAnswer: Array.isArray(q.correctAnswer)
                                ? q.correctAnswer.join(', ')
                                : String(q.correctAnswer ?? ''),
                            });
                            router.push(`/studymate/ai?${qp.toString()}`);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300 hover:text-white transition-colors cursor-pointer"
                        >
                          <Brain className="w-3.5 h-3.5" />
                          Ask StudyMate AI to break this down &rarr;
                        </button>
                      )}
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

  // ACTIVE QUIZ VIEW
  const baseLang = normalizeQuestionLanguage(data.quiz?.language);
  const currentQ = questions[currentIndex];
  const currentTranslation =
    currentQ && questionLang !== baseLang ? activeTranslations[currentQ.id] : undefined;
  const activeStatement = currentTranslation?.statement || currentQ?.statement || '';
  const answeredCount = questions.filter((q) => {
    const val = answers[q.id];
    return Array.isArray(val)
      ? val.length > 0
      : val !== undefined && val !== null && String(val).trim() !== '';
  }).length;
  const timePct = totalDurationSec > 0 ? Math.round((secondsLeft / totalDurationSec) * 100) : 100;
  const canFetchMoreProgressive =
    data.quiz.progressiveMode && questions.length < data.quiz.totalQuestions;

  return (
    <StudyMateShell
      title={data.quiz.title}
      subtitle={`${data.examName} • ${data.subjectName} • Difficulty: ${currentQ?.difficulty || data.quiz.difficulty}`}
      headerAction={
        <div className="flex items-center gap-2.5 flex-wrap">
          <LanguageSelector
            compact
            value={questionLang}
            loading={translating}
            onChange={handleQuestionLanguageSwitch}
            ariaLabel="Switch question language between English and Hindi"
          />
          <div
            className={`px-3.5 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 transition-colors ${
              secondsLeft <= 30
                ? 'bg-rose-500/15 border-rose-400/40 text-rose-300 animate-pulse'
                : 'bg-white/5 border-white/15 text-amber-300'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {formatTimer(secondsLeft)}
          </div>
        </div>
      }
    >
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Progress & Timer Bars */}
      <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <AnimatedProgressBar
          value={currentIndex + 1}
          max={Math.max(1, questions.length)}
          tone="primary"
          heightClass="h-2"
          label={`Question ${currentIndex + 1} of ${questions.length}${
            data.quiz.progressiveMode ? ` (Target: ${data.quiz.totalQuestions})` : ''
          }`}
          sublabel={`${answeredCount} answered`}
          delay={0}
        />
        <AnimatedProgressBar
          value={timePct}
          max={100}
          tone={secondsLeft <= 30 ? 'fuchsia' : 'amber'}
          heightClass="h-2"
          label="Time Remaining"
          sublabel={formatTimer(secondsLeft)}
          delay={0}
        />
      </div>

      {/* Quick Jump Dots */}
      <div className="flex flex-wrap gap-1.5 mb-5">
        {questions.map((q, idx) => {
          const val = answers[q.id];
          const isAnswered = Array.isArray(val)
            ? val.length > 0
            : val !== undefined && val !== null && String(val).trim() !== '';
          const isCurrent = idx === currentIndex;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => goToQuestion(idx)}
              className={`w-8 h-8 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                isCurrent
                  ? 'bg-gradient-to-br from-indigo-500 to-purple-500 border-indigo-300/60 text-white scale-105 shadow-md shadow-indigo-500/30'
                  : isAnswered
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>

      {currentQ && (
        <SpotlightCard hoverLift={false} className="overflow-hidden">
          <div className="p-5 sm:p-7 space-y-5">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${currentQ.id}-${questionLang}`}
                initial={{ opacity: 0, x: slideDirection * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: slideDirection * -24 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 text-[11px] font-bold">
                    {currentQ.topicName} &middot; {currentQ.questionType}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-semibold text-slate-300">
                      {questionLang === 'hi' ? 'हिन्दी' : 'English'}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-semibold text-slate-300">
                      {currentQ.difficulty}
                    </span>
                  </div>
                </div>

                <h2 className="text-base sm:text-lg font-semibold text-white leading-relaxed">
                  {activeStatement}
                </h2>

                {currentQ.questionType === 'NUMERICAL' ? (
                  <div>
                    <label className="text-xs text-slate-400 block mb-2">
                      Enter Numerical Answer
                    </label>
                    <input
                      type="text"
                      value={String(answers[currentQ.id] ?? '')}
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [currentQ.id]: e.target.value }))
                      }
                      placeholder="Type exact number (e.g. 42 or 3.14)"
                      className="w-full sm:w-72 h-11 px-4 rounded-xl glass-input text-sm text-white font-mono"
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {currentQ.options.map((canonicalOpt, idx) => {
                      const displayOpt = currentTranslation?.options?.[idx] || canonicalOpt;
                      const currentAns = answers[currentQ.id];
                      const isSelected =
                        currentQ.questionType === 'MULTI_SELECT'
                          ? Array.isArray(currentAns) && currentAns.includes(canonicalOpt)
                          : currentAns === canonicalOpt;
                      return (
                        <motion.button
                          key={canonicalOpt}
                          type="button"
                          whileHover={{ x: 4 }}
                          whileTap={{ scale: 0.99 }}
                          onClick={() => setQuestionAnswer(currentQ, canonicalOpt)}
                          className={`w-full text-left p-4 rounded-xl border transition-all flex items-center gap-3 text-sm cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-500/25 border-indigo-400 text-white font-semibold shadow-[0_0_18px_rgba(99,102,241,0.2)]'
                              : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.07] hover:border-white/20'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-gradient-to-br from-indigo-500 to-purple-500 text-white'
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

            {/* Navigation & Submit */}
            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => goToQuestion(currentIndex - 1)}
                  className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-bold text-slate-200 disabled:opacity-40 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" /> Previous
                </button>
                <button
                  type="button"
                  disabled={currentIndex >= questions.length - 1}
                  onClick={() => goToQuestion(currentIndex + 1)}
                  className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-bold text-slate-200 disabled:opacity-40 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  Next <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {canFetchMoreProgressive && currentIndex === questions.length - 1 && (
                  <button
                    type="button"
                    disabled={advancing}
                    onClick={handleAdvanceProgressive}
                    className="px-4 py-2.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {advancing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    Load Next Adaptive Batch
                  </button>
                )}

                <motion.button
                  type="button"
                  whileHover={{ scale: submitting ? 1 : 1.02 }}
                  whileTap={{ scale: submitting ? 1 : 0.98 }}
                  disabled={submitting}
                  onClick={handleSubmitQuiz}
                  className="btn-shimmer px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  {submitting ? 'Grading...' : 'Submit Quiz'}
                </motion.button>
              </div>
            </div>
          </div>
        </SpotlightCard>
      )}
    </StudyMateShell>
  );
}
