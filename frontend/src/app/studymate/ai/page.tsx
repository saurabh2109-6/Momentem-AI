'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowUp,
  BookOpen,
  Brain,
  CalendarDays,
  Check,
  Copy,
  FileText,
  HelpCircle,
  Lightbulb,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizeQuestionLanguage, type SupportedLanguageCode } from '@/utils/i18n';
import { AiMarkdown } from '@/components/ui/AiMarkdown';
import { SpotlightCard } from '@/components/ui/MotionPrimitives';

type AssistantMode =
  | 'chat'
  | 'explain_topic'
  | 'simplify_concept'
  | 'practice_questions'
  | 'short_notes'
  | 'explain_incorrect'
  | 'examples'
  | 'revision_plan';

interface ExamNode {
  id: string;
  name: string;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
}

const WELCOME_TURN: ChatTurn = {
  id: 'welcome',
  role: 'model',
  text: 'Hello! I am your **Momentum AI Tutor**.\n\nYour **questions & answers are automatically saved**, so refreshing the page will never erase your notes. Pick your **exam, subject, and topic** above or click a quick study button below!',
};

function getAiStorageKey(): string {
  if (typeof window === 'undefined') return 'momentum_ai_tutor_v1_guest';
  try {
    const raw = localStorage.getItem('momentum_user');
    const user = raw ? JSON.parse(raw) : null;
    return `momentum_ai_tutor_v1_${user?.id || user?.username || 'default'}`;
  } catch {
    return 'momentum_ai_tutor_v1_default';
  }
}

