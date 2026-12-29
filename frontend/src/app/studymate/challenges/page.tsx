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
import { AnimatedCounter, MA_EASE } from '@/components/ui/MotionPrimitives';
import {
  OptionPillGroup,
  QUESTION_COUNT_OPTIONS,
  TIME_PER_QUESTION_OPTIONS,
  UserAvatar,
  formatDisplayName,
} from '@/components/ui/UiKit';

interface FriendOption {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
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
  sender?: { displayName?: string; username?: string; avatarUrl?: string | null } | null;
  receiver?: { displayName?: string; username?: string; avatarUrl?: string | null } | null;
}

const COURSE_SUGGESTIONS = [
  'B.Tech CSE',
  'BCA / MCA',
  'B.Sc / M.Sc',
  'UPSC Civil Services',
  'SSC / Banking',
  'Class 12 Science (PCM/PCB)',
];

function statusStyle(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-[#6EE7B7]/12 border-[#6EE7B7]/30 text-[#6EE7B7]';
    case 'ACCEPTED':
      return 'bg-[#7C9BFF]/14 border-[#7C9BFF]/30 text-[#7C9BFF]';
    case 'PENDING':
      return 'bg-[#F6C87E]/12 border-[#F6C87E]/30 text-[#F6C87E]';
    case 'EXPIRED':
      return 'bg-white/[0.05] border-white/[0.10] text-[#94A3B8]';
    case 'REJECTED':
    case 'CANCELLED':
      return 'bg-[#F29B9B]/12 border-[#F29B9B]/30 text-[#F29B9B]';
    default:
      return 'bg-white/[0.05] border-white/[0.10] text-[#94A3B8]';
  }
}

function difficultyBadge(level: string): string {
  switch (level) {
    case 'EASY':
      return 'text-[#6EE7B7] bg-[#6EE7B7]/10 border-[#6EE7B7]/25';
    case 'HARD':
      return 'text-[#F29B9B] bg-[#F29B9B]/10 border-[#F29B9B]/25';
    default:
      return 'text-[#F6C87E] bg-[#F6C87E]/10 border-[#F6C87E]/25';
  }
}

