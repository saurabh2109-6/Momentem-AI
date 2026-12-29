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
import {
  OptionPillGroup,
  QUESTION_COUNT_OPTIONS,
  TIME_PER_QUESTION_OPTIONS,
} from '@/components/ui/UiKit';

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
  const [timePerQuestionSec, setTimePerQuestionSec] = useState(30);
  const [questionTypes, setQuestionTypes] = useState<QuestionType[]>(['MCQ']);
  const [quizLanguage, setQuizLanguage] = useState<SupportedLanguageCode | ''>('');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveLanguage = normalizeQuestionLanguage(quizLanguage || globalLanguage);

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
      subtitle="Configure your syllabus, difficulty, question count, and language"
    >
      <div className="rounded-2xl border border-white/[0.08] bg-[#171E2E] shadow-[0_14px_36px_rgba(4,8,16,0.36)] overflow-hidden">
        <div className="h-[2px] bg-gradient-to-r from-transparent via-[#7C9BFF] to-transparent" />
        <form onSubmit={handleStartQuiz} className="p-5 sm:p-7 space-y-6">
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="p-3.5 rounded-xl bg-[#F29B9B]/10 border border-[#F29B9B]/30 text-xs text-[#F29B9B]"
              >
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Course, Exam, Subject, Topic */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="solo-course"
                className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-1.5"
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
                className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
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
                className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-1.5"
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
                className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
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
                className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-1.5"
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
                className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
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
                className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-1.5"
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
                className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
              />
              <datalist id="solo-topic-list">
                {topicSuggestions.map((t) => (
                  <option key={t.id} value={t.name} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Difficulty & Question Language */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-2">
                5. Quiz Level
              </label>
              <div
                className={`grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0F141E] border border-white/[0.08] ${
                  progressiveMode ? 'opacity-45' : ''
                }`}
              >
                {(['EASY', 'MEDIUM', 'HARD'] as const).map((lvl) => {
                  const isActive = difficulty === lvl && !progressiveMode;
                  const tone = isActive
                    ? lvl === 'EASY'
                      ? 'bg-[#6EE7B7]/18 border-[#6EE7B7]/40 text-[#6EE7B7]'
                      : lvl === 'HARD'
                      ? 'bg-[#F29B9B]/18 border-[#F29B9B]/40 text-[#F29B9B]'
                      : 'bg-[#7C9BFF]/20 border-[#7C9BFF]/45 text-[#E2E8F0]'
                    : 'border-transparent text-[#94A3B8] hover:text-[#E2E8F0]';
                  return (
                    <button
                      key={lvl}
                      type="button"
                      disabled={progressiveMode}
                      onClick={() => setDifficulty(lvl)}
                      className={`h-9 rounded-lg border text-xs font-semibold transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed ${tone}`}
                    >
                      {lvl.charAt(0) + lvl.slice(1).toLowerCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-2">
                6. Question Language (Questions Only)
              </label>
              <LanguageSelector
                value={effectiveLanguage}
                onChange={handleQuestionLanguageChange}
                ariaLabel="Choose English or Hindi for quiz questions"
              />
            </div>

            {/* Shared Uniform Pill Selectors (identical to Quiz Battle) */}
            <div>
              <label className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-2">
                Number of Questions
              </label>
              <OptionPillGroup
                options={QUESTION_COUNT_OPTIONS}
                value={questionCount}
                onChange={setQuestionCount}
                ariaLabel="Select number of quiz questions"
              />
            </div>

            <div>
              <label className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-2">
                Seconds Per Question
              </label>
              <OptionPillGroup
                options={TIME_PER_QUESTION_OPTIONS}
                value={timePerQuestionSec}
                onChange={setTimePerQuestionSec}
                ariaLabel="Select seconds per question"
              />
            </div>
          </div>

          {/* Question Formats */}
          <div>
            <label className="text-[11px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] block mb-2">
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
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => toggleQuestionType(fmt.id)}
                    className={`h-9 px-3.5 rounded-xl text-xs font-semibold border transition-all active:scale-95 cursor-pointer ${
                      active
                        ? 'bg-[#7C9BFF]/18 border-[#7C9BFF]/45 text-[#7C9BFF]'
                        : 'bg-[#0F141E] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:border-[#7C9BFF]/30'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            <label className="p-3.5 rounded-xl bg-[#0F141E] border border-white/[0.08] hover:border-[#7C9BFF]/30 transition-colors flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-[#E2E8F0] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                  Progressive Difficulty Mode
                </p>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Starts Easy, adapts to Medium &amp; Hard based on live accuracy
                </p>
              </div>
              <input
                type="checkbox"
                checked={progressiveMode}
                onChange={(e) => setProgressiveMode(e.target.checked)}
                className="w-4 h-4 accent-[#7C9BFF] shrink-0"
              />
            </label>

            <label className="p-3.5 rounded-xl bg-[#0F141E] border border-white/[0.08] hover:border-[#7C9BFF]/30 transition-colors flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-[#E2E8F0]">Negative Marking (-25%)</p>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Deducts 25% of points on wrong answers (optional exam simulation)
                </p>
              </div>
              <input
                type="checkbox"
                checked={negativeMarking}
                onChange={(e) => setNegativeMarking(e.target.checked)}
                className="w-4 h-4 accent-[#7C9BFF] shrink-0"
              />
            </label>
          </div>

          <motion.button
            type="submit"
            disabled={generating}
            whileHover={{ y: generating ? 0 : -1 }}
            whileTap={{ scale: generating ? 1 : 0.95 }}
            className="btn-shimmer w-full sm:w-auto px-7 h-11 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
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
      </div>
    </StudyMateShell>
  );
}

export default function SoloQuizSetupPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#0F141E]">
          <Loader2 className="w-6 h-6 animate-spin text-[#7C9BFF]" />
        </div>
      }
    >
      <SoloQuizSetupInner />
    </Suspense>
  );
}