function StudyAiAssistantContent() {
  const searchParams = useSearchParams();
  const { language: globalLanguage } = useLanguage();
  const [aiLanguage, setAiLanguage] = useState<SupportedLanguageCode | ''>('');

  const [exams, setExams] = useState<ExamNode[]>([]);
  const [examName, setExamName] = useState(searchParams.get('exam') || 'UPSC CSE');
  const [subjectName, setSubjectName] = useState(searchParams.get('subject') || 'General Studies');
  const [topicName, setTopicName] = useState(searchParams.get('topic') || '');
  const [difficulty, setDifficulty] = useState('MEDIUM');
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [history, setHistory] = useState<ChatTurn[]>([WELCOME_TURN]);
  const [hydrated, setHydrated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const latestMsgRef = useRef<HTMLDivElement | null>(null);

  // 1. Instant localStorage restore (0ms) + authoritative backend DB sync so refresh NEVER wipes AI answers!
  useEffect(() => {
    const key = getAiStorageKey();
    let localLoaded = false;

    const timer = setTimeout(() => {
      try {
        const cached = localStorage.getItem(key);
        if (cached) {
          const parsed = JSON.parse(cached) as {
            messages?: ChatTurn[];
            context?: {
              examName?: string;
              subjectName?: string;
              topicName?: string;
              difficulty?: string;
              language?: string;
            };
          };
          if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
            setHistory(parsed.messages);
            localLoaded = true;
          }
          if (parsed.context) {
            if (!searchParams.get('exam') && parsed.context.examName) {
              setExamName(parsed.context.examName);
            }
            if (!searchParams.get('subject') && parsed.context.subjectName) {
              setSubjectName(parsed.context.subjectName);
            }
            if (!searchParams.get('topic') && parsed.context.topicName) {
              setTopicName(parsed.context.topicName);
            }
            if (parsed.context.difficulty) setDifficulty(parsed.context.difficulty);
            if (parsed.context.language) {
              setAiLanguage(normalizeQuestionLanguage(parsed.context.language));
            }
          }
        }
      } catch {
        // ignore corrupt cache
      }
      setHydrated(true);
    }, 0);

    let active = true;
    api
      .get('/studymate/ai/history')
      .then((res) => {
        if (!active || !res.data) return;
        const dbMsgs = Array.isArray(res.data.messages) ? (res.data.messages as ChatTurn[]) : [];
        if (dbMsgs.length > 0) {
          setHistory(dbMsgs);
        } else if (!localLoaded) {
          setHistory([WELCOME_TURN]);
        }
        const ctx = res.data.context;
        if (ctx) {
          if (!searchParams.get('exam') && ctx.examName) setExamName(ctx.examName);
          if (!searchParams.get('subject') && ctx.subjectName) setSubjectName(ctx.subjectName);
          if (!searchParams.get('topic') && ctx.topicName) setTopicName(ctx.topicName);
          if (ctx.difficulty) setDifficulty(ctx.difficulty);
          if (ctx.language) setAiLanguage(normalizeQuestionLanguage(ctx.language));
        }
      })
      .catch(() => {
        // Keep localStorage copy silently if offline
      });

    api
      .get('/studymate/exams')
      .then((res) => {
        if (active && Array.isArray(res.data)) setExams(res.data);
      })
      .catch(() => {});

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchParams]);

  // 2. Mirror latest messages + study context continuously to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      const key = getAiStorageKey();
      const persistable = history.filter((m) => m.id !== 'welcome');
      localStorage.setItem(
        key,
        JSON.stringify({
          messages: persistable.length > 0 ? persistable : [],
          context: {
            examName,
            subjectName,
            topicName,
            difficulty,
            language: normalizeQuestionLanguage(aiLanguage || globalLanguage),
          },
        }),
      );
    } catch {
      // ignore quota error
    }
  }, [aiLanguage, difficulty, examName, globalLanguage, history, hydrated, subjectName, topicName]);

  // Track window scroll so a crisp "Back to Top" button appears on long AI notes
  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 260);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  const handleClearHistory = async () => {
    const ok = window.confirm('Clear all saved AI Tutor notes & conversation history?');
    if (!ok) return;
    setClearing(true);
    try {
      await api.delete('/studymate/ai/history').catch(() => {});
      localStorage.removeItem(getAiStorageKey());
      setHistory([WELCOME_TURN]);
    } finally {
      setClearing(false);
    }
  };

  const triggerMode = async (
    mode: AssistantMode,
    overrides?: {
      message?: string;
      questionStatement?: string;
      userAnswer?: string;
      correctAnswer?: string;
    },
  ) => {
    const labelMap: Record<AssistantMode, string> = {
      chat: overrides?.message || input || 'Help me study',
      explain_topic: `Explain Topic: ${topicName || subjectName}`,
      simplify_concept: `Simplify Concept: ${topicName || subjectName}`,
      practice_questions: `Generate Practice Questions for ${topicName || subjectName}`,
      short_notes: `Create Short Revision Notes for ${topicName || subjectName}`,
      explain_incorrect: `Explain Incorrect Answer for ${topicName || subjectName}`,
      examples: `Worked Examples for ${topicName || subjectName}`,
      revision_plan: `7-Day Revision Plan for ${examName} (${subjectName})`,
    };

    const userText = labelMap[mode];
    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', text: userText };
    setHistory((prev) => [...prev.filter((m) => m.id !== 'welcome'), userTurn]);
    setLoading(true);
    if (mode === 'chat') setInput('');

    try {
      const res = await api.post('/studymate/ai/assist', {
        mode,
        examName,
        subjectName,
        topicName: topicName || undefined,
        difficulty,
        language: normalizeQuestionLanguage(aiLanguage || globalLanguage),
        message: overrides?.message || (mode === 'chat' ? userText : input.trim() || undefined),
        questionStatement: overrides?.questionStatement,
        userAnswer: overrides?.userAnswer,
        correctAnswer: overrides?.correctAnswer,
        history: history
          .filter((m) => m.id !== 'welcome')
          .slice(-8)
          .map(({ role, text }) => ({ role, text })),
      });
      setHistory((prev) => [
        ...prev,
        {
          id: res.data?.modelMessageId || `m-${Date.now()}`,
          role: 'model',
          text: res.data?.reply || 'No response.',
        },
      ]);
      // Gently align the START of the new AI note in view (never locks scrolling!)
      setTimeout(() => {
        latestMsgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setHistory((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'model',
          text:
            msg || 'AI Tutor could not respond right now. Please try again in a moment.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Auto-run explain_incorrect if redirected directly from quiz review
  useEffect(() => {
    const initialMode = searchParams.get('mode');
    const qStmt = searchParams.get('question');
    if (initialMode === 'explain_incorrect' && qStmt) {
      Promise.resolve().then(() => {
        void triggerMode('explain_incorrect', {
          questionStatement: qStmt,
          userAnswer: searchParams.get('userAnswer') || '',
          correctAnswer: searchParams.get('correctAnswer') || '',
        });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const quickActions: Array<{ mode: AssistantMode; label: string; icon: typeof BookOpen }> = [
    { mode: 'explain_topic', label: 'Explain Topic', icon: BookOpen },
    { mode: 'simplify_concept', label: 'Simplify Concept', icon: Lightbulb },
    { mode: 'practice_questions', label: 'Practice Questions', icon: Sparkles },
    { mode: 'short_notes', label: 'Short Notes', icon: FileText },
    { mode: 'examples', label: 'Worked Examples', icon: HelpCircle },
    { mode: 'revision_plan', label: 'Revision Plan', icon: CalendarDays },
  ];

  const hasSavedHistory = history.some((m) => m.id !== 'welcome');

  return (
    <StudyMateShell
      title="AI Tutor"
      subtitle="Saved automatically across refreshes — structured AI study notes"
      headerAction={
        hasSavedHistory ? (
          <button
            type="button"
            disabled={clearing}
            onClick={handleClearHistory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 border border-white/10 hover:border-rose-400/35 text-xs font-semibold text-slate-300 hover:text-[#F29B9B] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Chat
          </button>
        ) : undefined
      }
    >
      {/* Context Controls */}
      <SpotlightCard hoverLift={false} className="p-4 mb-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center">
          <input
            type="text"
            list="ai-exam-suggestions"
            value={examName}
            onChange={(e) => setExamName(e.target.value)}
            placeholder="Exam (e.g. UPSC CSE, GATE)"
            className="h-10 px-3 rounded-xl glass-input text-xs text-white bg-[#171E2E]"
          />
          <datalist id="ai-exam-suggestions">
            {exams.map((ex) => (
              <option key={ex.id} value={ex.name} />
            ))}
          </datalist>
          <input
            type="text"
            value={subjectName}
            onChange={(e) => setSubjectName(e.target.value)}
            placeholder="Subject (e.g. Economy / Polity)"
            className="h-10 px-3 rounded-xl glass-input text-xs text-white"
          />
          <input
            type="text"
            value={topicName}
            onChange={(e) => setTopicName(e.target.value)}
            placeholder="Specific Topic (Optional)"
            className="h-10 px-3 rounded-xl glass-input text-xs text-white"
          />
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="h-10 px-3 rounded-xl glass-input text-xs text-white bg-[#171E2E]"
          >
            <option value="EASY">Level: Easy</option>
            <option value="MEDIUM">Level: Medium</option>
            <option value="HARD">Level: Hard</option>
          </select>
          <div className="flex justify-start lg:justify-end">
            <LanguageSelector
              compact
              value={normalizeQuestionLanguage(aiLanguage || globalLanguage)}
              onChange={(code) => setAiLanguage(code)}
              ariaLabel="AI response language (English or Hindi)"
            />
          </div>
        </div>
      </SpotlightCard>

      {/* Quick Workflows */}
      <div className="flex flex-wrap gap-2 mb-5">
        {quickActions.map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.mode}
              type="button"
              disabled={loading}
              onClick={() => triggerMode(act.mode)}
              className="px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#7C9BFF]/40 hover:bg-[#7C9BFF]/14 hover:text-[#E2E8F0] text-xs font-semibold text-slate-200 flex items-center gap-1.5 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5 text-[#93AEFF]" />
              {act.label}
            </button>
          );
        })}
      </div>

      {/* Natural Document-Flow Thread (Zero inner scroll trap — scroll freely up & down!) */}
      <div className="space-y-5 pb-10">
        {history.map((turn, idx) => {
          const isLatest = idx === history.length - 1;
          return (
            <motion.div
              key={turn.id}
              ref={isLatest ? latestMsgRef : null}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className={`scroll-mt-24 flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {turn.role === 'user' ? (
                <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tr-sm px-4 py-2.5 text-xs sm:text-sm font-medium bg-gradient-to-r bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] shadow-lg shadow-[#7C9BFF]/20 leading-relaxed">
                  {turn.text}
                </div>
              ) : (
                <div className="w-full rounded-2xl rounded-tl-sm bg-[#171E2E]/95 border border-white/10 px-4 sm:px-6 py-5 shadow-[0_8px_24px_rgba(4,8,16,0.4)]">
                  <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/[0.08]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#93AEFF] flex items-center gap-1.5">
                      <Brain className="w-3.5 h-3.5" /> Momentum AI Notes
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopy(turn.id, turn.text)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[10px] font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedId === turn.id ? (
                        <>
                          <Check className="w-3 h-3 text-[#6EE7B7]" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                  <AiMarkdown content={turn.text} />
                </div>
              )}
            </motion.div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[#7C9BFF]/12 border border-[#7C9BFF]/24 w-fit text-xs font-medium text-[#93AEFF]">
            <Loader2 className="w-4 h-4 animate-spin text-[#93AEFF]" />
            Preparing your study notes...
          </div>
        )}
      </div>

      {/* Solid Bottom Prompt Dock (never bleeds notes text underneath) */}
      <div className="sticky bottom-0 z-20 -mx-4 sm:-mx-7 px-4 sm:px-7 pt-3 pb-4 bg-[#0F141E] border-t border-white/[0.08]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!input.trim() || loading) return;
            triggerMode('chat', { message: input.trim() });
          }}
          className="max-w-6xl mx-auto p-2 rounded-2xl border border-white/[0.10] bg-[#171E2E] flex gap-2.5 shadow-[0_10px_28px_rgba(4,8,16,0.45)]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a doubt, paste a wrong answer, or request revision notes..."
            className="flex-1 h-11 px-4 rounded-xl bg-[#0F141E] border border-white/[0.08] text-sm text-[#E2E8F0] placeholder-[#718096] focus:border-[#7C9BFF] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="btn-shimmer px-5 h-11 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            Ask AI
          </button>
        </form>
      </div>

      {/* Floating Scroll to Top button */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll to top"
          className="fixed bottom-24 right-5 z-30 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#7C9BFF]/90 hover:bg-[#7C9BFF] hover:text-[#0F141E] text-[#E2E8F0] text-xs font-bold  transition-colors cursor-pointer"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          Top
        </button>
      )}
    </StudyMateShell>
  );
}

export default function StudyAiPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#0F141E]">
          <Loader2 className="w-6 h-6 animate-spin text-[#93AEFF]" />
        </div>
      }
    >
      <StudyAiAssistantContent />
    </Suspense>
  );
}