function difficultyPillTone(level: 'EASY' | 'MEDIUM' | 'HARD', active: boolean): string {
  if (!active) return 'text-[#94A3B8] hover:text-[#E2E8F0] border-transparent bg-transparent';
  if (level === 'EASY') return 'bg-[#6EE7B7]/18 border-[#6EE7B7]/40 text-[#6EE7B7]';
  if (level === 'HARD') return 'bg-[#F29B9B]/18 border-[#F29B9B]/40 text-[#F29B9B]';
  return 'bg-[#7C9BFF]/20 border-[#7C9BFF]/45 text-[#E2E8F0]';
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
  const [inviteTab, setInviteTab] = useState<'incoming' | 'sent'>('incoming');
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

      const incList = Array.isArray(chRes.data?.incoming) ? (chRes.data.incoming as ChallengeRow[]) : [];
      const outList = Array.isArray(chRes.data?.outgoing) ? (chRes.data.outgoing as ChallengeRow[]) : [];
      setIncoming(incList);
      setOutgoing(outList);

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

        const incList = Array.isArray(chRes.data?.incoming) ? (chRes.data.incoming as ChallengeRow[]) : [];
        const outList = Array.isArray(chRes.data?.outgoing) ? (chRes.data.outgoing as ChallengeRow[]) : [];
        setIncoming(incList);
        setOutgoing(outList);
        if (incList.length === 0 && outList.length > 0) {
          setInviteTab('sent');
        }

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
      setInviteTab('sent');
      setFeedback({
        text: 'Challenge sent! Your friend will receive a live pop-up notification.',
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
    if (c.battleStatus === 'CANCELLED') return { label: 'CANCELLED', styleKey: 'CANCELLED' };
    if (c.battleStatus === 'IN_PROGRESS') return { label: 'LIVE', styleKey: 'ACCEPTED' };
    if (c.battleStatus === 'WAITING') return { label: 'ACCEPTED', styleKey: 'ACCEPTED' };
    return { label: c.status, styleKey: c.status };
  };

  const stepLabelCls =
    'text-[10px] font-display font-bold uppercase tracking-[0.16em] text-[#7C9BFF] mb-2 flex items-center gap-1.5';

  return (
    <StudyMateShell
      title="1v1 Quiz Battle Arena"
      subtitle="Pick an opponent, configure your round, and compete live"
    >
      <div className="space-y-6 min-w-0">
        {/* Compact Top Stats Strip */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#171E2E] px-4 py-3.5 flex items-center gap-3 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#7C9BFF]/30">
            <div className="w-9 h-9 rounded-xl bg-[#6EE7B7]/12 border border-[#6EE7B7]/25 flex items-center justify-center text-[#6EE7B7] shrink-0 hidden sm:flex">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] truncate">
                Online Friends
              </p>
              <p className="font-display text-lg sm:text-xl font-bold text-[#E2E8F0] leading-tight tabular-nums">
                <AnimatedCounter value={onlineCount} />
                <span className="text-xs font-medium text-[#718096] ml-1">/ {friends.length}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setInviteTab('incoming')}
            className={`text-left rounded-2xl border px-4 py-3.5 flex items-center gap-3 transition-all duration-300 hover:-translate-y-0.5 cursor-pointer ${
              inviteTab === 'incoming'
                ? 'bg-[#202A3D] border-[#7C9BFF]/35'
                : 'bg-[#171E2E] border-white/[0.08] hover:border-[#7C9BFF]/30'
            }`}
          >
            <div className="w-9 h-9 rounded-xl bg-[#7C9BFF]/14 border border-[#7C9BFF]/25 flex items-center justify-center text-[#7C9BFF] shrink-0 hidden sm:flex">
              <Inbox className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] truncate">
                Incoming Invites
              </p>
              <p className="font-display text-lg sm:text-xl font-bold text-[#E2E8F0] leading-tight tabular-nums flex items-center gap-2">
                <AnimatedCounter value={pendingIncomingCount} />
                {pendingIncomingCount > 0 && (
                  <span className="w-2 h-2 rounded-full bg-[#F6C87E] shrink-0" />
                )}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setInviteTab('sent')}
            className={`text-left rounded-2xl border px-4 py-3.5 flex items-center gap-3 transition-all duration-300 hover:-translate-y-0.5 cursor-pointer ${
              inviteTab === 'sent'
                ? 'bg-[#202A3D] border-[#7C9BFF]/35'
                : 'bg-[#171E2E] border-white/[0.08] hover:border-[#7C9BFF]/30'
            }`}
          >
            <div className="w-9 h-9 rounded-xl bg-[#A78BFA]/12 border border-[#A78BFA]/25 flex items-center justify-center text-[#A78BFA] shrink-0 hidden sm:flex">
              <Swords className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase font-display font-semibold tracking-wider text-[#94A3B8] truncate">
                Sent Challenges
              </p>
              <p className="font-display text-lg sm:text-xl font-bold text-[#E2E8F0] leading-tight tabular-nums">
                <AnimatedCounter value={outgoing.length} />
              </p>
            </div>
          </button>
        </div>

        <AnimatePresence>
          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
                feedback.tone === 'ok'
                  ? 'bg-[#6EE7B7]/12 border-[#6EE7B7]/30 text-[#6EE7B7]'
                  : 'bg-[#F29B9B]/12 border-[#F29B9B]/30 text-[#F29B9B]'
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

        {/* Balanced Two-Column Layout */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 min-w-0 items-start">
          {/* LEFT: Step-by-step Battle Configuration */}
          <form
            onSubmit={handleSendChallenge}
            className="xl:col-span-7 min-w-0 rounded-2xl border border-white/[0.08] bg-[#171E2E] p-5 sm:p-6 shadow-[0_14px_36px_rgba(4,8,16,0.36)] space-y-6"
          >
            <div className="pb-4 border-b border-white/[0.08] flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#7C9BFF]/14 border border-[#7C9BFF]/30 flex items-center justify-center text-[#7C9BFF] shrink-0">
                <Swords className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-heading text-base font-bold text-[#E2E8F0]">
                  Create Battle Challenge
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Same AI-generated questions, synchronized timer, fair scoring
                </p>
              </div>
            </div>

            {friends.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#0F141E] border border-dashed border-white/[0.12] text-center space-y-3">
                <Users className="w-8 h-8 text-[#7C9BFF]/70 mx-auto" />
                <p className="text-sm font-semibold text-[#E2E8F0]">No opponents added yet</p>
                <p className="text-xs text-[#94A3B8] max-w-sm mx-auto">
                  Connect with at least one friend to invite them into real-time quiz battles.
                </p>
                <Link
                  href="/friends"
                  className="inline-flex items-center gap-1.5 px-5 h-10 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold transition-all active:scale-95"
                >
                  Add Friends <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <>
                {/* STEP 1 — Opponent */}
                <div>
                  <p className={stepLabelCls}>
                    <span className="w-4 h-4 rounded-md bg-[#7C9BFF]/15 text-[#7C9BFF] flex items-center justify-center text-[9px]">
                      1
                    </span>
                    Step 1 — Opponent
                  </p>
                  <div className="p-3.5 rounded-xl bg-[#0F141E] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                    {selectedFriend ? (
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          name={selectedFriend.displayName}
                          src={selectedFriend.avatarUrl}
                          size="lg"
                          isOnline={selectedFriend.isOnline}
                          borderTone="border-[#0F141E]"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#E2E8F0] truncate">
                            {formatDisplayName(selectedFriend.displayName)}
                          </p>
                          <p className="text-xs text-[#94A3B8] truncate">
                            @{selectedFriend.username} ·{' '}
                            <span
                              className={
                                selectedFriend.isOnline ? 'text-[#6EE7B7]' : 'text-[#718096]'
                              }
                            >
                              {selectedFriend.isOnline ? 'Online' : 'Offline'}
                            </span>
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#94A3B8]">No friend selected</p>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setFriendSearch('');
                        setFriendFilter('all');
                        setFriendPickerOpen(true);
                      }}
                      className="px-4 h-9 rounded-xl bg-[#202A3D] border border-white/[0.10] hover:border-[#7C9BFF]/35 text-xs font-semibold text-[#E2E8F0] flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0"
                    >
                      <Users className="w-3.5 h-3.5 text-[#7C9BFF]" />
                      {selectedFriend ? 'Change Friend' : 'Choose Friend'}
                    </button>
                  </div>
                </div>

                {/* STEP 2 — Exam Configuration */}
                <div>
                  <p className={stepLabelCls}>
                    <span className="w-4 h-4 rounded-md bg-[#7C9BFF]/15 text-[#7C9BFF] flex items-center justify-center text-[9px]">
                      2
                    </span>
                    Step 2 — Exam Configuration
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="battle-course"
                        className="text-[11px] font-medium text-[#94A3B8] flex items-center gap-1.5 mb-1.5"
                      >
                        <GraduationCap className="w-3.5 h-3.5 text-[#718096]" />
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
                        className="w-full h-10 px-3.5 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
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
                        className="text-[11px] font-medium text-[#94A3B8] flex items-center gap-1.5 mb-1.5"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#718096]" />
                        Examination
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
                        className="w-full h-10 px-3.5 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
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
                        className="text-[11px] font-medium text-[#94A3B8] flex items-center gap-1.5 mb-1.5"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-[#718096]" />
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
                        className="w-full h-10 px-3.5 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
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
                        className="text-[11px] font-medium text-[#94A3B8] flex items-center gap-1.5 mb-1.5"
                      >
                        <Target className="w-3.5 h-3.5 text-[#718096]" />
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
                        className="w-full h-10 px-3.5 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
                      />
                      <datalist id="battle-topic-list">
                        {topicSuggestions.map((t) => (
                          <option key={t.id} value={t.name} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>

                {/* STEP 3 — Difficulty */}
                <div>
                  <p className={stepLabelCls}>
                    <span className="w-4 h-4 rounded-md bg-[#7C9BFF]/15 text-[#7C9BFF] flex items-center justify-center text-[9px]">
                      3
                    </span>
                    <Sparkles className="w-3 h-3" />
                    Step 3 — Difficulty
                  </p>
                  <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[#0F141E] border border-white/[0.08]">
                    {(['EASY', 'MEDIUM', 'HARD'] as const).map((lvl) => {
                      const active = difficulty === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setDifficulty(lvl)}
                          className={`h-9 rounded-lg border text-xs font-semibold transition-all active:scale-95 cursor-pointer ${difficultyPillTone(
                            lvl,
                            active,
                          )}`}
                        >
                          {lvl.charAt(0) + lvl.slice(1).toLowerCase()}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* STEP 4 & STEP 5 — Shared Uniform Pills */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <p className={stepLabelCls}>
                      <span className="w-4 h-4 rounded-md bg-[#7C9BFF]/15 text-[#7C9BFF] flex items-center justify-center text-[9px]">
                        4
                      </span>
                      <Hash className="w-3 h-3" />
                      Step 4 — Questions
                    </p>
                    <OptionPillGroup
                      options={QUESTION_COUNT_OPTIONS}
                      value={questionCount}
                      onChange={setQuestionCount}
                      ariaLabel="Select number of battle questions"
                    />
                  </div>

                  <div>
                    <p className={stepLabelCls}>
                      <span className="w-4 h-4 rounded-md bg-[#7C9BFF]/15 text-[#7C9BFF] flex items-center justify-center text-[9px]">
                        5
                      </span>
                      <Clock className="w-3 h-3" />
                      Step 5 — Time Per Question
                    </p>
                    <OptionPillGroup
                      options={TIME_PER_QUESTION_OPTIONS}
                      value={timePerQuestionSec}
                      onChange={setTimePerQuestionSec}
                      ariaLabel="Select time per battle question"
                    />
                  </div>
                </div>

                {/* STEP 6 — Language & Mode */}
                <div className="space-y-2.5">
                  <p className={stepLabelCls}>
                    <span className="w-4 h-4 rounded-md bg-[#7C9BFF]/15 text-[#7C9BFF] flex items-center justify-center text-[9px]">
                      6
                    </span>
                    Step 6 — Language &amp; Mode
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <LanguageSelector
                      value={normalizeQuestionLanguage(battleLanguage || globalLanguage)}
                      onChange={(code) => setBattleLanguage(code)}
                      ariaLabel="Battle question language (English or Hindi)"
                    />

                    <button
                      type="button"
                      onClick={() => setNegativeMarking((v) => !v)}
                      className={`inline-flex items-center gap-2.5 px-3.5 h-10 rounded-xl border text-xs font-medium transition-all active:scale-95 cursor-pointer ${
                        negativeMarking
                          ? 'bg-[#F29B9B]/12 border-[#F29B9B]/35 text-[#F29B9B]'
                          : 'bg-[#0F141E] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:border-[#7C9BFF]/30'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Negative Marking (-25%)
                      <span
                        className={`ml-0.5 w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                          negativeMarking
                            ? 'bg-[#F29B9B] justify-end'
                            : 'bg-white/[0.14] justify-start'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-[#0F141E]" />
                      </span>
                    </button>
                  </div>
                </div>

                {/* Bottom CTA */}
                <div className="pt-4 border-t border-white/[0.08]">
                  <motion.button
                    type="submit"
                    whileHover={{ y: submitting ? 0 : -1 }}
                    whileTap={{ scale: submitting ? 1 : 0.98 }}
                    disabled={submitting}
                    className="btn-shimmer w-full h-12 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-sm font-extrabold tracking-[0.08em] uppercase flex items-center justify-center gap-2 disabled:opacity-55 cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Sending Challenge...
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        Challenge Friend
                      </>
                    )}
                  </motion.button>
                </div>
              </>
            )}
          </form>

          {/* RIGHT: Tabbed Invitations Panel (Incoming | Sent — ONLY active tab shown) */}
          <aside className="xl:col-span-5 min-w-0 rounded-2xl border border-white/[0.08] bg-[#171E2E] p-5 shadow-[0_14px_36px_rgba(4,8,16,0.36)] space-y-4">
            <div className="relative grid grid-cols-2 border-b border-white/[0.08]">
              {(
                [
                  { id: 'incoming', label: 'Incoming', count: incoming.length },
                  { id: 'sent', label: 'Sent', count: outgoing.length },
                ] as const
              ).map((tab) => {
                const active = inviteTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInviteTab(tab.id)}
                    className={`relative pb-3 text-xs font-display font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      active ? 'text-[#E2E8F0]' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                        active
                          ? 'bg-[#7C9BFF]/18 text-[#7C9BFF]'
                          : 'bg-white/[0.05] text-[#718096]'
                      }`}
                    >
                      {tab.count}
                    </span>
                    {active && (
                      <motion.span
                        layoutId="battle-invite-tab-bar"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-x-0 -bottom-px h-[2px] bg-[#7C9BFF]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="min-h-[260px] max-h-[600px] overflow-y-auto scrollbar-thin pr-0.5">
              <AnimatePresence mode="wait">
                {inviteTab === 'incoming' ? (
                  <motion.div
                    key="tab-incoming"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.2, ease: MA_EASE }}
                    className="space-y-3"
                  >
                    {incoming.length === 0 ? (
                      <div className="py-14 px-4 rounded-xl bg-[#0F141E]/65 border border-dashed border-white/[0.10] text-center space-y-2">
                        <Inbox className="w-7 h-7 text-[#718096] mx-auto" />
                        <p className="text-sm font-semibold text-[#E2E8F0]">No incoming challenges</p>
                        <p className="text-xs text-[#94A3B8]">
                          When a friend invites you to a battle, it appears right here.
                        </p>
                      </div>
                    ) : (
                      incoming.map((c) => {
                        const senderName = formatDisplayName(
                          c.sender?.displayName || c.sender?.username || 'Friend',
                        );
                        const disp = getDisplayStatus(c);
                        return (
                          <div
                            key={c.id}
                            className={`p-3.5 rounded-xl border space-y-3 transition-all duration-200 ${
                              c.status === 'PENDING'
                                ? 'bg-[#202A3D]/80 border-[#7C9BFF]/35'
                                : 'bg-[#131A27] border-white/[0.08] hover:border-white/[0.14]'
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <UserAvatar
                                name={senderName}
                                src={c.sender?.avatarUrl}
                                size="md"
                                borderTone="border-[#171E2E]"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-[#E2E8F0] truncate">
                                  {senderName}
                                </p>
                                <p className="text-xs text-[#94A3B8] truncate">
                                  {c.examName} · {c.subjectName}
                                </p>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${difficultyBadge(
                                  c.difficulty,
                                )}`}
                              >
                                {c.difficulty}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                              <div className="flex items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded-lg bg-[#0F141E] border border-white/[0.08]">
                                  {c.questionCount}Q
                                </span>
                                <span className="px-2 py-0.5 rounded-lg bg-[#0F141E] border border-white/[0.08]">
                                  {c.timePerQuestionSec}s / Q
                                </span>
                              </div>
                              {c.status !== 'PENDING' && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusStyle(
                                    disp.styleKey,
                                  )}`}
                                >
                                  {disp.label}
                                </span>
                              )}
                            </div>

                            {c.status === 'PENDING' ? (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleAccept(c.id)}
                                  disabled={acceptingId === c.id}
                                  className="flex-1 h-9 rounded-xl bg-[#6EE7B7] hover:bg-[#82ecc3] text-[#0F141E] text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                                >
                                  {acceptingId === c.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}
                                  {acceptingId === c.id ? 'Starting...' : 'Accept'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReject(c.id)}
                                  disabled={acceptingId === c.id}
                                  className="px-4 h-9 rounded-xl bg-[#0F141E] border border-white/[0.10] text-xs font-semibold text-[#F29B9B] hover:bg-[#F29B9B]/12 transition-all active:scale-95 cursor-pointer"
                                >
                                  Decline
                                </button>
                              </div>
                            ) : c.battleId && c.battleStatus === 'COMPLETED' ? (
                              <Link
                                href={`/studymate/battles/${c.battleId}/results`}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6EE7B7] hover:text-[#8df0c9] transition-colors"
                              >
                                <Trophy className="w-3.5 h-3.5" />
                                View Results →
                              </Link>
                            ) : c.battleId && c.battleStatus !== 'CANCELLED' ? (
                              <Link
                                href={`/studymate/battles/${c.battleId}`}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C9BFF] hover:text-[#93AEFF] transition-colors"
                              >
                                Join Battle Room →
                              </Link>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="tab-sent"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2, ease: MA_EASE }}
                    className="space-y-3"
                  >
                    {outgoing.length === 0 ? (
                      <div className="py-14 px-4 rounded-xl bg-[#0F141E]/65 border border-dashed border-white/[0.10] text-center space-y-2">
                        <Send className="w-7 h-7 text-[#718096] mx-auto" />
                        <p className="text-sm font-semibold text-[#E2E8F0]">No sent challenges yet</p>
                        <p className="text-xs text-[#94A3B8]">
                          Use the builder on the left to challenge a friend.
                        </p>
                      </div>
                    ) : (
                      outgoing.map((c) => {
                        const receiverName = formatDisplayName(
                          c.receiver?.displayName || c.receiver?.username || 'Friend',
                        );
                        const disp = getDisplayStatus(c);
                        const isCompleted = c.battleStatus === 'COMPLETED';
                        const isCancelled = c.battleStatus === 'CANCELLED';
                        return (
                          <div
                            key={c.id}
                            className="p-3.5 rounded-xl bg-[#131A27] border border-white/[0.08] hover:border-[#7C9BFF]/25 transition-all space-y-2.5 min-w-0"
                          >
                            <div className="flex items-start justify-between gap-2.5 min-w-0">
                              <div className="flex items-center gap-3 min-w-0">
                                <UserAvatar
                                  name={receiverName}
                                  src={c.receiver?.avatarUrl}
                                  size="md"
                                  borderTone="border-[#131A27]"
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[#E2E8F0] truncate">
                                    {receiverName}
                                  </p>
                                  <p className="text-xs text-[#94A3B8] truncate">
                                    {c.examName} · {c.questionCount}Q · {c.timePerQuestionSec}s
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${statusStyle(
                                  disp.styleKey,
                                )}`}
                              >
                                {disp.label}
                              </span>
                            </div>

                            {c.battleId && isCompleted ? (
                              <Link
                                href={`/studymate/battles/${c.battleId}/results`}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6EE7B7] hover:text-[#8df0c9] transition-colors"
                              >
                                <Trophy className="w-3.5 h-3.5" />
                                View Results →
                              </Link>
                            ) : c.battleId && !isCancelled ? (
                              <Link
                                href={`/studymate/battles/${c.battleId}`}
                                className="w-full h-9 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95"
                              >
                                Join Arena →
                              </Link>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </aside>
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
              transition={{ duration: 0.2, ease: MA_EASE }}
              className="relative z-10 w-full max-w-md rounded-2xl border border-white/[0.12] bg-[#171E2E] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-[#E2E8F0]">Choose an Opponent</h3>
                  <p className="text-xs text-[#94A3B8]">
                    {friends.length} friend{friends.length === 1 ? '' : 's'} · {onlineCount} online
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFriendPickerOpen(false)}
                  className="p-1.5 rounded-xl bg-[#202A3D] text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                  aria-label="Close friend selector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 border-b border-white/[0.06] space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#718096] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={friendSearch}
                    onChange={(e) => setFriendSearch(e.target.value)}
                    placeholder="Search by name or @username..."
                    className="w-full h-10 pl-10 pr-4 rounded-xl glass-input text-xs text-[#E2E8F0] placeholder-[#718096]"
                  />
                </div>
                <div className="flex gap-2">
                  {(['all', 'online'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFriendFilter(tab)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        friendFilter === tab
                          ? 'bg-[#7C9BFF]/18 border-[#7C9BFF]/40 text-[#7C9BFF]'
                          : 'bg-[#0F141E] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0]'
                      }`}
                    >
                      {tab === 'all' ? `All (${friends.length})` : `Online (${onlineCount})`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 overflow-y-auto scrollbar-thin space-y-1.5 flex-1">
                {filteredFriends.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#94A3B8]">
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
                        className={`w-full p-3 rounded-xl border flex items-center gap-3 text-left transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#7C9BFF]/14 border-[#7C9BFF]/40'
                            : 'bg-[#131A27] border-white/[0.06] hover:bg-[#202A3D]'
                        }`}
                      >
                        <UserAvatar
                          name={f.displayName}
                          src={f.avatarUrl}
                          size="md"
                          isOnline={f.isOnline}
                          borderTone="border-[#171E2E]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#E2E8F0] truncate">
                            {formatDisplayName(f.displayName)}
                          </p>
                          <p className="text-[11px] text-[#94A3B8] truncate">
                            @{f.username} · {f.isOnline ? 'Online' : 'Offline'}
                          </p>
                        </div>
                        {selected && (
                          <span className="w-6 h-6 rounded-full bg-[#7C9BFF] flex items-center justify-center text-[#0F141E] shrink-0">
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
        <div className="min-h-screen flex items-center justify-center bg-[#0F141E]">
          <Loader2 className="w-6 h-6 animate-spin text-[#7C9BFF]" />
        </div>
      }
    >
      <ChallengesPageContent />
    </Suspense>
  );
}
