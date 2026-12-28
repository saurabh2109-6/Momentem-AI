'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Play, Sparkles } from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizeQuestionLanguage, type SupportedLanguageCode } from '@/utils/i18n';
import { SpotlightCard } from '@/components/ui/MotionPrimitives';

type DifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD';
type QuestionType = 'MCQ' | 'MULTI_SELECT' | 'TRUE_FALSE' | 'NUMERICAL';

interface ExamSuggestion {
  id: string;
  name: string;
  course?: string | null;
}

interface SubjectSuggestion {
  id: string;
  name: string;
  topics: Array<{ id: string; name: string }>;
}

const COURSE_SUGGESTIONS = [
  'B.Tech CSE',
  'B.Tech ECE',
  'BCA / MCA',
  'B.Sc / M.Sc',
  'UPSC Civil Services',
  'SSC / Banking',
  'Class 12 Science (PCM/PCB)',
  'MBBS / Medical',
];

function SoloQuizSetupInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { language: globalLanguage, setLanguage } = useLanguage();

  const [examSuggestions, setExamSuggestions] = useState<ExamSuggestion[]>([]);
  const [subjectSuggestions, setSubjectSuggestions] = useState<SubjectSuggestion[]>([]);

  const [course, setCourse] = useState(searchParams.get('course') || '');
  const [examName, setExamName] = useState(searchParams.get('exam') || '');
  const [subjectName, setSubjectName] = useState(searchParams.get('subject') || '');
  const [topicName, setTopicName] = useState(searchParams.get('topic') || '');

  const [difficulty, setDifficulty] = useState<DifficultyLevel>('MEDIUM');
  const [progressiveMode, setProgressiveMode] = useState(false);
  const [negativeMarking, setNegativeMarking] = useState(false);
  const [questionCount, setQuestionCount] = useState(5);
  const [timePerQuestionSec, setTimePerQuestionSec] = useState(45);
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>(['MCQ']);
  const [quizLanguage, setQuizLanguage] = useState<SupportedLanguageCode | ''>('');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveLanguage = normalizeQuestionLanguage(quizLanguage || globalLanguage);

  // Load autocomplete suggestions & user preferences silently in background
  useEffect(() => {
    Promise.all([
      api.get('/studymate/exams').catch(() => ({ data: [] })),
      api.get('/profile/me').catch(() => null),
    ]).then(([examRes, profileRes]) => {
      const list = Array.isArray(examRes.data) ? (examRes.data as ExamSuggestion[]) : [];
      setExamSuggestions(list);
      const prof = profileRes?.data;
      if (prof) {
        if (prof.preferredDifficulty) setDifficulty(prof.preferredDifficulty);
        if (typeof prof.progressiveMode === 'boolean') setProgressiveMode(prof.progressiveMode);
        if (typeof prof.negativeMarking === 'boolean') setNegativeMarking(prof.negativeMarking);
      }
    });
  }, []);

  // Dynamically load subject/topic suggestions when typed exam matches a catalog exam
  useEffect(() => {
    const match = examSuggestions.find(
      (e) => e.name.toLowerCase() === examName.trim().toLowerCase(),
    );
    if (!match) return;
    let active = true;
    api
      .get(`/studymate/exams/${match.id}`)
      .then((res) => {
        if (!active) return;
        const subs = Array.isArray(res.data?.subjects)
          ? (res.data.subjects as SubjectSuggestion[])
          : [];
        setSubjectSuggestions(subs);
      })
      .catch(() => {
        if (active) setSubjectSuggestions([]);
      });
    return () => {
      active = false;
    };
  }, [examName, examSuggestions]);

  const matchingSubject = subjectSuggestions.find(
    (s) => s.name.toLowerCase() === subjectName.trim().toLowerCase(),
  );
  const topicSuggestions = matchingSubject?.topics || [];

  const toggleQuestionType = (qt: QuestionType) => {
    setQuestionTypes((prev) => {
      if (prev.includes(qt)) {
        return prev.length > 1 ? prev.filter((x) => x !== qt) : prev;
      }
      return [...prev, qt];
    });
  };

  const handleQuestionLanguageChange = (code: SupportedLanguageCode) => {
    setQuizLanguage(code);
    void setLanguage(code, true);
  };

  const handleStartQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCourse = course.trim();
    const cleanExam = examName.trim();
    const cleanSubject = subjectName.trim();
    const cleanTopic = topicName.trim();

    if (!cleanCourse || !cleanExam || !cleanSubject || !cleanTopic) {
      setError('Please fill in Course, Exam, Subject, and Topic to start your quiz.');
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const resolved = await api.post('/studymate/catalog/resolve', {
        course: cleanCourse,
        examName: cleanExam,
        subjectName: cleanSubject,
        topicName: cleanTopic,
      });

      const { examId, subjectId, topicId } = resolved.data;
      const res = await api.post('/studymate/quizzes/solo', {
        examId,
        subjectId,
        topicIds: [topicId],
        difficulty,
        questionCount,
        questionTypes,
        timePerQuestionSec,
        progressiveMode,
        negativeMarking,
        language: effectiveLanguage,
      });
      router.push(`/studymate/solo/${res.data.attemptId}`);
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data
        ?.message;
      setError(
        Array.isArray(msg)
          ? msg.join(' • ')
          : msg || 'Could not generate quiz questions right now. Please try again.',
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <StudyMateShell
      title="Start Solo Quiz"
      subtitle="Enter your course, exam, subject, topic, level, and question language to launch your AI quiz"
    >
      <SpotlightCard hoverLift={false} className="relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#8B5CF6] via-[#22D3EE] to-transparent" />
        <form onSubmit={handleStartQuiz} className="p-5 sm:p-7 space-y-6">
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
              >
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Direct Inputs: Course, Exam, Subject, Topic */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="solo-course"
                className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5"
              >
                1. Course
              </label>
              <input
                id="solo-course"
                type="text"
                required
                list="solo-course-list"
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                placeholder="e.g. B.Tech CSE, UPSC Prep, Class 12"
                className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white placeholder-[#94A3B8]/70 focus:outline-none focus:border-[#8B5CF6]"
              />
              <datalist id="solo-course-list">
                {COURSE_SUGGESTIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="solo-exam"
                className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5"
              >
                2. Exam
              </label>
              <input
                id="solo-exam"
                type="text"
                required
                list="solo-exam-list"
                value={examName}
                onChange={(e) => {
                  setExamName(e.target.value);
                  setSubjectSuggestions([]);
                }}
                placeholder="e.g. UPSC CSE, GATE CSE, JEE, Semester Exam"
                className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white placeholder-[#94A3B8]/70 focus:outline-none focus:border-[#8B5CF6]"
              />
              <datalist id="solo-exam-list">
                {examSuggestions.map((ex) => (
                  <option key={ex.id} value={ex.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="solo-subject"
                className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5"
              >
                3. Subject
              </label>
              <input
                id="solo-subject"
                type="text"
                required
                list="solo-subject-list"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="e.g. Indian Polity, Algorithms, Economy"
                className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white placeholder-[#94A3B8]/70 focus:outline-none focus:border-[#8B5CF6]"
              />
              <datalist id="solo-subject-list">
                {subjectSuggestions.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="solo-topic"
                className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5"
              >
                4. Topic
              </label>
              <input
                id="solo-topic"
                type="text"
                required
                list="solo-topic-list"
                value={topicName}
                onChange={(e) => setTopicName(e.target.value)}
                placeholder="e.g. Types of Inflation, Preamble, Dynamic Programming"
                className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white placeholder-[#94A3B8]/70 focus:outline-none focus:border-[#8B5CF6]"
              />
              <datalist id="solo-topic-list">
                {topicSuggestions.map((t) => (
                  <option key={t.id} value={t.name} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Level & Question Language (EN / HI only) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
                5. Quiz Level
              </label>
              <div
                className={`relative grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10 ${
                  progressiveMode ? 'opacity-45' : ''
                }`}
              >
                {(['EASY', 'MEDIUM', 'HARD'] as const).map((lvl) => {
                  const isActive = difficulty === lvl && !progressiveMode;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      disabled={progressiveMode}
                      onClick={() => setDifficulty(lvl)}
                      className={`relative z-10 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        isActive ? 'text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="solo-difficulty-pill"
                          transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] hover:from-[#9569FA] hover:to-[#7074F5] shadow-md shadow-[#8B5CF6]/25 -z-10"
                        />
                      )}
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
                6. Question Language (Questions Only)
              </label>
              <LanguageSelector
                value={effectiveLanguage}
                onChange={handleQuestionLanguageChange}
                ariaLabel="Choose English or Hindi for quiz questions"
              />
            </div>

            <div>
              <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
                Number of Questions ({questionCount})
              </label>
              <input
                type="range"
                min={2}
                max={15}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full accent-[#8B5CF6] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 mt-1">
                <span>2Q quick sprint</span>
                <span>15Q marathon</span>
              </div>
            </div>

            <div>
              <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
                Seconds Per Question ({timePerQuestionSec}s)
              </label>
              <select
                value={timePerQuestionSec}
                onChange={(e) => setTimePerQuestionSec(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl glass-input text-sm text-white bg-[#151C32]"
              >
                <option value={20}>20 seconds / Q</option>
                <option value={30}>30 seconds / Q</option>
                <option value={45}>45 seconds / Q</option>
                <option value={60}>60 seconds / Q</option>
                <option value={90}>90 seconds / Q</option>
              </select>
            </div>
          </div>

          {/* Question Formats */}
          <div>
            <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
              Question Formats
            </label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'MCQ', label: 'Single MCQ' },
                  { id: 'MULTI_SELECT', label: 'Multi-Select' },
                  { id: 'TRUE_FALSE', label: 'True / False' },
                  { id: 'NUMERICAL', label: 'Numerical' },
                ] as const
              ).map((fmt) => {
                const active = questionTypes.includes(fmt.id);
                return (
                  <motion.button
                    key={fmt.id}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={() => toggleQuestionType(fmt.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#22D3EE]/15 border-[#8B5CF6]/45 text-[#22D3EE]'
                        : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                    }`}
                  >
                    {fmt.label}
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Mode Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            <label className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#8B5CF6]/35 transition-colors flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#C4B5FD]" />
                  Progressive Difficulty Mode
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Starts Easy, adapts to Medium &amp; Hard based on live accuracy
                </p>
              </div>
              <input
                type="checkbox"
                checked={progressiveMode}
                onChange={(e) => setProgressiveMode(e.target.checked)}
                className="w-4 h-4 accent-[#8B5CF6] shrink-0"
              />
            </label>

            <label className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#8B5CF6]/35 transition-colors flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-white">Negative Marking (-25%)</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Deducts 25% of points on wrong answers (optional exam simulation)
                </p>
              </div>
              <input
                type="checkbox"
                checked={negativeMarking}
                onChange={(e) => setNegativeMarking(e.target.checked)}
                className="w-4 h-4 accent-[#8B5CF6] shrink-0"
              />
            </label>
          </div>

          <motion.button
            type="submit"
            disabled={generating}
            whileHover={{ scale: generating ? 1 : 1.01 }}
            whileTap={{ scale: generating ? 1 : 0.985 }}
            className="btn-shimmer w-full sm:w-auto px-7 py-3.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] hover:from-[#9569FA] hover:to-[#7074F5] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-[0_10px_26px_rgba(139,92,246,0.3)] disabled:opacity-60 cursor-pointer"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating {effectiveLanguage === 'hi' ? 'Hindi' : 'English'} Questions...
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                Generate &amp; Start Quiz ({effectiveLanguage === 'hi' ? 'हिन्दी' : 'English'})
              </>
            )}
          </motion.button>
        </form>
      </SpotlightCard>
    </StudyMateShell>
  );
}

export default function SoloQuizSetupPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#080B18]">
          <Loader2 className="w-6 h-6 animate-spin text-[#C4B5FD]" />
        </div>
      }
    >
      <SoloQuizSetupInner />
    </Suspense>
  );
}
