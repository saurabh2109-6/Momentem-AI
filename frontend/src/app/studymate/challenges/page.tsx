'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  GraduationCap,
  Hash,
  Inbox,
  Layers,
  Loader2,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
  X,
} from 'lucide-react';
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
  battleStatus?: 'WAITING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | null;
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

const QUICK_PRESETS = [
  { label: 'Blitz', count: 3, time: 15 },
  { label: 'Classic', count: 5, time: 30 },
  { label: 'Pro', count: 10, time: 45 },
];

function statusStyle(status: string): string {
  switch (status) {
    case 'ACCEPTED':
      return 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300';
    case 'REJECTED':
      return 'bg-rose-500/15 border-rose-400/30 text-rose-300';
    case 'PENDING':
      return 'bg-amber-500/15 border-amber-400/35 text-amber-200';
    default:
      return 'bg-white/5 border-white/10 text-slate-300';
  }
}

function difficultyStyle(level: string): string {
  switch (level) {
    case 'EASY':
      return 'text-emerald-300 bg-emerald-500/10 border-emerald-400/25';
    case 'HARD':
      return 'text-rose-300 bg-rose-500/10 border-rose-400/25';
    default:
      return 'text-amber-200 bg-amber-500/10 border-amber-400/25';
  }
}

function avatarGradient(name: string): string {
  const palette = [
    'from-indigo-500 to-purple-500',
    'from-sky-500 to-indigo-500',
    'from-violet-500 to-fuchsia-500',
    'from-emerald-500 to-cyan-500',
    'from-amber-500 to-rose-500',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash + name.charCodeAt(i)) % palette.length;
  return palette[hash];
}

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
  const [feedback, setFeedback] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [friendPickerOpen, setFriendPickerOpen] = useState(false);
  const [friendSearch, setFriendSearch] = useState('');
  const [friendFilter, setFriendFilter] = useState<'all' | 'online'>('all');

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
      setFeedback({ text: 'Could not load challenge center.', tone: 'err' });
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
        if (active) setFeedback({ text: 'Could not load challenge center.', tone: 'err' });
      });

    const socket = getBattleSocket();
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void loadChallengesAndFriends();
      }
    };
    const onAccepted = (payload: { battleId?: string }) => {
      if (payload?.battleId) {
        router.push(`/studymate/battles/${payload.battleId}`);
      }
    };

    if (socket) {
      socket.on('challenge:received', refresh);
      socket.on('challenge:rejected', refresh);
      socket.on('challenge:accepted', onAccepted);
    }

    // Keep invitations fresh even across separate serverless instances
    const pollTimer = setInterval(refresh, 7000);

    return () => {
      active = false;
      clearInterval(pollTimer);
      if (socket) {
        socket.off('challenge:received', refresh);
        socket.off('challenge:rejected', refresh);
        socket.off('challenge:accepted', onAccepted);
      }
    };
  }, [friendUserId, loadChallengesAndFriends, router]);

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
      setFeedback({
        text: 'Select a friend and fill in Course, Exam, Subject, and Topic.',
        tone: 'err',
      });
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
      setFeedback({
        text: 'Battle invitation sent live! Your friend gets a pop-up notification right away.',
        tone: 'ok',
      });
      await loadChallengesAndFriends();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFeedback({ text: msg || 'Failed to send challenge invitation.', tone: 'err' });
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
      setFeedback({ text: msg || 'Could not start multiplayer battle.', tone: 'err' });
    } finally {
      setAcceptingId(null);
    }
  };

  const handleReject = async (id: string) => {
    await api.post(`/studymate/challenges/${id}/reject`);
    await loadChallengesAndFriends();
  };

  const onlineCount = friends.filter((f) => f.isOnline).length;
  const pendingIncomingCount = incoming.filter((c) => c.status === 'PENDING').length;
  const selectedFriend = friends.find((f) => f.userId === friendUserId) || null;
  const filteredFriends = friends.filter((f) => {
    if (friendFilter === 'online' && !f.isOnline) return false;
    const q = friendSearch.trim().toLowerCase();
    if (!q) return true;
    return f.displayName.toLowerCase().includes(q) || f.username.toLowerCase().includes(q);
  });

  const getDisplayStatus = (c: ChallengeRow): { label: string; styleKey: string } => {
    if (c.battleStatus === 'COMPLETED') return { label: 'COMPLETED', styleKey: 'COMPLETED' };
    if (c.battleStatus === 'CANCELLED') return { label: 'CANCELLED', styleKey: 'REJECTED' };
    if (c.battleStatus === 'IN_PROGRESS') return { label: 'LIVE', styleKey: 'PENDING' };
    if (c.battleStatus === 'WAITING') return { label: 'WAITING', styleKey: 'ACCEPTED' };
    return { label: c.status, styleKey: c.status };
  };

  return (
    <StudyMateShell
      title="1v1 Quiz Battle Arena"
      subtitle="Pick a rival, customize the syllabus, and race on synced questions"
    >
      <div className="space-y-6 min-w-0">
        {/* Arena Summary Pills */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="glass-surface-elevated rounded-2xl px-4 py-3.5 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center text-emerald-300 shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                Friends Online
              </p>
              <p className="text-lg font-extrabold text-white leading-tight">
                {onlineCount} <span className="text-xs font-medium text-slate-400">/ {friends.length}</span>
              </p>
            </div>
          </div>

          <div className="glass-surface-elevated rounded-2xl px-4 py-3.5 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center text-indigo-300 shrink-0">
              <Inbox className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                Incoming Invites
              </p>
              <p className="text-lg font-extrabold text-white leading-tight flex items-center gap-2">
                {pendingIncomingCount}
                {pendingIncomingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/25 text-indigo-200 border border-indigo-400/35">
                    Action needed
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="glass-surface-elevated rounded-2xl px-4 py-3.5 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-400/25 flex items-center justify-center text-purple-300 shrink-0">
              <Swords className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">
                Sent Challenges
              </p>
              <p className="text-lg font-extrabold text-white leading-tight">{outgoing.length}</p>
            </div>
          </div>
        </div>

        <AnimatePresence>
          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
                feedback.tone === 'ok'
                  ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
                  : 'bg-rose-500/12 border-rose-400/30 text-rose-200'
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main 12-Col Responsive Split (never clips right edge) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 min-w-0 items-start">
          {/* Challenge Builder */}
          <SpotlightCard hoverLift={false} className="xl:col-span-8 min-w-0">
            <form onSubmit={handleSendChallenge} className="p-5 sm:p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-sky-400 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25 shrink-0">
                    <Swords className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-extrabold text-base text-white">Create Battle Challenge</h2>
                    <p className="text-xs text-slate-400">
                      Both players answer the exact same questions under synced timers
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {QUICK_PRESETS.map((preset) => {
                    const selected =
                      questionCount === preset.count && timePerQuestionSec === preset.time;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setQuestionCount(preset.count);
                          setTimePerQuestionSec(preset.time);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                          selected
                            ? 'bg-indigo-500/25 border-indigo-400/50 text-indigo-200'
                            : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        {preset.label} · {preset.count}Q
                      </button>
                    );
                  })}
                </div>
              </div>

              {friends.length === 0 ? (
                <div className="p-6 rounded-2xl bg-white/[0.03] border border-dashed border-white/15 text-center space-y-3">
                  <Users className="w-8 h-8 text-indigo-300/70 mx-auto" />
                  <p className="text-sm font-semibold text-white">No opponents added yet</p>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    Connect with at least one friend to invite them into real-time quiz battles.
                  </p>
                  <Link
                    href="/friends"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 text-white text-xs font-bold hover:opacity-95"
                  >
                    Add Friends <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ) : (
                <>
                  {/* Compact Opponent Selector + Pop-Up Modal Trigger */}
                  <div>
                    <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 flex items-center justify-between gap-2 mb-2">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-indigo-300" />
                        Opponent
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 normal-case">
                        {friends.length} friend{friends.length === 1 ? '' : 's'} ({onlineCount} online)
                      </span>
                    </label>
                    <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                      {selectedFriend ? (
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <div
                              className={`w-11 h-11 rounded-full bg-gradient-to-br ${avatarGradient(
                                selectedFriend.displayName,
                              )} flex items-center justify-center font-extrabold text-sm text-white`}
                            >
                              {selectedFriend.displayName.charAt(0).toUpperCase()}
                            </div>
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0b1024] ${
                                selectedFriend.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              {selectedFriend.displayName}
                            </p>
                            <p className="text-xs text-slate-400 truncate">
                              @{selectedFriend.username} ·{' '}
                              <span
                                className={
                                  selectedFriend.isOnline ? 'text-emerald-300' : 'text-slate-400'
                                }
                              >
                                {selectedFriend.isOnline ? 'Online' : 'Offline'}
                              </span>
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">No friend selected yet</p>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setFriendSearch('');
                          setFriendFilter('all');
                          setFriendPickerOpen(true);
                        }}
                        className="px-4 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/40 hover:bg-indigo-500/30 text-xs font-bold text-indigo-200 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        <Users className="w-3.5 h-3.5" />
                        {selectedFriend ? 'Change Friend' : 'Choose Friend'}
                      </button>
                    </div>
                  </div>

                  {/* Direct Game Inputs: Course, Exam, Subject, Topic */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="battle-course"
                        className="text-[11px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5"
                      >
                        <GraduationCap className="w-3.5 h-3.5 text-sky-300" />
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
                        className="w-full h-11 px-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 transition-all"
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
                        className="text-[11px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5"
                      >
                        <Layers className="w-3.5 h-3.5 text-purple-300" />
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
                        className="w-full h-11 px-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 transition-all"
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
                        className="text-[11px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-indigo-300" />
                        Subject
                      </label>
                      <input
                        id="battle-subject"
                        type="text"
                        required
                        list="battle-subject-list"
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                        placeholder="e.g. Indian Polity, DBMS"
                        className="w-full h-11 px-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 transition-all"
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
                        className="text-[11px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5"
                      >
                        <Target className="w-3.5 h-3.5 text-emerald-300" />
                        Topic
                      </label>
                      <input
                        id="battle-topic"
                        type="text"
                        required
                        list="battle-topic-list"
                        value={topicName}
                        onChange={(e) => setTopicName(e.target.value)}
                        placeholder="e.g. SQL Joins, Preamble"
                        className="w-full h-11 px-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 transition-all"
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
                      <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1.5 mb-2">
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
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
                      <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block mb-2">
                        Question Language (Questions Only)
                      </label>
                      <LanguageSelector
                        value={normalizeQuestionLanguage(battleLanguage || globalLanguage)}
                        onChange={(code) => setBattleLanguage(code)}
                        ariaLabel="Battle question language (English or Hindi)"
                      />
                    </div>
                  </div>

                  {/* Question Count, Timer, Negative Marking Pills */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div>
                      <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1.5 mb-2">
                        <Hash className="w-3.5 h-3.5 text-indigo-300" />
                        Questions
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[3, 5, 7, 10, 15].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setQuestionCount(n)}
                            className={`h-9 px-3.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              questionCount === n
                                ? 'bg-indigo-500/25 border-indigo-400/55 text-white'
                                : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.06]'
                            }`}
                          >
                            {n}Q
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1.5 mb-2">
                        <Clock className="w-3.5 h-3.5 text-sky-300" />
                        Time Per Question
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[15, 20, 30, 45, 60].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setTimePerQuestionSec(s)}
                            className={`h-9 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              timePerQuestionSec === s
                                ? 'bg-sky-500/25 border-sky-400/55 text-white'
                                : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white hover:bg-white/[0.06]'
                            }`}
                          >
                            {s}s
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setNegativeMarking((v) => !v)}
                      className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        negativeMarking
                          ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Negative Marking (-25%)
                      <span
                        className={`ml-1 w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                          negativeMarking ? 'bg-rose-500 justify-end' : 'bg-white/15 justify-start'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white shadow" />
                      </span>
                    </button>

                    <motion.button
                      type="submit"
                      whileHover={{ scale: submitting ? 1 : 1.015 }}
                      whileTap={{ scale: submitting ? 1 : 0.985 }}
                      disabled={submitting}
                      className="btn-shimmer px-7 h-11 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-lg shadow-indigo-500/30 disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      {submitting ? 'Sending Invite...' : 'Send Battle Invitation'}
                    </motion.button>
                  </div>
                </>
              )}
            </form>
          </SpotlightCard>

          {/* Invitations Column */}
          <div className="xl:col-span-4 min-w-0 space-y-5">
            <SpotlightCard hoverLift={false} className="p-5 space-y-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm text-white flex items-center gap-2">
                  <Inbox className="w-4 h-4 text-indigo-300" />
                  Incoming Challenges
                </h2>
                {pendingIncomingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500 text-white">
                    {pendingIncomingCount} New
                  </span>
                )}
              </div>

              {incoming.length === 0 ? (
                <div className="p-4 rounded-xl bg-white/[0.025] border border-dashed border-white/10 text-center space-y-1">
                  <p className="text-xs font-semibold text-slate-300">No incoming challenges</p>
                  <p className="text-[11px] text-slate-500">
                    When a friend challenges you, it pops up here live.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {incoming.map((c) => {
                    const senderName = c.sender?.displayName || c.sender?.username || 'Friend';
                    return (
                      <div
                        key={c.id}
                        className={`p-3.5 rounded-2xl border space-y-3 transition-colors min-w-0 ${
                          c.status === 'PENDING'
                            ? 'bg-indigo-500/10 border-indigo-400/35'
                            : 'bg-white/[0.03] border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-full bg-gradient-to-br ${avatarGradient(
                              senderName,
                            )} flex items-center justify-center text-xs font-bold text-white shrink-0`}
                          >
                            {senderName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-white truncate">{senderName}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {c.examName} · {c.subjectName}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold border shrink-0 ${difficultyStyle(
                              c.difficulty,
                            )}`}
                          >
                            {c.difficulty}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-slate-300">
                          <span className="px-2 py-0.5 rounded-lg bg-white/[0.05] border border-white/[0.08]">
                            {c.questionCount}Q
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-white/[0.05] border border-white/[0.08]">
                            {c.timePerQuestionSec}s / Q
                          </span>
                        </div>

                        {c.status === 'PENDING' ? (
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleAccept(c.id)}
                              disabled={acceptingId === c.id}
                              className="flex-1 h-9 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95 disabled:opacity-50 cursor-pointer"
                            >
                              {acceptingId === c.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              {acceptingId === c.id ? 'Starting...' : 'Accept Battle'}
                            </button>
                            <button
                              onClick={() => handleReject(c.id)}
                              disabled={acceptingId === c.id}
                              className="px-3 h-9 rounded-xl bg-white/[0.05] border border-white/10 text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                              aria-label="Decline challenge"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : c.battleId && c.battleStatus === 'COMPLETED' ? (
                          <Link
                            href={`/studymate/battles/${c.battleId}/results`}
                            className="w-full h-8 rounded-xl bg-white/[0.06] border border-emerald-400/30 hover:bg-emerald-500/15 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                          >
                            <Trophy className="w-3.5 h-3.5" />
                            View Results <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        ) : c.battleId && c.battleStatus !== 'CANCELLED' ? (
                          <Link
                            href={`/studymate/battles/${c.battleId}`}
                            className="inline-flex items-center gap-1.5 text-xs text-indigo-300 font-bold hover:text-indigo-200"
                          >
                            Open Battle Room <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        ) : (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusStyle(
                              getDisplayStatus(c).styleKey,
                            )}`}
                          >
                            {getDisplayStatus(c).label}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </SpotlightCard>

            <SpotlightCard hoverLift={false} className="p-5 space-y-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-purple-300" />
                  Sent Invitations
                </h2>
                <span className="text-[11px] font-semibold text-slate-400">{outgoing.length}</span>
              </div>

              {outgoing.length === 0 ? (
                <div className="p-4 rounded-xl bg-white/[0.025] border border-dashed border-white/10 text-center space-y-1">
                  <p className="text-xs font-semibold text-slate-300">No invitations sent yet</p>
                  <p className="text-[11px] text-slate-500">
                    Challenge a friend from the form to start a match.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto scrollbar-thin pr-1">
                  {outgoing.map((c) => {
                    const receiverName =
                      c.receiver?.displayName || c.receiver?.username || 'Friend';
                    const displayStatus = getDisplayStatus(c);
                    const isCompleted = c.battleStatus === 'COMPLETED';
                    const isCancelled = c.battleStatus === 'CANCELLED';
                    return (
                      <div
                        key={c.id}
                        className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:border-white/15 transition-colors space-y-2.5 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-full bg-gradient-to-br ${avatarGradient(
                                receiverName,
                              )} flex items-center justify-center text-xs font-bold text-white shrink-0`}
                            >
                              {receiverName.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">
                                To {receiverName}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {c.examName} · {c.questionCount}Q
                              </p>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold border shrink-0 ${statusStyle(
                              displayStatus.styleKey,
                            )}`}
                          >
                            {displayStatus.label}
                          </span>
                        </div>

                        {c.battleId && isCompleted ? (
                          <Link
                            href={`/studymate/battles/${c.battleId}/results`}
                            className="w-full h-8 rounded-xl bg-white/[0.06] border border-emerald-400/30 hover:bg-emerald-500/15 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                          >
                            <Trophy className="w-3.5 h-3.5" />
                            View Results <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        ) : c.battleId && !isCancelled ? (
                          <Link
                            href={`/studymate/battles/${c.battleId}`}
                            className="w-full h-8 rounded-xl bg-gradient-to-r from-indigo-500/85 to-purple-500/85 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                          >
                            Join Arena <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </SpotlightCard>
          </div>
        </div>
      </div>
      {/* Searchable Friend Picker Pop-Up Modal */}
      <AnimatePresence>
        {friendPickerOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/75"
              onClick={() => setFriendPickerOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-full max-w-md rounded-3xl border border-white/15 bg-[#080d1e] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-white">Choose an Opponent</h3>
                  <p className="text-xs text-slate-400">
                    {friends.length} friend{friends.length === 1 ? '' : 's'} · {onlineCount} online
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFriendPickerOpen(false)}
                  className="p-1.5 rounded-xl bg-white/[0.05] text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close friend selector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 border-b border-white/[0.06] space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={friendSearch}
                    onChange={(e) => setFriendSearch(e.target.value)}
                    placeholder="Search by name or @username..."
                    className="w-full h-10 pl-10 pr-4 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div className="flex gap-2">
                  {(['all', 'online'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFriendFilter(tab)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        friendFilter === tab
                          ? 'bg-indigo-500/25 border-indigo-400/45 text-indigo-200'
                          : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab === 'all' ? `All (${friends.length})` : `Online (${onlineCount})`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 overflow-y-auto scrollbar-thin space-y-1.5 flex-1">
                {filteredFriends.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No matching friends found.
                  </p>
                ) : (
                  filteredFriends.map((f) => {
                    const selected = f.userId === friendUserId;
                    return (
                      <button
                        key={f.userId}
                        type="button"
                        onClick={() => {
                          setFriendUserId(f.userId);
                          setFriendPickerOpen(false);
                        }}
                        className={`w-full p-3 rounded-2xl border flex items-center gap-3 text-left transition-all cursor-pointer ${
                          selected
                            ? 'bg-indigo-500/20 border-indigo-400/50'
                            : 'bg-white/[0.025] border-white/[0.06] hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <div
                            className={`w-10 h-10 rounded-full bg-gradient-to-br ${avatarGradient(
                              f.displayName,
                            )} flex items-center justify-center font-bold text-sm text-white`}
                          >
                            {f.displayName.charAt(0).toUpperCase()}
                          </div>
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#080d1e] ${
                              f.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                            }`}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-white truncate">{f.displayName}</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            @{f.username} · {f.isOnline ? 'Online' : 'Offline'}
                          </p>
                        </div>
                        {selected && (
                          <span className="w-6 h-6 rounded-full bg-indigo-500 flex items-center justify-center text-white shrink-0">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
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
