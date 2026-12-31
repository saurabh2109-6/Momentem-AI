'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowUp,
  BookOpen,
  Brain,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizeQuestionLanguage, type SupportedLanguageCode } from '@/utils/i18n';
import { AiMarkdown } from '@/components/ui/AiMarkdown';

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

interface RetryPayload {
  mode: AssistantMode;
  overrides?: {
    message?: string;
    questionStatement?: string;
    userAnswer?: string;
    correctAnswer?: string;
  };
  message: string;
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
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [retryState, setRetryState] = useState<RetryPayload | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [imageContext, setImageContext] = useState<{ summary: string; text: string } | null>(null);
  const [imageContextExpanded, setImageContextExpanded] = useState(false);
  const [extractingImage, setExtractingImage] = useState(false);
  const [extractError, setExtractError] = useState<{ message: string; tempId?: string } | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const latestMsgRef = useRef<HTMLDivElement | null>(null);

  // 1. Instant localStorage restore + authoritative backend DB sync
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
            const clean = parsed.messages.filter(
              (m) => !/temporarily unavailable|experiencing heavy demand/i.test(m.text || ''),
            );
            if (clean.length > 0) {
              setHistory(clean);
              localLoaded = true;
            }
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
        if (res.data.sessionId) setSessionId(res.data.sessionId);
        if (res.data.imageContext?.text) {
          setImageContext(res.data.imageContext);
        } else {
          setImageContext(null);
        }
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
      .catch(() => {});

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

