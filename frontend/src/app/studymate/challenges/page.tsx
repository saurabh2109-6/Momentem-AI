'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Check, Loader2, Send, Swords, X } from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';
import { StudyMateShell } from '@/components/StudyMateShell';
import { LanguageSelector } from '@/components/LanguageSelector';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizeQuestionLanguage, type SupportedLanguageCode } from '@/utils/i18n';
import { SpotlightCard } from '@/components/ui/MotionPrimitives';

interface FriendOption {
  userId: string;
  username: string;
  displayName: string;
  isOnline: boolean;
}

interface ExamSuggestion {
  id: string;
  name: string;
}

interface SubjectSuggestion {
  id: string;
  name: string;
  topics: Array<{ id: string; name: string }>;
}

interface ChallengeRow {
  id: string;
  examName: string;
  subjectName: string;
  difficulty: string;
  questionCount: number;
  timePerQuestionSec: number;
  status: string;
  battleId?: string | null;
  sender?: { displayName?: string; username?: string } | null;
  receiver?: { displayName?: string; username?: string } | null;
}

const COURSE_SUGGESTIONS = [
  'B.Tech CSE',
  'BCA / MCA',
  'B.Sc / M.Sc',
  'UPSC Civil Services',
  'SSC / Banking',
  'Class 12 Science (PCM/PCB)',
];

function ChallengesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialFriendId = searchParams.get('friendId') || '';

  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [friendUserId, setFriendUserId] = useState(initialFriendId);
  const [examSuggestions, setExamSuggestions] = useState<ExamSuggestion[]>([]);
  const [subjectSuggestions, setSubjectSuggestions] = useState<SubjectSuggestion[]>([]);

  const [course, setCourse] = useState(searchParams.get('course') || '');
  const [examName, setExamName] = useState(searchParams.get('exam') || '');
  const [subjectName, setSubjectName] = useState(searchParams.get('subject') || '');
  const [topicName, setTopicName] = useState(searchParams.get('topic') || '');

  const [difficulty, setDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>('MEDIUM');
  const [questionCount, setQuestionCount] = useState(5);
  const [timePerQuestionSec, setTimePerQuestionSec] = useState(30);
  const [negativeMarking, setNegativeMarking] = useState(false);
  const { language: globalLanguage } = useLanguage();
  const [battleLanguage, setBattleLanguage] = useState<SupportedLanguageCode | ''>('');

  const [incoming, setIncoming] = useState<ChallengeRow[]>([]);
  const [outgoing, setOutgoing] = useState<ChallengeRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadChallengesAndFriends = useCallback(async () => {
    try {
      const [friendsRes, chRes, examsRes] = await Promise.all([
        api.get('/studymate/friends/overview'),
        api.get('/studymate/challenges'),
        api.get('/studymate/exams').catch(() => ({ data: [] })),
      ]);
      const fList = Array.isArray(friendsRes.data) ? (friendsRes.data as FriendOption[]) : [];
      setFriends(fList);
      if (!friendUserId && fList.length > 0) setFriendUserId(fList[0].userId);

      setIncoming(Array.isArray(chRes.data?.incoming) ? chRes.data.incoming : []);
      setOutgoing(Array.isArray(chRes.data?.outgoing) ? chRes.data.outgoing : []);

      const exList = Array.isArray(examsRes.data) ? (examsRes.data as ExamSuggestion[]) : [];
      setExamSuggestions(exList);
    } catch {
      setFeedback('Could not load challenge center.');
    }
  }, [friendUserId]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/studymate/friends/overview'),
      api.get('/studymate/challenges'),
      api.get('/studymate/exams').catch(() => ({ data: [] })),
    ])
      .then(([friendsRes, chRes, examsRes]) => {
        if (!active) return;
        const fList = Array.isArray(friendsRes.data) ? (friendsRes.data as FriendOption[]) : [];
        setFriends(fList);
        if (!friendUserId && fList.length > 0) setFriendUserId(fList[0].userId);

        setIncoming(Array.isArray(chRes.data?.incoming) ? chRes.data.incoming : []);
        setOutgoing(Array.isArray(chRes.data?.outgoing) ? chRes.data.outgoing : []);

        const exList = Array.isArray(examsRes.data) ? (examsRes.data as ExamSuggestion[]) : [];
        setExamSuggestions(exList);
      })
      .catch(() => {
        if (active) setFeedback('Could not load challenge center.');
      });

    const socket = getBattleSocket();
    if (!socket) {
      return () => {
        active = false;
      };
    }

    const refresh = () => {
      void loadChallengesAndFriends();
    };
    const onAccepted = (payload: { battleId?: string }) => {
      if (payload?.battleId) {
        router.push(`/studymate/battles/${payload.battleId}`);
      }
    };

    socket.on('challenge:received', refresh);
    socket.on('challenge:rejected', refresh);
    socket.on('challenge:accepted', onAccepted);
    return () => {
      active = false;
      socket.off('challenge:received', refresh);
      socket.off('challenge:rejected', refresh);
      socket.off('challenge:accepted', onAccepted);
    };
  }, [friendUserId, loadChallengesAndFriends, router]);

  // Load autocomplete subject/topic suggestions if exam matches a catalog entry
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
        setSubjectSuggestions(
          Array.isArray(res.data?.subjects) ? (res.data.subjects as SubjectSuggestion[]) : [],
        );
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

  const handleSendChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCourse = course.trim();
    const cleanExam = examName.trim();
    const cleanSubject = subjectName.trim();
    const cleanTopic = topicName.trim();

    if (!friendUserId || !cleanCourse || !cleanExam || !cleanSubject || !cleanTopic) {
      setFeedback('Select a friend and fill in Course, Exam, Subject, and Topic.');
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const resolved = await api.post('/studymate/catalog/resolve', {
        course: cleanCourse,
        examName: cleanExam,
        subjectName: cleanSubject,
        topicName: cleanTopic,
      });

      const { examId, subjectId, topicId } = resolved.data;
      await api.post('/studymate/challenges', {
        friendUserId,
        examId,
        subjectId,
        topicIds: [topicId],
        difficulty,
        questionCount,
        questionTypes: ['MCQ'],
        timePerQuestionSec,
        negativeMarking,
        language: normalizeQuestionLanguage(battleLanguage || globalLanguage),
      });
      setFeedback('Challenge invitation sent live! Waiting for your friend to accept.');
      await loadChallengesAndFriends();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFeedback(msg || 'Failed to send challenge invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAccept = async (id: string) => {
    setAcceptingId(id);
    setFeedback(null);
    try {
      const res = await api.post(`/studymate/challenges/${id}/accept`);
      if (res.data?.battleId) {
        router.push(`/studymate/battles/${res.data.battleId}`);
      }
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFeedback(msg || 'Could not start multiplayer battle.');
    } finally {
      setAcceptingId(null);
    }
  };

  const handleReject = async (id: string) => {
    await api.post(`/studymate/challenges/${id}/reject`);
    await loadChallengesAndFriends();
  };

  return (
    <StudyMateShell
      title="1v1 Quiz Battles & Challenges"
      subtitle="Enter opponent, course, exam, subject, topic, level, and question language to launch a live battle"
    >
      {feedback && (
        <div className="mb-5 p-3.5 rounded-xl bg-indigo-500/15 border border-indigo-400/30 text-xs text-indigo-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Challenge Builder */}
        <SpotlightCard hoverLift={false} className="lg:col-span-2">
          <form onSubmit={handleSendChallenge} className="p-6 space-y-5">
            <h2 className="font-bold text-white flex items-center gap-2">
              <Swords className="w-4 h-4 text-indigo-300" />
              Create Battle Challenge
            </h2>

            {friends.length === 0 ? (
              <div className="p-4 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 space-y-2">
                <p>You need at least one accepted friend before starting a 1v1 challenge.</p>
                <Link
                  href="/friends"
                  className="text-indigo-300 font-bold hover:underline inline-block"
                >
                  Go to Friends to add connections &rarr;
                </Link>
              </div>
            ) : (
              <>
                <div>
                  <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5">
                    Select Opponent
                  </label>
                  <select
                    value={friendUserId}
                    onChange={(e) => setFriendUserId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white bg-[#0b1024]"
                  >
                    {friends.map((f) => (
                      <option key={f.userId} value={f.userId}>
                        {f.displayName} (@{f.username}) {f.isOnline ? '• Online' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Direct Game Inputs: Course, Exam, Subject, Topic */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="battle-course"
                      className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5"
                    >
                      Course
                    </label>
                    <input
                      id="battle-course"
                      type="text"
                      required
                      list="battle-course-list"
                      value={course}
                      onChange={(e) => setCourse(e.target.value)}
                      placeholder="e.g. B.Tech CSE, UPSC Prep"
                      className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                    />
                    <datalist id="battle-course-list">
                      {COURSE_SUGGESTIONS.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="battle-exam"
                      className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5"
                    >
                      Exam
                    </label>
                    <input
                      id="battle-exam"
                      type="text"
                      required
                      list="battle-exam-list"
                      value={examName}
                      onChange={(e) => {
                        setExamName(e.target.value);
                        setSubjectSuggestions([]);
                      }}
                      placeholder="e.g. UPSC CSE, GATE CSE, JEE"
                      className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                    />
                    <datalist id="battle-exam-list">
                      {examSuggestions.map((ex) => (
                        <option key={ex.id} value={ex.name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="battle-subject"
                      className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5"
                    >
                      Subject
                    </label>
                    <input
                      id="battle-subject"
                      type="text"
                      required
                      list="battle-subject-list"
                      value={subjectName}
                      onChange={(e) => setSubjectName(e.target.value)}
                      placeholder="e.g. Indian Polity, Algorithms"
                      className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                    />
                    <datalist id="battle-subject-list">
                      {subjectSuggestions.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="battle-topic"
                      className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5"
                    >
                      Topic
                    </label>
                    <input
                      id="battle-topic"
                      type="text"
                      required
                      list="battle-topic-list"
                      value={topicName}
                      onChange={(e) => setTopicName(e.target.value)}
                      placeholder="e.g. Preamble, Dynamic Programming"
                      className="w-full h-11 px-3.5 rounded-xl glass-input text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                    />
                    <datalist id="battle-topic-list">
                      {topicSuggestions.map((t) => (
                        <option key={t.id} value={t.name} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {/* Level & Question Language */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5">
                      Quiz Level
                    </label>
                    <div className="relative grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/10">
                      {(['EASY', 'MEDIUM', 'HARD'] as const).map((lvl) => {
                        const active = difficulty === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setDifficulty(lvl)}
                            className={`relative z-10 h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                              active ? 'text-white' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="battle-difficulty-pill"
                                transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                className="absolute inset-0 rounded-lg bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 shadow-md -z-10"
                              />
                            )}
                            {lvl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5">
                      Question Language (Questions Only)
                    </label>
                    <LanguageSelector
                      value={normalizeQuestionLanguage(battleLanguage || globalLanguage)}
                      onChange={(code) => setBattleLanguage(code)}
                      ariaLabel="Battle question language (English or Hindi)"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5">
                      Questions ({questionCount})
                    </label>
                    <select
                      value={questionCount}
                      onChange={(e) => setQuestionCount(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl glass-input text-sm text-white bg-[#0b1024]"
                    >
                      {[3, 5, 7, 10, 15].map((n) => (
                        <option key={n} value={n}>
                          {n} Questions
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-1.5">
                      Time Per Question
                    </label>
                    <select
                      value={timePerQuestionSec}
                      onChange={(e) => setTimePerQuestionSec(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl glass-input text-sm text-white bg-[#0b1024]"
                    >
                      {[15, 20, 30, 45, 60].map((s) => (
                        <option key={s} value={s}>
                          {s} seconds
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center gap-2 pt-5 cursor-pointer text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={negativeMarking}
                      onChange={(e) => setNegativeMarking(e.target.checked)}
                      className="w-4 h-4 accent-indigo-500"
                    />
                    Negative marking (-25%)
                  </label>
                </div>

                <motion.button
                  type="submit"
                  whileHover={{ scale: submitting ? 1 : 1.01 }}
                  whileTap={{ scale: submitting ? 1 : 0.985 }}
                  disabled={submitting}
                  className="btn-shimmer px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 text-white text-xs font-bold flex items-center gap-2 shadow-lg shadow-indigo-500/25 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  Send Battle Invitation
                </motion.button>
              </>
            )}
          </form>
        </SpotlightCard>

        {/* Invitations Column */}
        <div className="space-y-6">
          <SpotlightCard hoverLift={false} className="p-5 space-y-3">
            <h2 className="font-bold text-sm text-white">Incoming Challenges</h2>
            {incoming.length === 0 ? (
              <p className="text-xs text-slate-400">No incoming invitations right now.</p>
            ) : (
              incoming.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-white">
                      {c.sender?.displayName || c.sender?.username || 'Friend'}
                    </p>
                    <p className="text-slate-400 mt-0.5">
                      {c.examName} &middot; {c.subjectName} &middot; {c.difficulty} &middot;{' '}
                      {c.questionCount}Q ({c.timePerQuestionSec}s)
                    </p>
                  </div>
                  {c.status === 'PENDING' ? (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleAccept(c.id)}
                        disabled={acceptingId === c.id}
                        className="flex-1 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {acceptingId === c.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        {acceptingId === c.id ? 'Generating...' : 'Accept'}
                      </button>
                      <button
                        onClick={() => handleReject(c.id)}
                        disabled={acceptingId === c.id}
                        className="px-3 h-8 rounded-lg bg-rose-500/15 border border-rose-400/30 text-rose-300 font-bold cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : c.battleId ? (
                    <Link
                      href={`/studymate/battles/${c.battleId}`}
                      className="inline-block text-indigo-300 font-bold hover:underline"
                    >
                      Open Battle Room &rarr;
                    </Link>
                  ) : (
                    <span className="text-slate-400">{c.status}</span>
                  )}
                </div>
              ))
            )}
          </SpotlightCard>

          <SpotlightCard hoverLift={false} className="p-5 space-y-3">
            <h2 className="font-bold text-sm text-white">Sent Invitations</h2>
            {outgoing.length === 0 ? (
              <p className="text-xs text-slate-400">No outgoing invitations.</p>
            ) : (
              outgoing.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">
                      To {c.receiver?.displayName || c.receiver?.username || 'Friend'}
                    </p>
                    <p className="text-slate-400 truncate">
                      {c.examName} &middot; {c.questionCount}Q &middot; {c.status}
                    </p>
                  </div>
                  {c.battleId && (
                    <Link
                      href={`/studymate/battles/${c.battleId}`}
                      className="px-2.5 py-1 rounded-lg bg-indigo-500 text-white font-bold shrink-0"
                    >
                      Join
                    </Link>
                  )}
                </div>
              ))
            )}
          </SpotlightCard>
        </div>
      </div>
    </StudyMateShell>
  );
}

export default function ChallengesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#030612]">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
        </div>
      }
    >
      <ChallengesPageContent />
    </Suspense>
  );
}