  // 2. Mirror latest valid messages + study context continuously to localStorage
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

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  };

  const handleClearHistoryConfirmed = async () => {
    setConfirmClearOpen(false);
    setClearing(true);
    try {
      const res = await api.delete('/studymate/ai/history').catch(() => null);
      localStorage.removeItem(getAiStorageKey());
      setRetryState(null);
      setImageContext(null);
      setImageContextExpanded(false);
      setExtractError(null);
      if (res?.data?.sessionId) setSessionId(res.data.sessionId);
      setHistory([WELCOME_TURN]);
    } finally {
      setClearing(false);
    }
  };

  const compressOcrImage = async (file: File): Promise<string> => {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode image.'));
        el.src = objectUrl;
      });
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.84);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleUploadStudyImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setExtractError({ message: 'Please select a valid image file (JPEG, PNG, WebP, or GIF).' });
      return;
    }
    setExtractingImage(true);
    setExtractError(null);
    try {
      const dataUrl = await compressOcrImage(file);
      const res = await api.post('/studymate/ai/extract-image', {
        dataUrl,
        language: normalizeQuestionLanguage(aiLanguage || globalLanguage),
        promptHint: input.trim() || undefined,
      });
      if (res.data?.ok && res.data?.extractedText) {
        setImageContext({
          summary: res.data.summary || 'Uploaded study image extracted',
          text: res.data.extractedText,
        });
        setImageContextExpanded(true);
        if (res.data.sessionId) setSessionId(res.data.sessionId);
      } else {
        setExtractError({
          message: res.data?.error || 'Could not extract text. Tap Retry.',
          tempId: res.data?.tempId,
        });
      }
    } catch (err: any) {
      setExtractError({
        message: err?.response?.data?.message || 'Image extraction failed. Please try again.',
      });
    } finally {
      setExtractingImage(false);
    }
  };

  const handleRetryImageExtract = async (tempId: string) => {
    setExtractingImage(true);
    setExtractError(null);
    try {
      const res = await api.post(`/studymate/ai/extract-image/retry/${tempId}`, {
        language: normalizeQuestionLanguage(aiLanguage || globalLanguage),
      });
      if (res.data?.ok && res.data?.extractedText) {
        setImageContext({
          summary: res.data.summary || 'Uploaded study image extracted',
          text: res.data.extractedText,
        });
        setImageContextExpanded(true);
      } else {
        setExtractError({ message: res.data?.error || 'Retry failed. Please re-upload image.' });
      }
    } catch {
      setExtractError({ message: 'Retry failed. Please re-upload the image.' });
    } finally {
      setExtractingImage(false);
    }
  };

  const handleRemoveImageContext = async () => {
    setImageContext(null);
    setImageContextExpanded(false);
    await api.delete('/studymate/ai/context').catch(() => {});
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
    const turnId = `u-${Date.now()}`;
    const userTurn: ChatTurn = { id: turnId, role: 'user', text: userText };
    const prevSnapshot = history.filter((m) => m.id !== 'welcome');
    setHistory([...prevSnapshot, userTurn]);
    setRetryState(null);
    setLoading(true);
    if (mode === 'chat') setInput('');

    // Scroll straight to the newly sent question inside the fixed middle pane
    setTimeout(() => {
      latestMsgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 40);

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
        history: prevSnapshot.slice(-8).map(({ role, text }) => ({ role, text })),
      });
      setHistory((prev) => [
        ...prev,
        {
          id: res.data?.modelMessageId || `m-${Date.now()}`,
          role: 'model',
          text: res.data?.reply || 'No response.',
        },
      ]);
      setTimeout(() => {
        latestMsgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      // Do NOT save fake error bubbles into notes history — show a clean Retry bar instead!
      setHistory(prevSnapshot.length > 0 ? prevSnapshot : [WELCOME_TURN]);
      setRetryState({
        mode,
        overrides,
        message:
          typeof msg === 'string' && msg.trim()
            ? msg
            : 'AI Tutor is busy right now. Please tap Retry in a second.',
      });
    } finally {
      setLoading(false);
    }
  };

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
      fullHeight
      headerAction={
        hasSavedHistory || imageContext ? (
          <button
            type="button"
            disabled={clearing}
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#171E2E] hover:bg-[#F29B9B]/15 border border-white/[0.10] hover:border-[#F29B9B]/35 text-xs font-semibold text-[#94A3B8] hover:text-[#F29B9B] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Chat
          </button>
        ) : undefined
      }
    >
      {/* FIXED Top Controls & Quick Actions Bar — NEVER moves while scrolling notes */}
      <div className="flex-none z-20 border-b border-white/[0.08] bg-[#131A27] px-4 sm:px-7 py-3.5">
        <div className="max-w-6xl mx-auto space-y-3">
          <div className="rounded-2xl border border-white/[0.08] bg-[#171E2E] p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.15fr_0.85fr_auto] gap-2.5 items-center">
              <input
                type="text"
                list="ai-exam-suggestions"
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                placeholder="Exam (e.g. UPSC CSE, GATE)"
                className="h-9 px-3 rounded-xl glass-input text-xs text-[#E2E8F0] placeholder-[#718096]"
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
                className="h-9 px-3 rounded-xl glass-input text-xs text-[#E2E8F0] placeholder-[#718096]"
              />
              <input
                type="text"
                value={topicName}
                onChange={(e) => setTopicName(e.target.value)}
                placeholder="Specific Topic (Optional)"
                className="h-9 px-3 rounded-xl glass-input text-xs text-[#E2E8F0] placeholder-[#718096]"
              />
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="h-9 px-3 rounded-xl glass-input text-xs text-[#E2E8F0] bg-[#0F141E]"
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
          </div>

          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.mode}
                  type="button"
                  disabled={loading}
                  onClick={() => triggerMode(act.mode)}
                  className="shrink-0 px-3 h-8 rounded-xl bg-[#171E2E] border border-white/[0.08] hover:border-[#7C9BFF]/40 hover:bg-[#202A3D] text-xs font-semibold text-[#E2E8F0] flex items-center gap-1.5 disabled:opacity-45 transition-all active:scale-95 cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 text-[#7C9BFF]" />
                  {act.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scrollable Middle Notes Feed — ONLY this region scrolls */}
      <div
        ref={scrollAreaRef}
        onScroll={(e) => {
          setShowScrollTop(e.currentTarget.scrollTop > 220);
        }}
        className="relative flex-1 min-h-0 overflow-y-auto scrollbar-thin px-4 sm:px-7 py-5 bg-[#0F141E]"
      >
        <div className="max-w-6xl mx-auto space-y-5 pb-4">
          {/* Active Extracted Study Image Context Card (Original temp image deleted!) */}
          {imageContext && (
            <div className="rounded-2xl surface-3d-elevated border-[#6EE7B7]/25 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setImageContextExpanded((v) => !v)}
                  className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                >
                  <span className="px-2 py-0.5 rounded-full bg-[#6EE7B7]/14 border border-[#6EE7B7]/30 text-[10px] font-bold text-[#6EE7B7] shrink-0">
                    Active Context · Image Deleted
                  </span>
                  <span className="text-xs font-semibold text-[#E2E8F0] truncate">
                    {imageContext.summary}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#94A3B8] shrink-0 transition-transform ${
                      imageContextExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => void handleRemoveImageContext()}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-[#94A3B8] hover:text-[#F29B9B] hover:bg-[#F29B9B]/10 cursor-pointer"
                >
                  Remove
                </button>
              </div>
              {imageContextExpanded && (
                <div className="pt-2 border-t border-white/[0.08] max-h-60 overflow-y-auto scrollbar-thin">
                  <AiMarkdown content={imageContext.text} />
                </div>
              )}
            </div>
          )}

          {extractError && (
            <div className="p-3.5 rounded-2xl bg-[#F29B9B]/10 border border-[#F29B9B]/30 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#F29B9B] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {extractError.message}
              </span>
              <div className="flex items-center gap-2">
                {extractError.tempId && (
                  <button
                    type="button"
                    disabled={extractingImage}
                    onClick={() => void handleRetryImageExtract(extractError.tempId!)}
                    className="btn-3d-primary px-3 h-7 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Retry Extraction
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExtractError(null)}
                  className="text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {retryState && (
            <div className="p-3.5 rounded-2xl bg-[#F29B9B]/10 border border-[#F29B9B]/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-[#F29B9B] min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{retryState.message}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => triggerMode(retryState.mode, retryState.overrides)}
                  className="inline-flex items-center gap-1.5 px-3.5 h-8 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setRetryState(null)}
                  className="p-1.5 text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {history.map((turn, idx) => {
            const isLatest = idx === history.length - 1;
            return (
              <motion.div
                key={turn.id}
                ref={isLatest ? latestMsgRef : null}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className={`scroll-mt-4 flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {turn.role === 'user' ? (
                  <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tr-sm px-4 py-2.5 text-xs sm:text-sm font-semibold bg-[#7C9BFF] text-[#0F141E] shadow-lg shadow-[#7C9BFF]/15 leading-relaxed">
                    {turn.text}
                  </div>
                ) : (
                  <div className="w-full rounded-2xl rounded-tl-sm bg-[#171E2E] border border-white/[0.08] px-4 sm:px-6 py-5 shadow-[0_8px_24px_rgba(4,8,16,0.35)]">
                    <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/[0.08]">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#7C9BFF] flex items-center gap-1.5">
                        <Brain className="w-3.5 h-3.5" /> Momentum AI Notes
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopy(turn.id, turn.text)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#202A3D] hover:bg-[#2a3750] border border-white/[0.08] text-[10px] font-semibold text-[#E2E8F0] transition-colors cursor-pointer"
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
            <div
              aria-label="Thinking"
              className="flex items-center gap-1.5 px-4 py-3.5 rounded-2xl rounded-tl-sm bg-[#171E2E] border border-white/[0.08] w-fit"
            >
              <span className="w-2 h-2 rounded-full bg-[#7C9BFF] animate-bounce [animation-delay:0ms]" />
              <span className="w-2 h-2 rounded-full bg-[#7C9BFF] animate-bounce [animation-delay:150ms]" />
              <span className="w-2 h-2 rounded-full bg-[#7C9BFF] animate-bounce [animation-delay:300ms]" />
            </div>
          )}
        </div>

        {showScrollTop && (
          <button
            type="button"
            onClick={() => scrollAreaRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Scroll to top"
            className="fixed bottom-24 right-6 z-30 inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold shadow-lg transition-all active:scale-95 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            Top
          </button>
        )}
      </div>

      {/* FIXED Bottom Prompt Bar */}
      <div className="flex-none z-20 px-4 sm:px-7 py-3 bg-[#131A27] border-t border-white/[0.08]">
        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleUploadStudyImage}
          className="hidden"
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!input.trim() || loading) return;
            triggerMode('chat', { message: input.trim() });
          }}
          className="max-w-6xl mx-auto p-1.5 rounded-2xl surface-3d flex gap-2"
        >
          <button
            type="button"
            disabled={extractingImage || loading}
            onClick={() => imageInputRef.current?.click()}
            title="Upload textbook page, handwritten notes, or question screenshot"
            aria-label="Upload study image"
            className="h-10 w-10 rounded-xl surface-3d-well text-[#94A3B8] hover:text-[#A8D8E8] hover:border-[#7C9BFF]/40 flex items-center justify-center disabled:opacity-45 cursor-pointer shrink-0 transition-colors"
          >
            {extractingImage ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#7C9BFF]" />
            ) : (
              <ImageIcon className="w-4 h-4" />
            )}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              imageContext
                ? 'Ask anything about the extracted image (e.g. Solve Q2 step by step)...'
                : 'Ask a doubt, upload a question photo, or request revision notes...'
            }
            className="flex-1 min-w-0 h-10 px-4 rounded-xl bg-[#0F141E] border border-white/[0.08] text-sm text-[#E2E8F0] placeholder-[#718096] focus:border-[#7C9BFF] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="btn-3d-primary px-4 sm:px-5 h-10 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-45 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
        </form>
        {sessionId && (
          <p className="max-w-6xl mx-auto mt-1 text-[10px] text-[#718096] truncate">
            {extractingImage
              ? 'Extracting text & structure from image — temporary image will auto-delete right after verification...'
              : 'Uploaded images are extracted to text and auto-deleted after verification.'}
          </p>
        )}
      </div>

      {/* Clear Chat Confirmation Modal (Full Session + Image Context Reset) */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-[80] bg-[#0F141E]/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl surface-3d-elevated p-5 space-y-4"
          >
            <div className="space-y-1.5">
              <h3 className="font-heading text-base font-bold text-[#E2E8F0]">
                Start a fresh AI session?
              </h3>
              <p className="text-xs text-[#94A3B8] leading-relaxed">
                This clears all conversation messages, resets your AI session ID, and deletes all extracted image context &amp; temporary uploads. The AI will not remember any previous image.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="btn-3d-secondary h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={() => void handleClearHistoryConfirmed()}
                className="h-9 px-4 rounded-xl bg-[#F29B9B] hover:bg-[#f0b0b0] text-[#0F141E] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {clearing ? 'Clearing...' : 'Clear & Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </StudyMateShell>
  );
}

export default function StudyAiPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#0F141E]">
          <Loader2 className="w-6 h-6 animate-spin text-[#7C9BFF]" />
        </div>
      }
    >
      <StudyAiAssistantContent />
    </Suspense>
  );
}
