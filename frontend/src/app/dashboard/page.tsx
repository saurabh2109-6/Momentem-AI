'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import {
  Calendar as CalendarIcon,
  MessageSquare,
  TrendingUp,
  Sparkles,
  Users,
  LogOut,
  Flame,
  CheckCircle2,
  Plus,
  Brain,
  Search,
  UserCheck,
  Send,
  Key,
  Lock,
  Phone,
  ShieldCheck,
  Video,
  Edit2,
  Trash2,
  UserPlus,
  Check,
  X,
  Copy,
  RefreshCw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  History,
  Archive,
  GraduationCap,
  Menu,
  Swords,
  Trophy,
} from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';
import { encryptRoomText, decryptRoomText } from '@/utils/chatCrypto';
import { UnifiedSidebar, type DashboardViewId } from '@/components/UnifiedSidebar';
import { AuroraBackground, AnimatedCounter, AnimatedProgressBar } from '@/components/ui/MotionPrimitives';
import { StatCard } from '@/components/ui/UiKit';

function isSilentFetchError(err: unknown): boolean {
  if (
    typeof window !== 'undefined' &&
    !localStorage.getItem('momentum_token') &&
    !localStorage.getItem('momentum_refresh_token')
  ) {
    return true;
  }
  const e = err as { response?: { status?: number }; code?: string; name?: string } | null;
  return (
    e?.response?.status === 401 ||
    e?.code === 'ERR_CANCELED' ||
    e?.name === 'CanceledError'
  );
}

interface Goal {
  id: string;
  title: string;
  description: string | null;
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'MISSED' | 'ARCHIVED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  category: string;
  startAt: string;
  endAt: string;
  estimatedTime?: number;
}

interface Habit {
  id: string;
  name: string;
  description?: string | null;
  frequency?: string;
  logs?: Record<string, boolean>;
  currentStreak: number;
  longestStreak: number;
  completedToday: boolean;
}

interface Friend {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  statusText?: string | null;
  bio?: string | null;
  friendCode?: string;
  isOnline?: boolean;
  lastSeenAt?: string | null;
}

interface FriendRequest {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  code: string;
  statusText?: string;
}

interface Activity {
  id: string;
  userId?: string;
  displayName: string;
  type: 'GOAL_COMPLETED' | 'HABIT_STREAK';
  content: string;
  createdAt: string;
  comments: Array<{ id: string; user: string; text: string }>;
  reactions: string[];
}

interface AnalyticsData {
  productivityScore: number;
  goalStats: {
    total: number;
    completed: number;
    missed: number;
    todo: number;
    successRate: number;
    missRate: number;
  };
  habitStats: {
    currentStreak?: number;
    longestStreak: number;
    consistency: number;
  };
  heatmap: Record<string, number>;
  burnoutRisk: 'Low' | 'Medium' | 'High';
  prediction: {
    score: number;
    message: string;
  };
}

interface ChatRoom {
  id: string;
  isGroup: boolean;
  name: string | null;
  participants: string[];
  recipients?: Array<{
    userId: string;
    username?: string;
    displayName?: string;
    avatarUrl?: string | null;
    friendCode?: string;
  }>;
  lastMessage?: { text: string; senderId: string; sentAt: string } | null;
}

interface DecryptedMessage {
  id: string;
  senderId: string;
  text: string;
  encrypted: boolean;
  sentAt: string;
}

function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatRelativeTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return isoDate;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function extractError(err: any, fallback: string): string {
  const msg = err?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(' • ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

async function resizeAvatarImage(file: File, maxDim = 256): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function DashboardPage() {
  const [activeView, setActiveView] = useState<DashboardViewId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view');
    const friendParam = params.get('friend');
    const allowed: DashboardViewId[] = ['overview', 'calendar', 'chat', 'friends', 'analytics', 'ai'];
    if (v && allowed.includes(v as DashboardViewId)) {
      const id = setTimeout(() => {
        setActiveView(v as DashboardViewId);
        if (v === 'chat' && friendParam) {
          setActiveFriendId(friendParam);
        }
      }, 0);
      return () => clearTimeout(id);
    }
  }, []);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastMsgSentAtRef = useRef<string | null>(null);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
  const [chatSearch, setChatSearch] = useState('');

  const handleSelectDashboardView = useCallback((view: DashboardViewId) => {
    setActiveView(view);
    const url = view === 'overview' ? '/dashboard' : `/dashboard?view=${view}`;
    window.history.replaceState(null, '', url);
  }, []);
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateKey());
  const [stripStartDate, setStripStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toLocalDateKey(d);
  });
  const [calendarScope, setCalendarScope] = useState<'day' | 'week' | 'month' | 'past' | 'archived'>('day');
  const [isMounted, setIsMounted] = useState(false);

  // User identity
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [profileName, setProfileName] = useState('');
  const [profileDisplayName, setProfileDisplayName] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profilePic, setProfilePic] = useState<string | null>(null);
  const [friendCode, setFriendCode] = useState('');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  // Goals state
  const [goals, setGoals] = useState<Goal[]>([]);
  const [newGoalDate, setNewGoalDate] = useState<string>(() => toLocalDateKey());
  const [pastFilter, setPastFilter] = useState<'all' | 'completed' | 'incomplete'>('all');
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalDescription, setNewGoalDescription] = useState('');
  const [newGoalPriority, setNewGoalPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [newGoalCategory, setNewGoalCategory] = useState('Work');
  const [newGoalEstimated, setNewGoalEstimated] = useState(30);
  const [newGoalTime, setNewGoalTime] = useState('09:00');
  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);

  // Habits state
  const [habits, setHabits] = useState<Habit[]>([]);
  const [isAddingHabit, setIsAddingHabit] = useState(false);
  const [newHabitName, setNewHabitName] = useState('');
  const [isSavingHabit, setIsSavingHabit] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);

  // Profile & Security modal state
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [activeProfileTab, setActiveProfileTab] = useState<'details' | 'security'>('details');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Friends & Social Feed state
  const [searchCode, setSearchCode] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Friend[]>([]);
  const [friendsList, setFriendsList] = useState<Friend[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [friendRequestSuccess, setFriendRequestSuccess] = useState<string | null>(null);
  const [friendError, setFriendError] = useState<string | null>(null);
  const [isFriendLoading, setIsFriendLoading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});

  // Analytics state
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [momentumSummary, setMomentumSummary] = useState<{
    totalQuestionsSolved: number;
    totalWins: number;
    averageAccuracy: number;
    currentStreak: number;
    recentBattles: Array<{
      id: string;
      examName?: string;
      subjectName?: string;
      status?: string;
      isWinner?: boolean;
      opponentName?: string;
      title?: string;
    }>;
    recommendedTopics: Array<string | { topicName?: string; accuracy?: number }>;
  } | null>(null);

  // Chat state
  const [activeFriendId, setActiveFriendId] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null);
  const [roomMessages, setRoomMessages] = useState<DecryptedMessage[]>([]);
  const [messageText, setMessageText] = useState('');
  const [isE2EESecured, setIsE2EESecured] = useState(false);
  const [isGeneratingKeys, setIsGeneratingKeys] = useState(false);
  const [isSendingChat, setIsSendingChat] = useState(false);

  // AI Assistant state
  const [aiChatText, setAiChatText] = useState('');
  const [aiMessages, setAiMessages] = useState<Array<{ sender: 'user' | 'ai'; text: string }>>([
    {
      sender: 'ai',
      text: 'Hello! I am Momentum AI. Ask me about your tasks, habit streaks, burnout risk, or click "Optimize My Schedule" to organize your goals.',
    },
  ]);
  const [isSendingAi, setIsSendingAi] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);

  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey());

  const fetchAnalytics = useCallback(async () => {
    try {
      const res = await api.get('/analytics');
      setAnalytics(res.data);
    } catch (err) {
      if (!isSilentFetchError(err)) {
        console.warn('Failed to load analytics:', extractError(err, 'Unknown error'));
      }
    }
  }, []);

  const fetchSocialFeed = useCallback(async () => {
    try {
      const res = await api.get('/goals/social/feed');
      const mapped: Activity[] = (res.data || []).map((item: any) => {
        let title = 'a goal';
        try {
          const parsed = JSON.parse(item.content);
          if (parsed?.title) title = parsed.title;
        } catch {
          if (typeof item.content === 'string') title = item.content;
        }
        return {
          id: item.id,
          userId: item.userId,
          displayName: item.displayName || 'Friend',
          type: item.type || 'GOAL_COMPLETED',
          content: `completed "${title}"`,
          createdAt: formatRelativeTime(item.createdAt),
          comments: Array.isArray(item.comments) ? item.comments : [],
          reactions: Array.isArray(item.reactions) ? item.reactions : [],
        };
      });
      setActivities(mapped);
    } catch (err) {
      if (!isSilentFetchError(err)) {
        console.warn('Failed to fetch social feed:', extractError(err, 'Unknown error'));
      }
    }
  }, []);

  const fetchGoals = useCallback(async () => {
    const res = await api.get('/goals');
    setGoals(Array.isArray(res.data) ? res.data : []);
  }, []);

  const fetchHabits = useCallback(async () => {
    const res = await api.get('/habits');
    const currentTodayKey = toLocalDateKey();
    const mapped: Habit[] = (res.data || []).map((h: any) => ({
      ...h,
      completedToday: Boolean(h.logs?.[currentTodayKey]),
    }));
    setHabits(mapped);
  }, []);

  const fetchFriendsData = useCallback(async () => {
    const [friendsRes, pendingRes] = await Promise.all([
      api.get('/friends'),
      api.get('/friends/pending'),
    ]);
    const list: Friend[] = Array.isArray(friendsRes.data) ? friendsRes.data : [];
    setFriendsList(list);

    const mappedRequests: FriendRequest[] = (pendingRes.data || []).map((req: any) => ({
      id: `req_${req.userId}`,
      userId: req.userId,
      displayName: req.displayName || req.userId,
      avatarUrl: req.avatarUrl || null,
      code: req.friendCode || '',
      statusText: 'Sent you a friend request',
    }));
    setIncomingRequests(mappedRequests);
    return list;
  }, []);

  const fetchChatRooms = useCallback(async () => {
    try {
      await api.get('/chat/rooms');
    } catch (err) {
      if (!isSilentFetchError(err)) {
        console.warn('Failed to load chat rooms:', extractError(err, 'Unknown error'));
      }
    }
  }, []);

  const loadRoomMessages = useCallback(async (room: ChatRoom, incremental = false) => {
    try {
      const since = incremental ? lastMsgSentAtRef.current : null;
      const url = since
        ? `/chat/rooms/${room.id}/messages?since=${encodeURIComponent(since)}`
        : `/chat/rooms/${room.id}/messages`;
      const res = await api.get(url);
      const rawMessages = Array.isArray(res.data) ? res.data : [];

      if (incremental && rawMessages.length === 0) {
        return;
      }

      const decrypted = await Promise.all(
        rawMessages.map(async (m: any) => {
          const result = await decryptRoomText(
            m.encryptedBody,
            m.nonce,
            room.id,
            room.participants || [],
          );
          return {
            id: m.id,
            senderId: m.senderId,
            text: result.text,
            encrypted: result.encrypted,
            sentAt: m.sentAt,
          };
        }),
      );

      if (incremental) {
        setRoomMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const additions = decrypted.filter((m) => !existingIds.has(m.id));
          if (additions.length === 0) return prev;
          const merged = [...prev, ...additions].sort((a, b) =>
            String(a.sentAt).localeCompare(String(b.sentAt)),
          );
          lastMsgSentAtRef.current = merged[merged.length - 1]?.sentAt || lastMsgSentAtRef.current;
          return merged;
        });
      } else {
        setRoomMessages(decrypted);
        lastMsgSentAtRef.current = decrypted[decrypted.length - 1]?.sentAt || null;
      }
    } catch (err) {
      if (!isSilentFetchError(err)) {
        console.warn('Failed to load chat messages:', extractError(err, 'Unknown error'));
      }
    }
  }, []);

  const openChatWithFriend = useCallback(
    async (friendUserId: string) => {
      setActiveFriendId(friendUserId);
      try {
        const res = await api.post('/chat/rooms', {
          isGroup: false,
          recipientId: friendUserId,
        });
        const room: ChatRoom = res.data;
        lastMsgSentAtRef.current = null;
        setActiveRoom(room);
        const storedKeyFlag = localStorage.getItem(`momentum_e2ee_room_${room.id}`);
        setIsE2EESecured(storedKeyFlag === 'true');
        await loadRoomMessages(room, false);
        await fetchChatRooms();
      } catch (err: any) {
        setBannerError(extractError(err, 'Could not open chat room.'));
      }
    },
    [fetchChatRooms, loadRoomMessages],
  );

  // Initial load from backend APIs
  useEffect(() => {
    setIsMounted(true);

    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) {
      window.location.href = '/auth';
      return;
    }

    // Seed display name quickly from local user cache while backend loads
    try {
      const storedUser = JSON.parse(localStorage.getItem('momentum_user') || '{}');
      if (storedUser?.id) setCurrentUserId(storedUser.id);
      if (storedUser?.username) setProfileName(storedUser.username);
      if (storedUser?.displayName) setProfileDisplayName(storedUser.displayName);
    } catch {
      // ignore malformed storage
    }

    const loadAll = async () => {
      setIsInitialLoading(true);
      setBannerError(null);
      try {
        // Retry profile once on transient network hiccup (e.g. dev server reload)
        let profileRes;
        try {
          profileRes = await api.get('/profile/me');
        } catch (firstErr: any) {
          if (!firstErr?.response) {
            await new Promise((r) => setTimeout(r, 700));
            profileRes = await api.get('/profile/me');
          } else {
            throw firstErr;
          }
        }

        const results = await Promise.allSettled([
          fetchGoals(),
          fetchHabits(),
          fetchFriendsData(),
          fetchSocialFeed(),
          fetchAnalytics(),
          fetchChatRooms(),
        ]);

        const loadedFriends =
          results[2].status === 'fulfilled' && Array.isArray(results[2].value)
            ? results[2].value
            : [];

        if (profileRes.data) {
          setCurrentUserId((prev) => profileRes.data.userId || prev);
          setFriendCode(profileRes.data.friendCode || '');
          setProfileDisplayName(profileRes.data.displayName || profileRes.data.username || 'User');
          if (profileRes.data.username) setProfileName(profileRes.data.username);
          setProfileBio(profileRes.data.bio || '');
          setProfilePic(profileRes.data.avatarUrl || null);

          if (profileRes.data.friendCode) {
            localStorage.setItem('momentum_friend_code', profileRes.data.friendCode);
          }
          if (profileRes.data.displayName) {
            localStorage.setItem('momentum_profile_display_name', profileRes.data.displayName);
          }
          if (profileRes.data.username) {
            localStorage.setItem('momentum_profile_name', profileRes.data.username);
          }
        }

        if (loadedFriends.length > 0 && !activeFriendId) {
          setActiveFriendId(loadedFriends[0].userId);
        }
      } catch (err: any) {
        if (err?.response?.status !== 401) {
          setBannerError(extractError(err, 'Failed to sync dashboard data with the backend.'));
        }
      } finally {
        setIsInitialLoading(false);
      }
    };

    loadAll();
    api
      .get('/studymate/dashboard')
      .then((res) => {
        const d = res.data;
        if (!d) return;
        setMomentumSummary({
          totalQuestionsSolved: d.statistics?.totalQuestionsSolved ?? 0,
          totalWins: d.statistics?.totalWins ?? 0,
          averageAccuracy: d.statistics?.averageAccuracy ?? 0,
          currentStreak: d.statistics?.currentStreak ?? 0,
          recentBattles: Array.isArray(d.recentBattles) ? d.recentBattles.slice(0, 3) : [],
          recommendedTopics: Array.isArray(d.recommendedTopics)
            ? d.recommendedTopics.slice(0, 3)
            : [],
        });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically roll over to the new day when midnight passes
  useEffect(() => {
    const checkRollover = () => {
      const latestToday = toLocalDateKey();
      setTodayKey((prev) => {
        if (prev !== latestToday) {
          setSelectedDate((sel) => (sel === prev ? latestToday : sel));
          setNewGoalDate((nd) => (nd < latestToday ? latestToday : nd));
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          setStripStartDate(toLocalDateKey(yesterday));
          fetchHabits();
          fetchAnalytics();
          return latestToday;
        }
        return prev;
      });
    };

    const timer = setInterval(checkRollover, 30000);
    window.addEventListener('focus', checkRollover);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', checkRollover);
    };
  }, [fetchHabits, fetchAnalytics]);

  // Open room directly when clicking "Open Chat" on a message pop-up while already on /dashboard
  useEffect(() => {
    const onOpenChat = (ev: Event) => {
      const detail = (ev as CustomEvent<{ friendId?: string }>).detail;
      setActiveView('chat');
      window.history.replaceState(null, '', '/dashboard?view=chat');
      if (detail?.friendId) {
        openChatWithFriend(detail.friendId);
      }
    };
    window.addEventListener('momentum:open-chat', onOpenChat);
    return () => window.removeEventListener('momentum:open-chat', onOpenChat);
  }, [openChatWithFriend]);

  // Let the global notification banner suppress pop-ups for the room currently in view
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.__momentumActiveRoomId = activeView === 'chat' && activeRoom ? activeRoom.id : null;
    return () => {
      window.__momentumActiveRoomId = null;
    };
  }, [activeView, activeRoom]);

  // Open room when switching to chat tab with an active friend
  useEffect(() => {
    if (activeView === 'chat' && activeFriendId && (!activeRoom || !activeRoom.participants.includes(activeFriendId))) {
      openChatWithFriend(activeFriendId);
    }
  }, [activeView, activeFriendId, activeRoom, openChatWithFriend]);

  // Real-time Socket.IO chat updates + fast incremental fallback sync across serverless instances
  useEffect(() => {
    if (activeView !== 'chat' || !activeRoom) return;
    const room = activeRoom;
    const socket = getBattleSocket();

    const onChatMessage = async (msg: any) => {
      if (!msg?.id || msg.roomId !== room.id) return;
      const result = await decryptRoomText(
        msg.encryptedBody,
        msg.nonce,
        room.id,
        room.participants || [],
      );
      setRoomMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const next = [
          ...prev,
          {
            id: msg.id,
            senderId: msg.senderId,
            text: result.text,
            encrypted: result.encrypted,
            sentAt: msg.sentAt,
          },
        ].sort((a, b) => String(a.sentAt).localeCompare(String(b.sentAt)));
        lastMsgSentAtRef.current = next[next.length - 1]?.sentAt || lastMsgSentAtRef.current;
        return next;
      });
    };

    const onChatDeleted = (payload: { roomId?: string; messageId?: string }) => {
      if (!payload?.messageId || payload.roomId !== room.id) return;
      setRoomMessages((prev) => {
        const next = prev.filter((m) => m.id !== payload.messageId);
        lastMsgSentAtRef.current = next[next.length - 1]?.sentAt || null;
        return next;
      });
    };

    if (socket) {
      socket.on('chat:message', onChatMessage);
      socket.on('chat:message:deleted', onChatDeleted);
    }

    // Fast incremental sync every 2.5s for cross-instance delivery
    const incrementalTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadRoomMessages(room, true);
      }
    }, 2500);

    // Periodic full reconciliation every 12s to reflect remote deletions across instances
    const reconcileTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadRoomMessages(room, false);
      }
    }, 12000);

    return () => {
      clearInterval(incrementalTimer);
      clearInterval(reconcileTimer);
      if (socket) {
        socket.off('chat:message', onChatMessage);
        socket.off('chat:message:deleted', onChatDeleted);
      }
    };
  }, [activeView, activeRoom, loadRoomMessages]);

  // Refresh friend online/offline presence periodically while viewing Chat
  useEffect(() => {
    if (activeView !== 'chat') return;
    fetchFriendsData().catch(() => {});
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchFriendsData().catch(() => {});
      }
    }, 20000);
    return () => clearInterval(t);
  }, [activeView, fetchFriendsData]);

  // Smoothly auto-scroll to newest message
  useEffect(() => {
    if (activeView === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [roomMessages.length, activeView]);

  const handleSelectDate = (dateKey: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    setSelectedDate(dateKey);
    if (dateKey >= toLocalDateKey()) {
      setNewGoalDate(dateKey);
    }

    const start = parseDateKeyLocal(stripStartDate);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    const picked = parseDateKeyLocal(dateKey);
    if (picked < start || picked > end) {
      const shifted = new Date(picked.getFullYear(), picked.getMonth(), picked.getDate() - 3);
      setStripStartDate(toLocalDateKey(shifted));
    }
  };

  const handleShiftStrip = (deltaDays: number) => {
    const base = parseDateKeyLocal(stripStartDate);
    base.setDate(base.getDate() + deltaDays);
    const nextStripStart = toLocalDateKey(base);
    setStripStartDate(nextStripStart);

    const picked = parseDateKeyLocal(selectedDate);
    picked.setDate(picked.getDate() + deltaDays);
    const nextSelected = toLocalDateKey(picked);
    setSelectedDate(nextSelected);
    if (nextSelected >= toLocalDateKey()) {
      setNewGoalDate(nextSelected);
    }
  };

  const handleJumpToday = () => {
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const todayStr = toLocalDateKey(today);
    setSelectedDate(todayStr);
    setNewGoalDate(todayStr);
    setStripStartDate(toLocalDateKey(yesterday));
  };

  const getDateStrip = () => {
    if (!isMounted) return [];
    const dates = [];
    const today = new Date();
    const start = parseDateKeyLocal(stripStartDate);
    const todayStr = toLocalDateKey(today);
    const tomorrowStr = toLocalDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
    const yesterdayStr = toLocalDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));

    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const dateStr = toLocalDateKey(d);
      let label = d.toLocaleDateString('en-US', { weekday: 'short' });
      if (dateStr === todayStr) label = 'Today';
      else if (dateStr === tomorrowStr) label = 'Tmrw';
      else if (dateStr === yesterdayStr) label = 'Yest';

      const goalCount = goals.filter((g) => {
        if (!g.startAt) return false;
        const gd = new Date(g.startAt);
        return !Number.isNaN(gd.getTime()) && toLocalDateKey(gd) === dateStr;
      }).length;

      dates.push({
        dateStr,
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('en-US', { month: 'short' }),
        dayName: label,
        isToday: dateStr === todayStr,
        goalCount,
      });
    }
    return dates;
  };

  const isGoalInCalendarScope = (goal: Goal) => {
    if (calendarScope === 'archived') {
      return goal.status === 'ARCHIVED';
    }
    if (!goal.startAt) return false;
    const startDate = new Date(goal.startAt);
    if (Number.isNaN(startDate.getTime())) return false;
    const goalKey = toLocalDateKey(startDate);

    if (calendarScope === 'past') {
      return goalKey < todayKey;
    }
    if (calendarScope === 'day') {
      if (selectedDate < todayKey) return goalKey === selectedDate;
      return goalKey === selectedDate && goal.status !== 'ARCHIVED';
    }
    if (calendarScope === 'month') {
      return goalKey.slice(0, 7) === selectedDate.slice(0, 7) && goal.status !== 'ARCHIVED';
    }

    // Week scope: 7 days centered/starting around selectedDate's week (Sunday-Saturday)
    const selected = parseDateKeyLocal(selectedDate);
    const startOfWeek = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate() - selected.getDay());
    const endOfWeek = new Date(startOfWeek.getFullYear(), startOfWeek.getMonth(), startOfWeek.getDate() + 6, 23, 59, 59);
    return startDate >= startOfWeek && startDate <= endOfWeek && goal.status !== 'ARCHIVED';
  };

  const handleLogout = async () => {
    try {
      const refreshToken = localStorage.getItem('momentum_refresh_token');
      await api.post(
        '/auth/logout',
        refreshToken ? { refreshToken } : {}
      );
    } catch {
      // ignore network error on logout
    }
    Object.keys(localStorage)
      .filter((k) => k.startsWith('momentum_'))
      .forEach((k) => localStorage.removeItem(k));
    window.location.href = '/';
  };

  // --- GOALS HANDLERS ---
  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalTitle.trim()) return;

    const currentTodayKey = toLocalDateKey();
    if (newGoalDate < currentTodayKey) {
      setBannerError('Past dates are view-only. Please select today or a future date to add a task.');
      setNewGoalDate(currentTodayKey);
      return;
    }

    setIsSavingGoal(true);
    setBannerError(null);
    try {
      const [hh, mm] = newGoalTime.split(':').map(Number);
      const baseDate = parseDateKeyLocal(newGoalDate);
      baseDate.setHours(Number.isFinite(hh) ? hh : 9, Number.isFinite(mm) ? mm : 0, 0, 0);
      const duration = Math.max(5, Number(newGoalEstimated) || 30);
      const endDate = new Date(baseDate.getTime() + duration * 60 * 1000);

      const res = await api.post('/goals', {
        title: newGoalTitle.trim(),
        description: newGoalDescription.trim() || undefined,
        priority: newGoalPriority,
        category: newGoalCategory.trim() || 'Work',
        estimatedTime: duration,
        startAt: baseDate.toISOString(),
        endAt: endDate.toISOString(),
      });

      setGoals((prev) => [res.data, ...prev]);
      setSelectedDate(newGoalDate);
      setNewGoalTitle('');
      setNewGoalDescription('');
      await fetchAnalytics();
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to create task.'));
    } finally {
      setIsSavingGoal(false);
    }
  };

  const handleToggleGoal = async (goal: Goal) => {
    const nextStatus = goal.status === 'COMPLETED' ? 'TODO' : 'COMPLETED';
    try {
      const res = await api.patch(`/goals/${goal.id}`, { status: nextStatus });
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? res.data : g)));
      await Promise.all([fetchAnalytics(), fetchSocialFeed()]);
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to update task status.'));
    }
  };

  const handleSaveEditedGoal = async () => {
    if (!editingGoal || !editingGoal.title.trim()) return;
    setIsSavingGoal(true);
    try {
      const duration = Math.max(5, Number(editingGoal.estimatedTime) || 30);
      const startDt = editingGoal.startAt ? new Date(editingGoal.startAt) : new Date();
      const endDt = new Date(startDt.getTime() + duration * 60 * 1000);

      const res = await api.patch(`/goals/${editingGoal.id}`, {
        title: editingGoal.title.trim(),
        description: editingGoal.description || '',
        status: editingGoal.status,
        priority: editingGoal.priority,
        category: editingGoal.category || 'Work',
        estimatedTime: duration,
        startAt: startDt.toISOString(),
        endAt: endDt.toISOString(),
      });
      setGoals((prev) => prev.map((g) => (g.id === editingGoal.id ? res.data : g)));
      setEditingGoal(null);
      await Promise.all([fetchAnalytics(), fetchSocialFeed()]);
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to update task.'));
    } finally {
      setIsSavingGoal(false);
    }
  };

  const handleArchiveGoal = async (goal: Goal, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStatus = goal.status === 'ARCHIVED' ? 'TODO' : 'ARCHIVED';
    try {
      const res = await api.patch(`/goals/${goal.id}`, { status: nextStatus });
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? res.data : g)));
      await fetchAnalytics();
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to archive task.'));
    }
  };

  const handleDeleteGoal = async (goalId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.delete(`/goals/${goalId}`);
      setGoals((prev) => prev.filter((g) => g.id !== goalId));
      await Promise.all([fetchAnalytics(), fetchSocialFeed()]);
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to delete task.'));
    }
  };

  // --- HABITS HANDLERS ---
  const handleCreateHabit = async () => {
    if (!newHabitName.trim()) return;
    setIsSavingHabit(true);
    try {
      const res = await api.post('/habits', {
        name: newHabitName.trim(),
        frequency: 'daily',
      });
      setHabits((prev) => [{ ...res.data, completedToday: false }, ...prev]);
      setIsAddingHabit(false);
      setNewHabitName('');
      await fetchAnalytics();
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to create habit.'));
    } finally {
      setIsSavingHabit(false);
    }
  };

  const handleToggleHabit = async (habit: Habit) => {
    // Only Today is toggleable: past days stay read-only, future days stay unchecked until that day arrives
    if (selectedDate !== todayKey) return;
    const targetDate = todayKey;
    const currentlyCompleted = Boolean(habit.logs?.[targetDate]);
    const nextCompleted = !currentlyCompleted;
    try {
      const res = await api.post(`/habits/${habit.id}/log`, {
        date: targetDate,
        completed: nextCompleted,
      });
      setHabits((prev) =>
        prev.map((h) => {
          if (h.id !== habit.id) return h;
          const updatedLogs = { ...(h.logs || {}), [targetDate]: Boolean(res.data.completed) };
          return {
            ...h,
            logs: updatedLogs,
            completedToday: Boolean(updatedLogs[todayKey]),
            currentStreak: res.data.currentStreak,
            longestStreak: res.data.longestStreak,
          };
        }),
      );
      await fetchAnalytics();
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to log habit completion.'));
    }
  };

  const handleSaveEditedHabit = async () => {
    if (!editingHabit || !editingHabit.name.trim()) return;
    setIsSavingHabit(true);
    try {
      const res = await api.patch(`/habits/${editingHabit.id}`, {
        name: editingHabit.name.trim(),
      });
      setHabits((prev) =>
        prev.map((h) => (h.id === editingHabit.id ? { ...h, name: res.data.name } : h)),
      );
      setEditingHabit(null);
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to update habit.'));
    } finally {
      setIsSavingHabit(false);
    }
  };

  const handleDeleteHabit = async (habitId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.delete(`/habits/${habitId}`);
      setHabits((prev) => prev.filter((h) => h.id !== habitId));
      await fetchAnalytics();
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to delete habit.'));
    }
  };

  // --- FRIENDS & SOCIAL HANDLERS ---
  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchCode.trim()) return;

    setIsFriendLoading(true);
    setFriendError(null);
    setFriendRequestSuccess(null);
    try {
      const res = await api.post('/friends/request', { friendCode: searchCode.trim() });
      setFriendRequestSuccess(res.data?.message || 'Friend request processed!');
      setSearchCode('');
      await Promise.all([fetchFriendsData(), fetchSocialFeed()]);
      setTimeout(() => setFriendRequestSuccess(null), 3500);
    } catch (err: any) {
      setFriendError(extractError(err, 'Failed to send friend request. Check the code.'));
    } finally {
      setIsFriendLoading(false);
    }
  };

  const handleSearchUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    setIsFriendLoading(true);
    setFriendError(null);
    try {
      const res = await api.get('/profile/search', { params: { q: searchQuery.trim() } });
      setSearchResults(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setFriendError(extractError(err, 'Failed to search users.'));
      setSearchResults([]);
    } finally {
      setIsFriendLoading(false);
    }
  };

  const handleSendRequestToUser = async (user: Friend) => {
    if (!user.friendCode) return;
    setIsFriendLoading(true);
    setFriendError(null);
    setFriendRequestSuccess(null);
    try {
      const res = await api.post('/friends/request', { friendCode: user.friendCode });
      setFriendRequestSuccess(res.data?.message || 'Friend request sent!');
      await Promise.all([fetchFriendsData(), fetchSocialFeed()]);
      setTimeout(() => setFriendRequestSuccess(null), 3500);
    } catch (err: any) {
      setFriendError(extractError(err, 'Failed to send request.'));
    } finally {
      setIsFriendLoading(false);
    }
  };

  const handleAcceptRequest = async (req: FriendRequest) => {
    setFriendError(null);
    try {
      await api.post('/friends/accept', { friendId: req.userId });
      await Promise.all([fetchFriendsData(), fetchSocialFeed()]);
    } catch (err: any) {
      setFriendError(extractError(err, 'Failed to accept friend request.'));
    }
  };

  const handleRejectRequest = async (req: FriendRequest) => {
    setFriendError(null);
    try {
      await api.post('/friends/reject', { friendId: req.userId });
      await fetchFriendsData();
    } catch (err: any) {
      setFriendError(extractError(err, 'Failed to reject request.'));
    }
  };

  const handleRemoveFriend = async (friendId: string) => {
    setFriendError(null);
    try {
      await api.delete(`/friends/${friendId}`);
      if (activeFriendId === friendId) {
        setActiveFriendId(null);
        setActiveRoom(null);
        setRoomMessages([]);
      }
      await Promise.all([fetchFriendsData(), fetchSocialFeed()]);
    } catch (err: any) {
      setFriendError(extractError(err, 'Failed to remove friend.'));
    }
  };

  const handleCopyFriendCode = () => {
    if (!friendCode) return;
    navigator.clipboard.writeText(friendCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSocialReact = async (goalId: string, emoji: string) => {
    try {
      await api.post(`/goals/${goalId}/react`, { emoji });
      await fetchSocialFeed();
    } catch (err: any) {
      setFriendError(extractError(err, 'Failed to toggle reaction.'));
    }
  };

  const handleAddSocialComment = async (goalId: string) => {
    const text = commentInputs[goalId];
    if (!text || !text.trim()) return;

    try {
      await api.post(`/goals/${goalId}/comment`, { content: text.trim() });
      setCommentInputs((prev) => ({ ...prev, [goalId]: '' }));
      await fetchSocialFeed();
    } catch (err: any) {
      setFriendError(extractError(err, 'Failed to post comment.'));
    }
  };

  // --- CHAT HANDLERS ---
  const handleGenerateE2EEKeys = async () => {
    if (!activeRoom) return;
    setIsGeneratingKeys(true);
    try {
      let identityPublicKey = localStorage.getItem(`momentum_e2ee_pub_${currentUserId}`);
      let signedPreKey = localStorage.getItem(`momentum_e2ee_pre_${currentUserId}`);

      if (!identityPublicKey || !signedPreKey) {
        if (typeof crypto !== 'undefined' && crypto.subtle) {
          const kp = await crypto.subtle.generateKey(
            { name: 'ECDH', namedCurve: 'P-256' },
            true,
            ['deriveKey'],
          );
          const spk = await crypto.subtle.generateKey(
            { name: 'ECDH', namedCurve: 'P-256' },
            true,
            ['deriveKey'],
          );
          identityPublicKey = JSON.stringify(await crypto.subtle.exportKey('jwk', kp.publicKey));
          signedPreKey = JSON.stringify(await crypto.subtle.exportKey('jwk', spk.publicKey));
        } else {
          identityPublicKey = `pub_${Date.now()}`;
          signedPreKey = `spk_${Date.now()}`;
        }
        localStorage.setItem(`momentum_e2ee_pub_${currentUserId}`, identityPublicKey);
        localStorage.setItem(`momentum_e2ee_pre_${currentUserId}`, signedPreKey);
      }

      const oneTimePreKeys = Array.from({ length: 5 }, (_, i) => `otpk_${Date.now()}_${i}`);
      await api.post('/chat/keys', {
        identityPublicKey,
        signedPreKey,
        preKeySignature: 'webcrypto-p256-verified',
        oneTimePreKeys,
      });

      localStorage.setItem(`momentum_e2ee_room_${activeRoom.id}`, 'true');
      setIsE2EESecured(true);
    } catch (err: any) {
      setBannerError(extractError(err, 'Failed to register E2EE keys.'));
    } finally {
      setIsGeneratingKeys(false);
    }
  };

  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim() || !activeRoom) return;

    const text = messageText.trim();
    const room = activeRoom;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimisticSentAt = new Date().toISOString();

    // Instant optimistic append so sending feels immediate
    setMessageText('');
    setIsSendingChat(true);
    setRoomMessages((prev) => [
      ...prev,
      {
        id: tempId,
        senderId: currentUserId,
        text,
        encrypted: true,
        sentAt: optimisticSentAt,
      },
    ]);

    try {
      const { encryptedBody, nonce } = await encryptRoomText(
        text,
        room.id,
        room.participants || [],
      );
      const res = await api.post(`/chat/rooms/${room.id}/messages`, {
        encryptedBody,
        nonce,
      });
      const saved = res.data;
      if (saved?.id) {
        setRoomMessages((prev) => {
          // Avoid duplicate if Socket.IO delivered the saved message first
          const alreadyHasReal = prev.some((m) => m.id === saved.id);
          const replaced = alreadyHasReal
            ? prev.filter((m) => m.id !== tempId)
            : prev.map((m) =>
                m.id === tempId
                  ? { ...m, id: saved.id, sentAt: saved.sentAt || m.sentAt }
                  : m,
              );
          lastMsgSentAtRef.current = replaced[replaced.length - 1]?.sentAt || lastMsgSentAtRef.current;
          return replaced;
        });
      }
    } catch (err: any) {
      setRoomMessages((prev) => prev.filter((m) => m.id !== tempId));
      setMessageText(text);
      setBannerError(extractError(err, 'Failed to send message.'));
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleDeleteChatMessage = async (messageId: string) => {
    if (!activeRoom || messageId.startsWith('temp-')) return;
    const roomId = activeRoom.id;
    const snapshot = roomMessages;

    setDeletingMessageId(messageId);
    // Instant optimistic removal
    setRoomMessages((prev) => {
      const next = prev.filter((m) => m.id !== messageId);
      lastMsgSentAtRef.current = next[next.length - 1]?.sentAt || null;
      return next;
    });

    try {
      await api.delete(`/chat/rooms/${roomId}/messages/${messageId}`);
    } catch (err: any) {
      // Restore on failure
      setRoomMessages(snapshot);
      lastMsgSentAtRef.current = snapshot[snapshot.length - 1]?.sentAt || null;
      setBannerError(extractError(err, 'Failed to delete message.'));
    } finally {
      setDeletingMessageId(null);
    }
  };

  // --- AI HANDLERS ---
  const handleSendAiMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiChatText.trim() || isSendingAi) return;

    const userText = aiChatText.trim();
    const historyForApi = aiMessages.slice(-8).map((m) => ({
      role: m.sender === 'user' ? ('user' as const) : ('model' as const),
      parts: [{ text: m.text }],
    }));

    setAiMessages((prev) => [...prev, { sender: 'user', text: userText }]);
    setAiChatText('');
    setIsSendingAi(true);

    try {
      const res = await api.post('/ai/chat', {
        message: userText,
        history: historyForApi,
      });
      setAiMessages((prev) => [
        ...prev,
        { sender: 'ai', text: res.data?.reply || 'No response received.' },
      ]);
    } catch (err: any) {
      setAiMessages((prev) => [
        ...prev,
        { sender: 'ai', text: extractError(err, 'AI service could not be reached.') },
      ]);
    } finally {
      setIsSendingAi(false);
    }
  };

  const handleOptimizeSchedule = async () => {
    if (isOptimizing) return;
    setIsOptimizing(true);
    setAiMessages((prev) => [...prev, { sender: 'user', text: 'Optimize my schedule' }]);
    try {
      const res = await api.post('/ai/optimize');
      const output = res.data?.suggestions || res.data?.message || 'Schedule optimization complete.';
      setAiMessages((prev) => [...prev, { sender: 'ai', text: output }]);
    } catch (err: any) {
      setAiMessages((prev) => [
        ...prev,
        { sender: 'ai', text: extractError(err, 'Failed to optimize schedule.') },
      ]);
    } finally {
      setIsOptimizing(false);
    }
  };

  // --- PROFILE & SECURITY HANDLERS ---
  const handleSaveProfile = async () => {
    setProfileFeedback(null);
    setIsSavingProfile(true);
    try {
      const res = await api.patch('/profile/me', {
        displayName: profileDisplayName.trim(),
        username: profileName.trim(),
        bio: profileBio.trim(),
        avatarUrl: profilePic || '',
      });

      const updated = res.data;
      setProfileDisplayName(updated.displayName || profileDisplayName);
      if (updated.username) setProfileName(updated.username);
      if (updated.friendCode) setFriendCode(updated.friendCode);
      setProfileBio(updated.bio || '');
      setProfilePic(updated.avatarUrl || null);

      localStorage.setItem('momentum_profile_display_name', updated.displayName || '');
      if (updated.username) localStorage.setItem('momentum_profile_name', updated.username);
      if (updated.avatarUrl) localStorage.setItem('momentum_profile_pic', updated.avatarUrl);
      else localStorage.removeItem('momentum_profile_pic');

      setProfileFeedback({ text: 'Profile saved!', type: 'success' });
      setTimeout(() => {
        setProfileFeedback(null);
        setIsProfileModalOpen(false);
      }, 900);
    } catch (err: any) {
      setProfileFeedback({
        text: extractError(err, 'Failed to save profile settings.'),
        type: 'error',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    setSecurityMessage(null);
    if (!oldPassword || !newPassword || !confirmPassword) {
      setSecurityMessage({ text: 'All fields are required!', type: 'error' });
      return;
    }
    if (newPassword.length < 8) {
      setSecurityMessage({ text: 'New password must be at least 8 characters long!', type: 'error' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityMessage({ text: 'Passwords do not match!', type: 'error' });
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await api.post('/auth/change-password', {
        currentPassword: oldPassword,
        newPassword,
      });
      setSecurityMessage({
        text: res.data?.message || 'Password updated successfully!',
        type: 'success',
      });
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setSecurityMessage({
        text: extractError(err, 'Failed to update password.'),
        type: 'error',
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: Brain },
    { id: 'calendar', label: 'Calendar Planner', icon: CalendarIcon },
    { id: 'chat', label: 'Messages', icon: MessageSquare },
    { id: 'friends', label: 'Friend Hub', icon: Users },
    { id: 'analytics', label: 'Analytics', icon: TrendingUp },
    { id: 'ai', label: 'AI Assistant', icon: Sparkles },
  ] as const;

  const isPastSelectedDate = selectedDate < todayKey;

  const dayGoals = goals.filter((g) => {
    if (!g.startAt) return false;
    const d = new Date(g.startAt);
    if (Number.isNaN(d.getTime()) || toLocalDateKey(d) !== selectedDate) return false;
    if (isPastSelectedDate) return true;
    return g.status !== 'ARCHIVED';
  });

  const dayCompletedGoals = dayGoals.filter((g) => g.status === 'COMPLETED');
  const dayIncompleteGoals = dayGoals.filter((g) => g.status !== 'COMPLETED');
  const dayProgressPercent =
    dayGoals.length > 0 ? Math.round((dayCompletedGoals.length / dayGoals.length) * 100) : 0;

  const allPastGoals = goals
    .filter((g) => {
      if (!g.startAt) return false;
      const d = new Date(g.startAt);
      return !Number.isNaN(d.getTime()) && toLocalDateKey(d) < todayKey;
    })
    .sort((a, b) => String(b.startAt || '').localeCompare(String(a.startAt || '')));

  const allPastCompletedCount = allPastGoals.filter((g) => g.status === 'COMPLETED').length;
  const allPastIncompleteCount = allPastGoals.length - allPastCompletedCount;
  const allPastProgressPercent =
    allPastGoals.length > 0 ? Math.round((allPastCompletedCount / allPastGoals.length) * 100) : 0;

  const calendarGoals =
    calendarScope === 'past'
      ? allPastGoals.filter((g) => {
          if (pastFilter === 'completed') return g.status === 'COMPLETED';
          if (pastFilter === 'incomplete') return g.status !== 'COMPLETED';
          return true;
        })
      : goals
          .filter(isGoalInCalendarScope)
          .sort((a, b) => String(a.startAt || '').localeCompare(String(b.startAt || '')));

  const heatmapEntries = (() => {
    const map = analytics?.heatmap || {};
    const days: Array<{ dateStr: string; displayDate: string; completions: number }> = [];
    const today = new Date();
    for (let i = 27; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const localKey = toLocalDateKey(d);
      const utcKey = d.toISOString().split('T')[0];
      days.push({
        dateStr: localKey,
        displayDate: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        completions: map[localKey] ?? map[utcKey] ?? 0,
      });
    }
    return days;
  })();

  const burnoutColor =
    analytics?.burnoutRisk === 'High'
      ? 'bg-red-500/20 text-red-400'
      : analytics?.burnoutRisk === 'Medium'
        ? 'bg-orange-500/20 text-orange-400'
        : 'bg-emerald-500/20 text-emerald-400';

  const activeFriend = friendsList.find((f) => f.userId === activeFriendId);

  const todayGoalsAll = goals.filter((g) => {
    if (!g.startAt) return false;
    const d = new Date(g.startAt);
    return !Number.isNaN(d.getTime()) && toLocalDateKey(d) === todayKey && g.status !== 'ARCHIVED';
  });
  const todayDoneCount = todayGoalsAll.filter((g) => g.status === 'COMPLETED').length;
  const todayPct = todayGoalsAll.length > 0 ? Math.round((todayDoneCount / todayGoalsAll.length) * 100) : 0;
  const bestActiveStreak = habits.length > 0 ? Math.max(...habits.map((h) => h.currentStreak || 0)) : 0;

  return (
    <div className="relative isolate flex min-h-screen bg-[#070916] text-[#F8FAFC] overflow-x-clip">
      <AuroraBackground variant="app" />
      {/* ONE Unified Navigation Sidebar — identical on every single page of Momentum */}
      <UnifiedSidebar
        activeDashboardView={activeView}
        onSelectDashboardView={handleSelectDashboardView}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        userDisplayName={profileDisplayName}
        userUsername={profileName}
      />

      {/* Main Workspace content — single clean window scroll (no nested scrollbars) */}
      <main className="relative z-10 flex-1 flex flex-col min-w-0">
        <header className="h-[64px] border-b border-white/[0.08] px-4 sm:px-7 flex items-center justify-between sticky top-0 bg-[#0C1024]/92 backdrop-blur-md z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-200 hover:text-white cursor-pointer shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white truncate">
              {activeView === 'overview' && 'Overview'}
              {activeView === 'calendar' && 'Calendar'}
              {activeView === 'chat' && 'Messages'}
              {activeView === 'friends' && 'Friends'}
              {activeView === 'analytics' && 'Analytics'}
              {activeView === 'ai' && 'Planner Assistant'}
            </h2>
            <p className="text-xs text-[#A1A1B5] hidden sm:block truncate">
              {activeView === 'overview' && 'Your daily habits and schedule at a glance'}
              {activeView === 'calendar' && 'Plan upcoming days and review past progress'}
              {activeView === 'chat' && 'Chat and call with your friends'}
              {activeView === 'friends' && 'Manage connections and friend codes'}
              {activeView === 'analytics' && 'Streaks, completion rate, and consistency'}
              {activeView === 'ai' && 'Organize and prioritize your day'}
            </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div
              onClick={() => {
                setActiveProfileTab('details');
                setProfileFeedback(null);
                setSecurityMessage(null);
                setIsProfileModalOpen(true);
              }}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] cursor-pointer hover:bg-white/[0.08] hover:border-white/20 transition-all"
              title="Profile Settings"
            >
              {profilePic ? (
                <img
                  src={profilePic}
                  alt="Avatar"
                  className="w-8 h-8 rounded-full object-cover ring-2 ring-primary/30"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#141B38] border border-white/10 flex items-center justify-center font-bold text-xs text-white uppercase shadow-inner">
                  {(profileDisplayName || profileName || 'U').charAt(0)}
                </div>
              )}
              <div className="text-left hidden md:block pr-1">
                <p className="text-xs font-bold leading-tight text-white">
                  {profileDisplayName || 'User'}
                </p>
                <p className="text-[10px] text-muted-foreground">@{profileName || 'member'}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="text-muted-foreground hover:text-red-400 transition-colors p-2 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:bg-red-500/10 hover:border-red-500/20"
              title="Log Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* View Switchers */}
        <div className="p-4 sm:p-8 max-w-5xl mx-auto w-full space-y-6 flex-1">
          {bannerError && (
            <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-400 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{bannerError}</span>
              </div>
              <button
                onClick={() => setBannerError(null)}
                className="text-red-300 hover:text-white text-xs font-bold"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Week Date Strip Selector */}
          {(activeView === 'overview' || activeView === 'calendar') && (
            <div className="glass-panel p-5 rounded-3xl flex flex-col gap-4">
              <div className="flex flex-wrap justify-between items-center gap-3 px-1">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-primary/15 border border-primary/25 flex items-center justify-center text-primary">
                    <CalendarIcon className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white/90">
                    Planning Calendar
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('calendar');
                      setCalendarScope('past');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 border border-primary/25 text-[11px] font-semibold text-primary-foreground hover:bg-primary/20 transition-all"
                    title="View all past plannings stored in the database"
                  >
                    <History className="w-3 h-3 text-primary" />
                    Past Plannings
                  </button>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="flex items-center bg-white/[0.04] border border-white/[0.08] rounded-xl p-0.5">
                    <button
                      type="button"
                      onClick={() => handleShiftStrip(-7)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-white hover:bg-white/5 transition-colors"
                      title="Previous 7 days"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleJumpToday}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white/80 hover:text-white hover:bg-white/5 transition-colors"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShiftStrip(7)}
                      className="p-1.5 rounded-lg text-muted-foreground hover:text-white hover:bg-white/5 transition-colors"
                      title="Next 7 days"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => handleSelectDate(e.target.value)}
                    className="h-8 px-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] font-semibold text-white focus:outline-none focus:border-[#9146FF]"
                    title="Jump to any past or future date"
                  />
                  <span className="text-xs font-bold text-white bg-white/[0.06] border border-white/10 px-3.5 py-1.5 rounded-xl">
                    {isMounted
                      ? parseDateKeyLocal(selectedDate).toLocaleDateString('en-US', {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })
                      : ''}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 sm:gap-2 w-full">
                {getDateStrip().map((d) => {
                  const isSelected = d.dateStr === selectedDate;
                  return (
                    <button
                      key={d.dateStr}
                      onClick={() => handleSelectDate(d.dateStr)}
                      className={`min-w-0 h-[84px] sm:h-[90px] py-2 px-0.5 sm:px-2 rounded-xl sm:rounded-2xl border transition-all duration-200 flex flex-col items-center justify-between cursor-pointer ${
                        isSelected
                          ? 'bg-gradient-to-b from-primary to-secondary border-primary/60 text-white shadow-lg shadow-primary/30'
                          : 'bg-white/[0.03] border-white/[0.06] text-muted-foreground hover:bg-white/[0.07] hover:border-white/15 hover:text-white'
                      }`}
                    >
                      <div className="flex flex-col items-center leading-tight w-full">
                        <span
                          className={`text-[8px] sm:text-[10px] font-bold uppercase tracking-tight sm:tracking-wider whitespace-nowrap ${
                            isSelected ? 'text-white/95' : ''
                          }`}
                        >
                          {d.dayName}
                        </span>
                        <span
                          className={`text-[7px] sm:text-[9px] font-semibold uppercase whitespace-nowrap ${
                            isSelected ? 'text-white/75' : 'text-[#A1A1B5]'
                          }`}
                        >
                          {d.monthShort}
                        </span>
                      </div>
                      <span className="text-base sm:text-lg font-extrabold leading-none">
                        {d.dayNum}
                      </span>
                      <div className="flex items-center justify-center gap-1 h-3.5">
                        {d.isToday && !isSelected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-primary" title="Today" />
                        )}
                        {d.goalCount > 0 && (
                          <span
                            className={`text-[9px] font-bold px-1.5 leading-tight rounded-full ${
                              isSelected ? 'bg-white/25 text-white' : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                            title={`${d.goalCount} stored plan(s)`}
                          >
                            {d.goalCount}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {isInitialLoading ? (
            <div className="glass-panel p-12 rounded-3xl border border-white/10 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-6 h-6 text-primary" />
              <p className="text-xs text-muted-foreground">Loading your planner workspace...</p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {/* Overview dashboard */}
              {activeView === 'overview' && (
                <motion.div
                  key="overview"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-6"
                >
                  {/* Momentum Architectural Workspace Header (NO exam/topic selector on dashboard) */}
                  <div className="border-b border-white/[0.1] pb-7 space-y-6">
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
                      <div className="space-y-2 min-w-0">
                        <p className="text-[11px] font-display uppercase tracking-[0.26em] text-[#36D9FF]">
                          Momentum Workspace
                        </p>
                        <h3 className="font-heading text-2xl sm:text-3xl font-bold text-[#F8FAFC] tracking-tight truncate">
                          Welcome back, {(profileDisplayName || profileName || 'Student').split(' ')[0]}.
                        </h3>
                        <p className="text-xs sm:text-sm text-[#A1A1B5]">
                          Track daily momentum, keep streaks alive, and step into your next quiz or battle.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <Link
                          href="/studymate/solo"
                          className="btn-shimmer inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-[#F8FAFC] text-[#070916] hover:bg-[#36D9FF] text-xs font-bold transition-colors"
                        >
                          <GraduationCap className="w-3.5 h-3.5" />
                          Solo Practice
                        </Link>
                        <Link
                          href="/studymate/challenges"
                          className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full border border-white/[0.14] bg-[#0C1024] hover:border-[#36D9FF]/50 text-[#F8FAFC] text-xs font-semibold transition-colors"
                        >
                          <Swords className="w-3.5 h-3.5 text-[#36D9FF]" />
                          Quiz Battle
                        </Link>
                        <Link
                          href="/studymate/ai"
                          className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full border border-white/[0.14] bg-[#0C1024] hover:border-[#9146FF]/55 text-[#F8FAFC] text-xs font-semibold transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#9146FF]" />
                          AI Assistant
                        </Link>
                        <Link
                          href="/leaderboard"
                          className="inline-flex items-center gap-1.5 px-4 h-9 rounded-full border border-white/[0.14] bg-[#0C1024] hover:border-white/30 text-[#F8FAFC] text-xs font-semibold transition-colors"
                        >
                          <Trophy className="w-3.5 h-3.5 text-amber-300" />
                          Leaderboard
                        </Link>
                      </div>
                    </div>

                    <AnimatedProgressBar
                      value={todayPct}
                      max={100}
                      tone="primary"
                      heightClass="h-[3px]"
                      label="Daily Focus Progress"
                      sublabel={`${todayDoneCount} / ${todayGoalsAll.length} completed · ${todayPct}%`}
                      delay={0.05}
                    />

                    {/* Ruled Editorial KPI Strip (real backend Momentum + Planner stats) */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-1">
                      <StatCard
                        label="Total Questions"
                        value={<AnimatedCounter value={momentumSummary?.totalQuestionsSolved ?? 0} />}
                        icon={CheckCircle2}
                        accent="cyan"
                      />
                      <StatCard
                        label="Battle Wins"
                        value={<AnimatedCounter value={momentumSummary?.totalWins ?? 0} />}
                        icon={Trophy}
                        accent="amber"
                      />
                      <StatCard
                        label="Accuracy"
                        value={
                          <AnimatedCounter
                            value={momentumSummary?.averageAccuracy ?? (analytics?.goalStats.successRate ?? todayPct)}
                            suffix="%"
                          />
                        }
                        icon={TrendingUp}
                        accent="indigo"
                      />
                      <StatCard
                        label="Current Streak"
                        value={<AnimatedCounter value={Math.max(bestActiveStreak, momentumSummary?.currentStreak ?? 0)} suffix="d" />}
                        icon={Flame}
                        accent="violet"
                      />
                    </div>

                    {/* Varied Asymmetric Summary Row: Recent Battles & Recommended Topics */}
                    {momentumSummary &&
                      (momentumSummary.recentBattles.length > 0 ||
                        momentumSummary.recommendedTopics.length > 0) && (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-3 border-t border-white/[0.06]">
                          <div className="lg:col-span-7 space-y-2.5">
                            <div className="flex items-center justify-between text-[11px] font-display uppercase tracking-[0.18em] text-[#A1A1B5]">
                              <span>Recent Battles</span>
                              <Link href="/studymate/challenges" className="text-[#36D9FF] hover:underline">
                                Open Arena →
                              </Link>
                            </div>
                            {momentumSummary.recentBattles.length === 0 ? (
                              <p className="text-xs text-[#A1A1B5]">
                                No battles yet — challenge a friend to start your record.
                              </p>
                            ) : (
                              <div className="divide-y divide-white/[0.06]">
                                {momentumSummary.recentBattles.map((b) => (
                                  <Link
                                    key={b.id}
                                    href={
                                      b.status === 'COMPLETED'
                                        ? `/studymate/battles/${b.id}/results`
                                        : `/studymate/battles/${b.id}`
                                    }
                                    className="py-2 flex items-center justify-between gap-3 text-xs hover:text-[#36D9FF] transition-colors"
                                  >
                                    <span className="truncate font-medium text-[#F8FAFC]">
                                      {b.title || `${b.examName || 'Battle'}${b.subjectName ? ` · ${b.subjectName}` : ''}`}
                                    </span>
                                    <span className="shrink-0 font-display text-[10px] uppercase tracking-wider text-[#A1A1B5]">
                                      {b.status === 'COMPLETED' ? 'Results →' : b.status || 'Live'}
                                    </span>
                                  </Link>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="lg:col-span-5 space-y-2.5 lg:border-l lg:border-white/[0.07] lg:pl-6">
                            <p className="text-[11px] font-display uppercase tracking-[0.18em] text-[#A1A1B5]">
                              Recommended Focus
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {momentumSummary.recommendedTopics.map((topic, i) => {
                                const label =
                                  typeof topic === 'string'
                                    ? topic
                                    : topic?.topicName || 'Core Review';
                                return (
                                  <Link
                                    key={`${label}-${i}`}
                                    href={`/studymate/ai?topic=${encodeURIComponent(label)}`}
                                    className="px-3 py-1.5 border border-white/[0.1] bg-[#0C1024] hover:border-[#36D9FF]/45 text-[11px] text-[#F8FAFC] transition-colors"
                                  >
                                    {label}
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                  </div>

                  {/* Habit Streaks grid */}
                  <div className="space-y-3.5">
                    <div className="flex justify-between items-center flex-wrap gap-2">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <div className="w-7 h-7 rounded-lg bg-orange-500/15 border border-orange-500/25 flex items-center justify-center text-orange-400">
                          <Flame className="w-3.5 h-3.5" />
                        </div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-white/90">
                          {selectedDate === todayKey
                            ? "Today's Habit Tracker"
                            : selectedDate < todayKey
                            ? `Past Habit Log (${selectedDate})`
                            : `Planned Habits (${selectedDate})`}
                        </h3>
                        {selectedDate < todayKey && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300">
                            Read-Only
                          </span>
                        )}
                        {selectedDate > todayKey && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#36D9FF]/12 border border-[#36D9FF]/30 text-slate-200">
                            Upcoming
                          </span>
                        )}
                        {habits.length > 0 && (
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-muted-foreground">
                            {habits.filter((h) => Boolean(h.logs?.[selectedDate])).length}/{habits.length} done
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => setIsAddingHabit(true)}
                        className="px-3 py-1.5 rounded-xl bg-primary/15 border border-primary/25 text-xs text-white font-semibold hover:bg-primary/25 transition-all flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5 text-primary" /> Add Habit
                      </button>
                    </div>
                    {habits.length === 0 ? (
                      <div className="glass-panel p-8 rounded-3xl text-center space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400 mx-auto">
                          <Flame className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-white">No habits tracked yet</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Build daily consistency by adding your first habit.
                          </p>
                        </div>
                        <button
                          onClick={() => setIsAddingHabit(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] text-white text-xs font-bold shadow-md shadow-primary/20 hover:opacity-95 transition-opacity"
                        >
                          <Plus className="w-3.5 h-3.5" /> Create Habit
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        {habits.map((habit) => {
                          const completedForSelectedDate = Boolean(habit.logs?.[selectedDate]);
                          const isHabitLocked = selectedDate !== todayKey;
                          const lockHint =
                            selectedDate < todayKey
                              ? 'Past habit logs are read-only'
                              : 'Habits can only be checked off on the actual day';
                          return (
                          <div
                            key={habit.id}
                            onClick={() => {
                              if (!isHabitLocked) void handleToggleHabit(habit);
                            }}
                            title={isHabitLocked ? lockHint : undefined}
                            className={`glass-panel p-4 rounded-2xl transition-all duration-200 flex justify-between items-center group ${
                              isHabitLocked ? 'cursor-default opacity-85' : 'cursor-pointer hover:-translate-y-0.5'
                            } ${
                              completedForSelectedDate
                                ? 'border-emerald-500/35 bg-gradient-to-br from-emerald-500/10 to-transparent shadow-lg shadow-emerald-500/5'
                                : 'hover:border-white/20'
                            }`}
                          >
                            <div className="space-y-1.5 min-w-0 pr-2">
                              <p className="text-sm font-bold text-white truncate">{habit.name}</p>
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.05] text-[11px] font-semibold text-muted-foreground">
                                <Flame className={`w-3 h-3 ${completedForSelectedDate ? 'text-orange-400' : 'text-muted-foreground'}`} />
                                <span>{habit.currentStreak} Day Streak</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {selectedDate >= todayKey && (
                                <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity duration-200">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingHabit(habit);
                                    }}
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-white transition-colors"
                                    title="Edit habit"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={(e) => handleDeleteHabit(habit.id, e)}
                                    className="p-1.5 rounded-lg hover:bg-red-500/15 text-muted-foreground hover:text-red-400 transition-colors"
                                    title="Delete habit"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                              <div
                                className={`w-7 h-7 rounded-full border flex items-center justify-center transition-all shrink-0 ${
                                  completedForSelectedDate
                                    ? 'bg-emerald-500 border-emerald-400 text-white shadow-md shadow-emerald-500/30'
                                    : 'border-white/20 group-hover:border-white/40'
                                }`}
                              >
                                {completedForSelectedDate && <CheckCircle2 className="w-4 h-4" />}
                              </div>
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Focus List */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-primary/15 border border-primary/25 flex items-center justify-center text-primary">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-white/90">
                          {isPastSelectedDate ? 'Past Day Plannings (Read-Only)' : 'Daily Focus Timeline'}
                        </h3>
                        {!isPastSelectedDate && dayGoals.length > 0 && (
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-emerald-300">
                            {dayCompletedGoals.length}/{dayGoals.length} Done ({dayProgressPercent}%)
                          </span>
                        )}
                      </div>
                      {!isPastSelectedDate && (
                        <button
                          onClick={() => setActiveView('calendar')}
                          className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] text-xs text-white font-bold shadow-md shadow-primary/20 hover:opacity-95 transition-opacity flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Task
                        </button>
                      )}
                    </div>

                    {isPastSelectedDate ? (
                      <div className="space-y-4">
                        {/* Past Day Progress Summary Card */}
                        <div className="glass-panel p-5 rounded-2xl border border-white/10 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                                Past Progress Report • Read-Only
                              </span>
                              <h4 className="text-base font-bold text-white mt-0.5">
                                {parseDateKeyLocal(selectedDate).toLocaleDateString('en-US', {
                                  weekday: 'long',
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })}
                              </h4>
                            </div>
                            <div className="text-right">
                              <p className="text-2xl font-extrabold text-emerald-400">{dayProgressPercent}%</p>
                              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-bold">
                                Progress Done
                              </p>
                            </div>
                          </div>

                          <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-primary to-emerald-400 transition-all"
                              style={{ width: `${dayProgressPercent}%` }}
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-3 text-center">
                            <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                              <p className="text-base font-bold text-white">{dayGoals.length}</p>
                              <p className="text-[10px] text-muted-foreground uppercase">Total Planned</p>
                            </div>
                            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                              <p className="text-base font-bold text-emerald-400">{dayCompletedGoals.length}</p>
                              <p className="text-[10px] text-emerald-300 uppercase">Completed</p>
                            </div>
                            <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
                              <p className="text-base font-bold text-red-400">{dayIncompleteGoals.length}</p>
                              <p className="text-[10px] text-red-300 uppercase">Not Completed</p>
                            </div>
                          </div>
                        </div>

                        {dayGoals.length === 0 ? (
                          <div className="glass-panel p-6 rounded-2xl border border-white/5 text-center py-8 space-y-2">
                            <History className="w-7 h-7 text-muted-foreground mx-auto opacity-35" />
                            <p className="text-sm font-semibold text-white">No plannings recorded on this past date</p>
                            <p className="text-xs text-muted-foreground">
                              Past dates are view-only. Pick today or a future date to add new tasks.
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="glass-panel p-4 rounded-2xl border border-emerald-500/20 space-y-3">
                              <h5 className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Completed ({dayCompletedGoals.length})
                              </h5>
                              {dayCompletedGoals.length === 0 ? (
                                <p className="text-xs text-muted-foreground">None completed on this day.</p>
                              ) : (
                                <div className="space-y-2">
                                  {dayCompletedGoals.map((g) => (
                                    <div key={g.id} className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
                                      <p className="text-xs font-semibold text-white">{g.title}</p>
                                      <p className="text-[10px] text-muted-foreground mt-0.5">
                                        {new Date(g.startAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {g.category}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="glass-panel p-4 rounded-2xl border border-red-500/20 space-y-3">
                              <h5 className="text-xs font-bold uppercase tracking-wider text-red-400 flex items-center gap-1.5">
                                <X className="w-3.5 h-3.5" />
                                Not Completed ({dayIncompleteGoals.length})
                              </h5>
                              {dayIncompleteGoals.length === 0 ? (
                                <p className="text-xs text-muted-foreground">All planned tasks were completed!</p>
                              ) : (
                                <div className="space-y-2">
                                  {dayIncompleteGoals.map((g) => (
                                    <div key={g.id} className="p-3 rounded-xl bg-red-500/5 border border-red-500/15">
                                      <p className="text-xs font-semibold text-white">{g.title}</p>
                                      <p className="text-[10px] text-muted-foreground mt-0.5">
                                        {new Date(g.startAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {g.category} • {g.priority}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {dayGoals.length === 0 ? (
                          <div className="glass-panel p-8 rounded-3xl text-center space-y-3">
                            <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mx-auto">
                              <CalendarIcon className="w-6 h-6" />
                            </div>
                            <div>
                              <p className="text-sm font-bold text-white">No tasks scheduled</p>
                              <p className="text-xs text-muted-foreground mt-1">
                                Plan your day in the Calendar tab to start checking off goals.
                              </p>
                            </div>
                            <button
                              onClick={() => setActiveView('calendar')}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] text-white text-xs font-bold shadow-md shadow-primary/20 hover:opacity-95 transition-opacity"
                            >
                              <Plus className="w-3.5 h-3.5" /> Schedule Task
                            </button>
                          </div>
                        ) : (
                          dayGoals.map((g) => {
                            const accentBar =
                              g.status === 'COMPLETED'
                                ? 'bg-emerald-500'
                                : g.priority === 'URGENT'
                                  ? 'bg-red-500'
                                  : g.priority === 'HIGH'
                                    ? 'bg-orange-400'
                                    : g.priority === 'MEDIUM'
                                      ? 'bg-primary'
                                      : 'bg-slate-500';
                            return (
                              <div
                                key={g.id}
                                onClick={() => handleToggleGoal(g)}
                                className={`glass-panel p-4 rounded-2xl flex items-center justify-between cursor-pointer transition-all duration-200 group hover:-translate-y-0.5 ${
                                  g.status === 'COMPLETED'
                                    ? 'border-emerald-500/20 bg-emerald-500/[0.04]'
                                    : 'hover:border-white/20'
                                }`}
                              >
                                <div className="flex items-center gap-3.5 min-w-0">
                                  <div className={`w-1 h-9 rounded-full shrink-0 ${accentBar}`} />
                                  <div
                                    className={`w-6 h-6 rounded-full border flex items-center justify-center transition-all shrink-0 ${
                                      g.status === 'COMPLETED'
                                        ? 'bg-emerald-500 border-emerald-400 text-white shadow-sm shadow-emerald-500/30'
                                        : 'border-white/25 group-hover:border-primary'
                                    }`}
                                  >
                                    {g.status === 'COMPLETED' && <CheckCircle2 className="w-4 h-4" />}
                                  </div>
                                  <div className="min-w-0">
                                    <p
                                      className={`text-sm font-bold text-white truncate ${
                                        g.status === 'COMPLETED' ? 'line-through text-white/60' : ''
                                      }`}
                                    >
                                      {g.title}
                                    </p>
                                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5 flex-wrap">
                                      <span>
                                        {new Date(g.startAt).toLocaleTimeString([], {
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}
                                      </span>
                                      <span className="px-1.5 py-0.2 rounded bg-white/[0.06] text-[10px] font-medium">
                                        {g.category}
                                      </span>
                                      <span>{g.estimatedTime || 30}m</span>
                                      {g.description && <span className="truncate">• {g.description}</span>}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase ${
                                      g.priority === 'URGENT'
                                        ? 'bg-red-500/20 text-red-300 border border-red-500/25'
                                        : g.priority === 'HIGH'
                                          ? 'bg-orange-500/20 text-orange-300 border border-orange-500/25'
                                          : g.priority === 'MEDIUM'
                                            ? 'bg-primary/20 text-[#C4B5FD] border border-primary/25'
                                            : 'bg-white/10 text-muted-foreground'
                                    }`}
                                  >
                                    {g.priority}
                                  </span>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingGoal(g);
                                    }}
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-white transition-colors"
                                    title="Edit task"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={(e) => handleArchiveGoal(g, e)}
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-amber-300 transition-colors"
                                    title={g.status === 'ARCHIVED' ? 'Restore from archive' : 'Archive (keep in database)'}
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={(e) => handleDeleteGoal(g.id, e)}
                                    className="p-1.5 rounded-lg hover:bg-red-500/15 text-muted-foreground hover:text-red-400 transition-colors"
                                    title="Permanently delete task"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* Calendar view */}
              {activeView === 'calendar' && (
                <motion.div
                  key="calendar"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  className="grid grid-cols-1 lg:grid-cols-3 gap-8"
                >
                  <div className="lg:col-span-2 space-y-6">
                    <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-6">
                      <div className="flex flex-wrap justify-between items-center gap-3 border-b border-white/5 pb-4">
                        <div className="flex flex-wrap gap-2">
                          {(['day', 'week', 'month', 'past', 'archived'] as const).map((scope) => (
                            <button
                              key={scope}
                              type="button"
                              onClick={() => setCalendarScope(scope)}
                              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                                calendarScope === scope
                                  ? 'bg-primary text-white'
                                  : 'bg-white/5 text-muted-foreground hover:text-white'
                              }`}
                            >
                              {scope === 'day' && 'Selected Day'}
                              {scope === 'week' && 'Week'}
                              {scope === 'month' && 'Month'}
                              {scope === 'past' && 'Past History'}
                              {scope === 'archived' && 'Archived'}
                            </button>
                          ))}
                        </div>
                        <span className="text-xs sm:text-sm font-bold text-white">
                          {calendarScope === 'past'
                            ? 'All Stored Past Plannings'
                            : calendarScope === 'archived'
                              ? 'Archived Plannings (Stored in DB)'
                              : isMounted
                                ? parseDateKeyLocal(selectedDate).toLocaleDateString('en-US', {
                                    weekday: 'long',
                                    month: 'short',
                                    day: 'numeric',
                                  })
                                : ''}
                        </span>
                      </div>

                      <div className="space-y-4">
                        {/* Read-only Progress Summary when viewing Past History OR a Past Selected Day */}
                        {(calendarScope === 'past' || (calendarScope === 'day' && isPastSelectedDate)) && (
                          <div className="p-5 rounded-2xl bg-black/25 border border-white/10 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                                  {calendarScope === 'past'
                                    ? 'Overall Past Progress • Read-Only'
                                    : 'Past Day Progress • Read-Only'}
                                </span>
                                <h4 className="text-sm font-bold text-white mt-0.5">
                                  {calendarScope === 'past'
                                    ? `${allPastGoals.length} Total Past Planning(s) Stored`
                                    : parseDateKeyLocal(selectedDate).toLocaleDateString('en-US', {
                                        weekday: 'long',
                                        month: 'short',
                                        day: 'numeric',
                                        year: 'numeric',
                                      })}
                                </h4>
                              </div>
                              <div className="text-right">
                                <p className="text-2xl font-extrabold text-emerald-400">
                                  {calendarScope === 'past' ? allPastProgressPercent : dayProgressPercent}%
                                </p>
                                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-bold">
                                  Progress Done
                                </p>
                              </div>
                            </div>

                            <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-primary to-emerald-400 transition-all"
                                style={{
                                  width: `${
                                    calendarScope === 'past' ? allPastProgressPercent : dayProgressPercent
                                  }%`,
                                }}
                              />
                            </div>

                            <div className="grid grid-cols-3 gap-3 text-center">
                              <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                                <p className="text-base font-bold text-white">
                                  {calendarScope === 'past' ? allPastGoals.length : dayGoals.length}
                                </p>
                                <p className="text-[10px] text-muted-foreground uppercase">Total Planned</p>
                              </div>
                              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                                <p className="text-base font-bold text-emerald-400">
                                  {calendarScope === 'past' ? allPastCompletedCount : dayCompletedGoals.length}
                                </p>
                                <p className="text-[10px] text-emerald-300 uppercase">Completed</p>
                              </div>
                              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
                                <p className="text-base font-bold text-red-400">
                                  {calendarScope === 'past' ? allPastIncompleteCount : dayIncompleteGoals.length}
                                </p>
                                <p className="text-[10px] text-red-300 uppercase">Not Completed</p>
                              </div>
                            </div>

                            {calendarScope === 'past' && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                {(
                                  [
                                    { id: 'all', label: `All (${allPastGoals.length})` },
                                    { id: 'completed', label: `Completed (${allPastCompletedCount})` },
                                    { id: 'incomplete', label: `Not Completed (${allPastIncompleteCount})` },
                                  ] as const
                                ).map((tab) => (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setPastFilter(tab.id)}
                                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                                      pastFilter === tab.id
                                        ? 'bg-white text-black'
                                        : 'bg-white/5 text-muted-foreground hover:text-white'
                                    }`}
                                  >
                                    {tab.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {calendarGoals.length === 0 ? (
                          <div className="p-6 text-center py-10 space-y-2 border border-dashed border-white/10 rounded-xl">
                            <CalendarIcon className="w-8 h-8 text-muted-foreground mx-auto opacity-35" />
                            <p className="text-sm font-semibold text-white">
                              {calendarScope === 'past'
                                ? 'No past plannings match this filter'
                                : calendarScope === 'archived'
                                  ? 'No archived plannings'
                                  : isPastSelectedDate
                                    ? 'No plannings recorded on this past date'
                                    : 'No tasks scheduled'}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {calendarScope === 'past' || isPastSelectedDate
                                ? 'All past plannings remain stored permanently as read-only history.'
                                : 'Use the form on the right to schedule a task for today or a future date.'}
                            </p>
                          </div>
                        ) : (
                          calendarGoals.map((g) => {
                            const goalDateKey = g.startAt ? toLocalDateKey(new Date(g.startAt)) : todayKey;
                            const isPastGoal = goalDateKey < todayKey;
                            const isCompleted = g.status === 'COMPLETED';
                            return (
                              <div
                                key={g.id}
                                onClick={() => {
                                  if (!isPastGoal) handleToggleGoal(g);
                                }}
                                className={`p-4 rounded-xl bg-white/5 border border-white/5 flex items-center justify-between transition-colors ${
                                  isPastGoal ? 'cursor-default' : 'hover:border-white/10 cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div
                                    className={`w-1.5 h-8 rounded shrink-0 ${
                                      isCompleted
                                        ? 'bg-emerald-500'
                                        : isPastGoal
                                          ? 'bg-red-400'
                                          : g.status === 'ARCHIVED'
                                            ? 'bg-amber-400'
                                            : 'bg-primary'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p
                                        className={`text-sm font-semibold text-white truncate ${
                                          isCompleted ? 'line-through text-muted-foreground' : ''
                                        }`}
                                      >
                                        {g.title}
                                      </p>
                                      {isPastGoal ? (
                                        <span
                                          className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase ${
                                            isCompleted
                                              ? 'bg-emerald-500/20 text-emerald-300'
                                              : 'bg-red-500/20 text-red-300'
                                          }`}
                                        >
                                          {isCompleted ? 'Completed' : 'Not Completed'}
                                        </span>
                                      ) : (
                                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-muted-foreground font-bold uppercase">
                                          {g.status}
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-xs text-muted-foreground block mt-0.5">
                                      {new Date(g.startAt).toLocaleDateString('en-US', {
                                        year: 'numeric',
                                        month: 'short',
                                        day: 'numeric',
                                      })}{' '}
                                      {new Date(g.startAt).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}{' '}
                                      • {g.category} • {g.estimatedTime || 30} mins
                                    </span>
                                  </div>
                                </div>
                                {!isPastGoal && (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingGoal(g);
                                      }}
                                      className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-white transition-colors"
                                      title="Edit task"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleArchiveGoal(g, e)}
                                      className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-amber-300 transition-colors"
                                      title={
                                        g.status === 'ARCHIVED'
                                          ? 'Restore from archive'
                                          : 'Archive (keep in database)'
                                      }
                                    >
                                      <Archive className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeleteGoal(g.id, e)}
                                      className="p-1.5 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-400 transition-colors"
                                      title="Permanently delete task"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Add Goal Sidebar Form */}
                  <div className="space-y-6">
                    <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                        Create New Task
                      </h3>
                      <form onSubmit={handleAddGoal} className="space-y-4">
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                            Schedule Date (Today or Future Only)
                          </label>
                          <input
                            type="date"
                            required
                            min={todayKey}
                            value={newGoalDate < todayKey ? todayKey : newGoalDate}
                            onChange={(e) => {
                              const picked = e.target.value;
                              if (picked && picked >= todayKey) {
                                setNewGoalDate(picked);
                              } else {
                                setNewGoalDate(todayKey);
                              }
                            }}
                            className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] transition-colors text-white"
                          />
                          <p className="text-[10px] text-muted-foreground">
                            Tasks can only be added for present or future dates.
                          </p>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                            Title
                          </label>
                          <input
                            type="text"
                            required
                            value={newGoalTitle}
                            onChange={(e) => setNewGoalTitle(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] transition-colors text-white"
                            placeholder="e.g. Code auth forms"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                            Description
                          </label>
                          <input
                            type="text"
                            value={newGoalDescription}
                            onChange={(e) => setNewGoalDescription(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] transition-colors text-white"
                            placeholder="Optional notes"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                              Start Time
                            </label>
                            <input
                              type="time"
                              value={newGoalTime}
                              onChange={(e) => setNewGoalTime(e.target.value)}
                              className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] transition-colors text-white"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                              Minutes
                            </label>
                            <input
                              type="number"
                              min={5}
                              value={newGoalEstimated}
                              onChange={(e) => setNewGoalEstimated(Number(e.target.value))}
                              className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] transition-colors text-white"
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                            Priority
                          </label>
                          <select
                            value={newGoalPriority}
                            onChange={(e) => setNewGoalPriority(e.target.value as any)}
                            className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] transition-colors text-white"
                          >
                            <option value="LOW" className="bg-background text-foreground">Low</option>
                            <option value="MEDIUM" className="bg-background text-foreground">Medium</option>
                            <option value="HIGH" className="bg-background text-foreground">High</option>
                            <option value="URGENT" className="bg-background text-foreground">Urgent</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                            Category
                          </label>
                          <input
                            type="text"
                            value={newGoalCategory}
                            onChange={(e) => setNewGoalCategory(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] transition-colors text-white"
                            placeholder="Work, Health, Study"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={isSavingGoal}
                          className="w-full h-10 rounded-xl bg-primary text-white text-sm font-bold flex items-center justify-center gap-1.5 hover:bg-primary/90 transition-colors shadow-md mt-4 disabled:opacity-50"
                        >
                          {isSavingGoal ? <Loader2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                          Add to Planner
                        </button>
                      </form>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* Friend Social Hub */}
              {activeView === 'friends' && (
                <motion.div
                  key="friends"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  className="grid grid-cols-1 lg:grid-cols-3 gap-8"
                >
                  <div className="lg:col-span-2 space-y-8">
                    {friendError && (
                      <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400">
                        {friendError}
                      </div>
                    )}

                    {/* Incoming Requests */}
                    {incomingRequests.length > 0 && (
                      <div className="glass-panel p-6 rounded-3xl border border-primary/25 space-y-4 shadow-lg shadow-primary/5">
                        <div className="flex items-center gap-2">
                          <Users className="w-5 h-5 text-primary" />
                          <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                            Incoming Friend Requests ({incomingRequests.length})
                          </h3>
                        </div>
                        <div className="space-y-3">
                          {incomingRequests.map((req) => (
                            <div
                              key={req.id}
                              className="flex items-center justify-between p-3.5 rounded-2xl bg-white/5 border border-white/5"
                            >
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-500 flex items-center justify-center font-bold text-sm text-white">
                                  {req.displayName.charAt(0)}
                                </div>
                                <div>
                                  <p className="text-xs font-bold text-white">{req.displayName}</p>
                                  <p className="text-[10px] text-muted-foreground italic">
                                    {req.code || 'Friend Request'}
                                  </p>
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => handleAcceptRequest(req)}
                                  className="p-2 rounded-xl bg-primary text-white hover:opacity-95 transition-opacity flex items-center justify-center"
                                  title="Accept Request"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleRejectRequest(req)}
                                  className="p-2 rounded-xl bg-white/5 text-muted-foreground hover:text-white transition-colors flex items-center justify-center"
                                  title="Ignore Request"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Discover & Search Users */}
                    <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                        Discover & Search Users
                      </h3>
                      <form onSubmit={handleSearchUsers} className="flex gap-2">
                        <div className="flex-1 relative">
                          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search by username, display name, or friend code..."
                            className="w-full h-10 pl-9 pr-4 rounded-xl bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-[#9146FF] text-white"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={isFriendLoading}
                          className="px-4 h-10 bg-white text-black font-bold text-xs rounded-xl flex items-center justify-center hover:bg-white/90 transition-colors"
                        >
                          Search
                        </button>
                      </form>

                      {searchResults.length > 0 && (
                        <div className="space-y-2.5 pt-2 border-t border-white/5">
                          <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                            Search Results
                          </p>
                          {searchResults.map((user) => {
                            const isAlreadyFriend = friendsList.some((f) => f.userId === user.userId);
                            return (
                              <div
                                key={user.userId}
                                className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/5"
                              >
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-cyan-500 flex items-center justify-center font-bold text-xs text-white">
                                    {user.displayName.charAt(0)}
                                  </div>
                                  <div>
                                    <p className="text-xs font-bold text-white">{user.displayName}</p>
                                    <p className="text-[9px] text-muted-foreground">
                                      @{user.username} • {user.friendCode}
                                    </p>
                                  </div>
                                </div>
                                {isAlreadyFriend ? (
                                  <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                                    <UserCheck className="w-3.5 h-3.5" /> Friends
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => handleSendRequestToUser(user)}
                                    className="px-3 py-1.5 bg-primary text-white font-bold text-[10px] rounded-lg hover:opacity-90 transition-opacity flex items-center gap-1"
                                  >
                                    <UserPlus className="w-3.5 h-3.5" /> Connect
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Social Feed Timeline */}
                    <div className="space-y-6">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                        Social Activity Feed
                      </h3>
                      {activities.length === 0 ? (
                        <div className="glass-panel p-6 rounded-2xl border border-white/5 text-center py-10 space-y-2">
                          <Users className="w-8 h-8 text-muted-foreground mx-auto opacity-35" />
                          <p className="text-sm font-semibold text-white">No completed milestones yet</p>
                          <p className="text-xs text-muted-foreground">
                            Complete tasks or connect with friends to see activity here.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-6">
                          {activities.map((act) => (
                            <div
                              key={act.id}
                              className="glass-panel p-6 rounded-2xl border border-white/10 space-y-4"
                            >
                              <div className="flex justify-between items-center">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-pink-500 to-rose-500 flex items-center justify-center font-bold text-sm text-white">
                                    {act.displayName.charAt(0)}
                                  </div>
                                  <div>
                                    <p className="text-sm font-bold text-white">{act.displayName}</p>
                                    <span className="text-[10px] text-muted-foreground">{act.createdAt}</span>
                                  </div>
                                </div>
                                <div className="flex gap-2">
                                  {['🔥', '🎉', '👍'].map((emoji) => (
                                    <button
                                      key={emoji}
                                      onClick={() => handleSocialReact(act.id, emoji)}
                                      className={`px-2 py-1 rounded bg-white/5 border text-xs hover:bg-white/10 transition-colors ${
                                        act.reactions.includes(emoji) ? 'border-primary' : 'border-white/5'
                                      }`}
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <p className="text-sm text-white font-medium bg-black/20 p-3 rounded-xl border border-white/5">
                                {act.content}
                              </p>

                              {act.comments.length > 0 && (
                                <div className="space-y-2 border-t border-white/5 pt-3">
                                  {act.comments.map((c) => (
                                    <div key={c.id} className="text-xs flex gap-2">
                                      <span className="font-bold text-primary">{c.user}:</span>
                                      <span className="text-muted-foreground">{c.text}</span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={commentInputs[act.id] || ''}
                                  onChange={(e) =>
                                    setCommentInputs((prev) => ({ ...prev, [act.id]: e.target.value }))
                                  }
                                  placeholder="Type an encouraging note..."
                                  className="flex-1 h-8 px-3 rounded-lg bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-[#9146FF] text-white"
                                />
                                <button
                                  onClick={() => handleAddSocialComment(act.id)}
                                  className="px-3 h-8 bg-white text-black font-semibold text-xs rounded-lg flex items-center gap-1 hover:bg-white/90 transition-colors"
                                >
                                  Send
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Side: Share, Add, Friends List */}
                  <div className="space-y-6">
                    <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-3">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                        Your Friend Code
                      </h3>
                      <div
                        onClick={handleCopyFriendCode}
                        className="p-3 rounded-xl bg-black/35 border border-white/5 font-mono text-sm font-bold text-center tracking-widest text-primary cursor-pointer hover:border-primary/40 transition-colors flex items-center justify-center gap-2 group"
                        title="Click to copy code"
                      >
                        <span>{friendCode || 'Loading...'}</span>
                        {copiedCode ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground leading-normal text-center">
                        Share this code with friends so they can follow your planning progress and check streaks.
                      </p>
                    </div>

                    <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                        Add Friend Code
                      </h3>
                      {friendRequestSuccess && (
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 font-semibold text-center">
                          {friendRequestSuccess}
                        </div>
                      )}
                      <form onSubmit={handleSendFriendRequest} className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={searchCode}
                          onChange={(e) => setSearchCode(e.target.value)}
                          placeholder="MOMENTUM-XXXXXX"
                          className="flex-1 h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-xs font-mono focus:outline-none focus:border-[#9146FF] text-white text-center"
                        />
                        <button
                          type="submit"
                          disabled={isFriendLoading}
                          className="px-4 h-10 bg-primary text-white font-bold text-xs rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity"
                        >
                          {isFriendLoading ? <Loader2 className="w-3.5 h-3.5" /> : 'Add'}
                        </button>
                      </form>
                    </div>

                    <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                        Friends ({friendsList.length})
                      </h3>
                      {friendsList.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No friends connected yet. Share your code or search users to connect!
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {friendsList.map((f) => (
                            <div
                              key={f.userId}
                              className="flex items-center gap-3 justify-between p-2 rounded-xl hover:bg-white/5 transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="relative shrink-0">
                                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-cyan-500 flex items-center justify-center font-bold text-xs text-white">
                                    {f.displayName.charAt(0)}
                                  </div>
                                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-black/80" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-white truncate">{f.displayName}</p>
                                  <p className="text-[9px] text-muted-foreground truncate">
                                    @{f.username}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  onClick={() => {
                                    setActiveView('chat');
                                    openChatWithFriend(f.userId);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/5 text-[9px] font-bold text-muted-foreground hover:text-white hover:bg-white/10 transition-colors"
                                >
                                  Chat
                                </button>
                                <button
                                  onClick={() => handleRemoveFriend(f.userId)}
                                  className="p-1 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-400 transition-colors"
                                  title="Remove Friend"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* Clean Split-Pane Messenger */}
              {activeView === 'chat' && (
                <motion.div
                  key="chat"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="rounded-xl border border-white/[0.08] bg-[#0F142B] overflow-hidden flex flex-col lg:flex-row h-[min(700px,calc(100vh-145px))] min-h-[520px]"
                >
                  {/* Contacts Rail */}
                  <aside className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.07] bg-[#0C1024] flex flex-col max-h-52 lg:max-h-none">
                    <div className="p-3.5 border-b border-white/[0.06] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-white">Chats</h3>
                        <span className="text-[11px] font-medium text-[#A1A1B5]">
                          {friendsList.filter((f) => f.isOnline).length} online
                        </span>
                      </div>
                      {friendsList.length > 0 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#A1A1B5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={chatSearch}
                            onChange={(e) => setChatSearch(e.target.value)}
                            placeholder="Search..."
                            className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#141B38] border border-white/[0.07] text-xs text-white placeholder-[#A1A1B5]/70 focus:outline-none focus:border-[#9146FF] transition-colors"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 overflow-y-auto scrollbar-thin p-2 space-y-0.5">
                      {friendsList.length === 0 ? (
                        <div className="p-4 text-center space-y-2">
                          <p className="text-xs text-[#A1A1B5]">
                            Add friends to start messaging.
                          </p>
                          <button
                            type="button"
                            onClick={() => handleSelectDashboardView('friends')}
                            className="text-xs font-medium text-[#C4B5FD] hover:underline cursor-pointer"
                          >
                            Go to Friends
                          </button>
                        </div>
                      ) : (
                        friendsList
                          .filter((f) => {
                            const q = chatSearch.trim().toLowerCase();
                            if (!q) return true;
                            return (
                              f.displayName.toLowerCase().includes(q) ||
                              f.username.toLowerCase().includes(q)
                            );
                          })
                          .map((f) => {
                            const isActive = activeFriendId === f.userId;
                            const isOnline = Boolean(f.isOnline);
                            const statusLabel = isOnline
                              ? 'Online'
                              : f.lastSeenAt
                                ? `Active ${formatRelativeTime(f.lastSeenAt)}`
                                : 'Offline';
                            return (
                              <button
                                key={f.userId}
                                type="button"
                                onClick={() => openChatWithFriend(f.userId)}
                                className={`w-full text-left p-2.5 rounded-lg transition-colors flex items-center gap-3 cursor-pointer ${
                                  isActive
                                    ? 'bg-white/[0.08] text-white'
                                    : 'text-slate-200 hover:bg-white/[0.04] hover:text-white'
                                }`}
                              >
                                <div className="relative shrink-0">
                                  <div className="w-9 h-9 rounded-full bg-[#141B38] border border-white/10 flex items-center justify-center font-semibold text-xs text-[#F8FAFC]">
                                    {f.displayName.charAt(0).toUpperCase()}
                                  </div>
                                  <span
                                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0C1024] ${
                                      isOnline ? 'bg-emerald-500' : 'bg-slate-500'
                                    }`}
                                    title={statusLabel}
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-[13px] font-medium truncate">{f.displayName}</p>
                                  <p
                                    className={`text-[11px] truncate ${
                                      isOnline ? 'text-emerald-400' : 'text-[#A1A1B5]'
                                    }`}
                                  >
                                    {statusLabel}
                                  </p>
                                </div>
                              </button>
                            );
                          })
                      )}
                    </div>
                  </aside>

                  {/* Conversation Area */}
                  <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#0F142B]">
                    {/* Conversation Header */}
                    <div className="px-4 sm:px-5 py-3 border-b border-white/[0.07] bg-[#0F142B] flex items-center justify-between gap-3 shrink-0">
                      {activeFriend ? (
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <div className="w-9 h-9 rounded-full bg-[#141B38] border border-white/10 flex items-center justify-center font-semibold text-xs text-white">
                              {activeFriend.displayName.charAt(0).toUpperCase()}
                            </div>
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0F142B] ${
                                activeFriend.isOnline ? 'bg-emerald-500' : 'bg-slate-500'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {activeFriend.displayName}
                            </p>
                            <p
                              className={`text-[11px] ${
                                activeFriend.isOnline ? 'text-emerald-400' : 'text-[#A1A1B5]'
                              }`}
                            >
                              {activeFriend.isOnline
                                ? 'Online'
                                : activeFriend.lastSeenAt
                                  ? `Last seen ${formatRelativeTime(activeFriend.lastSeenAt)}`
                                  : 'Offline'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-[#A1A1B5]">Select a conversation</p>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeFriend && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                window.dispatchEvent(
                                  new CustomEvent('momentum:start-call', {
                                    detail: {
                                      friendId: activeFriend.userId,
                                      friendName: activeFriend.displayName,
                                      mode: 'audio',
                                    },
                                  }),
                                )
                              }
                              className="p-2 rounded-lg text-slate-200 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
                              title="Voice call"
                              aria-label="Start audio call"
                            >
                              <Phone className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                window.dispatchEvent(
                                  new CustomEvent('momentum:start-call', {
                                    detail: {
                                      friendId: activeFriend.userId,
                                      friendName: activeFriend.displayName,
                                      mode: 'video',
                                    },
                                  }),
                                )
                              }
                              className="p-2 rounded-lg text-slate-200 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
                              title="Video call"
                              aria-label="Start video call"
                            >
                              <Video className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {activeRoom && (
                          <button
                            type="button"
                            onClick={() => {
                              loadRoomMessages(activeRoom, false);
                              fetchFriendsData().catch(() => {});
                            }}
                            className="p-2 rounded-lg text-[#A1A1B5] hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
                            title="Refresh"
                            aria-label="Sync messages"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Messages Stream */}
                    <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-4 sm:px-6 py-4 bg-[#0C1024]">
                      <div className="flex flex-col justify-end min-h-full">
                        {!activeRoom ? (
                          <div className="my-auto py-12 text-center space-y-1.5">
                            <p className="text-sm font-medium text-[#F8FAFC]">No chat selected</p>
                            <p className="text-xs text-[#A1A1B5]">
                              Pick a friend on the left to start talking.
                            </p>
                          </div>
                        ) : roomMessages.length === 0 ? (
                          <div className="my-auto py-12 text-center space-y-1">
                            <p className="text-sm font-medium text-[#F8FAFC]">Say hello</p>
                            <p className="text-xs text-[#A1A1B5]">
                              No messages with {activeFriend?.displayName || 'this friend'} yet.
                            </p>
                          </div>
                        ) : (
                          <AnimatePresence initial={false}>
                            {roomMessages.map((msg, idx) => {
                              const isMe = msg.senderId === currentUserId;
                              const isPending = msg.id.startsWith('temp-');
                              const isDeleting = deletingMessageId === msg.id;
                              const prevMsg = roomMessages[idx - 1];
                              const nextMsg = roomMessages[idx + 1];
                              const sameAsPrev = prevMsg?.senderId === msg.senderId;
                              const sameAsNext = nextMsg?.senderId === msg.senderId;

                              const msgDateObj = msg.sentAt ? new Date(msg.sentAt) : null;
                              const prevDateObj = prevMsg?.sentAt ? new Date(prevMsg.sentAt) : null;
                              const dateKey = msgDateObj ? msgDateObj.toDateString() : '';
                              const prevDateKey = prevDateObj ? prevDateObj.toDateString() : '';
                              const showDateDivider = msgDateObj && dateKey !== prevDateKey;
                              const dateLabel = msgDateObj
                                ? dateKey === new Date().toDateString()
                                  ? 'Today'
                                  : msgDateObj.toLocaleDateString(undefined, {
                                      weekday: 'short',
                                      month: 'short',
                                      day: 'numeric',
                                    })
                                : '';
                              const timeLabel = msgDateObj
                                ? msgDateObj.toLocaleTimeString([], {
                                    hour: 'numeric',
                                    minute: '2-digit',
                                  })
                                : '';

                              return (
                                <div key={msg.id} className={sameAsPrev && !showDateDivider ? 'mt-1' : 'mt-3'}>
                                  {showDateDivider && (
                                    <div className="flex justify-center my-4">
                                      <span className="px-2.5 py-0.5 rounded-full bg-white/[0.05] text-[11px] font-medium text-[#A1A1B5]">
                                        {dateLabel}
                                      </span>
                                    </div>
                                  )}

                                  <motion.div
                                    layout
                                    initial={{ opacity: 0, y: 4 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.96 }}
                                    transition={{ duration: 0.14 }}
                                    className={`group flex items-end gap-2 ${
                                      isMe ? 'justify-end' : 'justify-start'
                                    }`}
                                  >
                                    {!isMe && (
                                      <div className="w-7 shrink-0">
                                        {!sameAsNext && (
                                          <div className="w-7 h-7 rounded-full bg-[#141B38] border border-white/10 flex items-center justify-center text-[10px] font-semibold text-[#F8FAFC]">
                                            {(activeFriend?.displayName || 'F').charAt(0).toUpperCase()}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {isMe && !isPending && (
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() => handleDeleteChatMessage(msg.id)}
                                        title="Delete message"
                                        aria-label="Delete message"
                                        className="p-1.5 rounded-lg text-[#A1A1B5] sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer disabled:opacity-40"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    <div
                                      className={`max-w-[78%] sm:max-w-[66%] px-3.5 py-2 text-[13.5px] leading-relaxed transition-opacity ${
                                        isPending ? 'opacity-70' : 'opacity-100'
                                      } ${
                                        isMe
                                          ? `bg-gradient-to-r from-[#9146FF] to-[#397BFF] text-white rounded-2xl ${
                                              sameAsNext ? '' : 'rounded-br-sm'
                                            }`
                                          : `bg-[#141B38] text-[#F8FAFC] rounded-2xl ${
                                              sameAsNext ? '' : 'rounded-bl-sm'
                                            }`
                                      }`}
                                    >
                                      <p className="break-words whitespace-pre-wrap">{msg.text}</p>
                                      <div
                                        className={`mt-0.5 flex items-center justify-end gap-1 text-[10px] ${
                                          isMe ? 'text-violet-100/80' : 'text-[#A1A1B5]'
                                        }`}
                                      >
                                        {isPending ? <span>Sending...</span> : <span>{timeLabel}</span>}
                                      </div>
                                    </div>
                                  </motion.div>
                                </div>
                              );
                            })}
                          </AnimatePresence>
                        )}
                        <div ref={chatEndRef} />
                      </div>
                    </div>

                    {/* Composer */}
                    <form
                      onSubmit={handleSendChatMessage}
                      className="px-4 py-3 border-t border-white/[0.07] bg-[#0F142B] flex items-center gap-2 shrink-0"
                    >
                      <input
                        type="text"
                        disabled={!activeRoom}
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        placeholder={
                          activeRoom
                            ? `Message ${activeFriend?.displayName || 'friend'}...`
                            : 'Select a friend to message...'
                        }
                        className="flex-1 h-10 px-3.5 rounded-lg bg-[#141B38] border border-white/[0.08] text-sm text-white placeholder-[#A1A1B5]/70 focus:outline-none focus:border-[#9146FF] disabled:opacity-50 transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!activeRoom || !messageText.trim()}
                        className="h-10 px-4 rounded-lg bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0 transition-colors"
                        aria-label="Send message"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Send</span>
                      </button>
                    </form>
                  </div>
                </motion.div>
              )}

              {/* Analytics view */}
              {activeView === 'analytics' && (
                <motion.div
                  key="analytics"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  className="space-y-8"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-6">
                    <div className="glass-panel p-5 rounded-2xl border border-white/10 text-center">
                      <p className="text-3xl font-extrabold text-primary">
                        {analytics?.goalStats.successRate ?? 0}%
                      </p>
                      <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider mt-1">
                        Goal Completion Rate
                      </p>
                    </div>
                    <div className="glass-panel p-5 rounded-2xl border border-white/10 text-center">
                      <p className="text-3xl font-extrabold text-emerald-400">
                        {analytics?.habitStats.longestStreak ?? 0} Days
                      </p>
                      <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider mt-1">
                        Longest Habit Streak
                      </p>
                    </div>
                    <div className="glass-panel p-5 rounded-2xl border border-white/10 text-center">
                      <p className="text-3xl font-extrabold text-[#C4B5FD]">
                        {analytics?.habitStats.consistency ?? 0}%
                      </p>
                      <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider mt-1">
                        Habit Consistency (30d)
                      </p>
                    </div>
                    <div className="glass-panel p-5 rounded-2xl border border-white/10 text-center flex flex-col justify-center items-center">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground mb-1">
                        Burnout Risk Index
                      </span>
                      <span className={`text-xs px-2.5 py-0.5 rounded-full ${burnoutColor} font-bold uppercase`}>
                        {analytics?.burnoutRisk ?? 'Low'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    <div className="lg:col-span-2 glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                        Daily Completion Heatmap (Past 28 Days)
                      </h3>
                      <div className="grid grid-cols-7 gap-2 p-4 bg-black/15 rounded-xl border border-white/5 justify-items-center">
                        {heatmapEntries.map((day) => {
                          let color = 'bg-white/5';
                          if (day.completions === 1) color = 'bg-primary/25 border-primary/20';
                          else if (day.completions === 2) color = 'bg-primary/50 border-primary/40';
                          else if (day.completions >= 3) color = 'bg-primary border-primary/60';

                          return (
                            <div
                              key={day.dateStr}
                              className={`w-10 h-10 rounded-lg border ${color} transition-all cursor-pointer hover:ring-2 hover:ring-white/40 flex flex-col items-center justify-center`}
                              title={`${day.displayDate}: ${day.completions} completion(s)`}
                            >
                              <span className="text-[8px] text-white/35 font-bold uppercase">
                                {day.displayDate.split(' ')[0]}
                              </span>
                              <span className="text-[11px] font-extrabold text-white">
                                {day.displayDate.split(' ')[1]}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground max-w-xs mx-auto">
                        <span>Less Active</span>
                        <div className="flex gap-1.5">
                          <div className="w-3.5 h-3.5 rounded bg-white/5 border border-white/5" />
                          <div className="w-3.5 h-3.5 rounded bg-primary/25 border border-primary/20" />
                          <div className="w-3.5 h-3.5 rounded bg-primary/50 border border-primary/40" />
                          <div className="w-3.5 h-3.5 rounded bg-primary border border-primary/60" />
                        </div>
                        <span>Highly Productive</span>
                      </div>
                    </div>

                    <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4 flex flex-col justify-between">
                      <div className="space-y-4">
                        <div className="flex items-center gap-2">
                          <Brain className="w-5 h-5 text-primary" />
                          <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                            AI Planning Report
                          </h3>
                        </div>
                        <div className="p-4 rounded-2xl bg-white/5 border border-white/5 space-y-3">
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-muted-foreground">Total Tasks Logged</span>
                            <span className="font-bold text-white">{analytics?.goalStats.total ?? 0}</span>
                          </div>
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-muted-foreground">Completed Tasks</span>
                            <span className="font-bold text-emerald-400">
                              {analytics?.goalStats.completed ?? 0}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-muted-foreground">Missed / Overdue Tasks</span>
                            <span className="font-bold text-red-400">
                              {analytics?.goalStats.missed ?? 0}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-muted-foreground">Productivity Score</span>
                            <span className="font-bold text-primary">
                              {analytics?.productivityScore ?? 0}%
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed pt-2">
                          {analytics?.prediction.message ||
                            'Create and complete goals to generate your productivity forecast.'}
                        </p>
                      </div>

                      <div className="border-t border-white/5 pt-4 text-[10px] text-muted-foreground flex justify-between items-center">
                        <button
                          onClick={fetchAnalytics}
                          className="text-primary hover:underline font-semibold flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" /> Refresh
                        </button>
                        <span className="flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-primary animate-pulse" /> Live Backend Metrics
                        </span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* AI Assistant Chat */}
              {activeView === 'ai' && (
                <motion.div
                  key="ai"
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  className="grid grid-cols-1 lg:grid-cols-3 gap-8 min-h-[500px]"
                >
                  <div className="lg:col-span-2 glass-panel p-6 rounded-3xl border border-white/10 flex flex-col justify-between">
                    <div className="space-y-4 flex-1 overflow-y-auto max-h-[380px] pr-2">
                      {aiMessages.map((msg, index) => (
                        <div
                          key={index}
                          className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] p-3.5 rounded-2xl text-xs flex gap-3 whitespace-pre-wrap ${
                              msg.sender === 'user'
                                ? 'bg-primary text-primary-foreground rounded-tr-none'
                                : 'bg-white/5 border border-white/10 text-white rounded-tl-none'
                            }`}
                          >
                            {msg.sender === 'ai' && <Brain className="w-4 h-4 text-primary shrink-0 mt-0.5" />}
                            <p>{msg.text}</p>
                          </div>
                        </div>
                      ))}
                      {isSendingAi && (
                        <div className="flex justify-start">
                          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-xs text-muted-foreground flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 text-primary" /> Thinking...
                          </div>
                        </div>
                      )}
                    </div>

                    <form
                      onSubmit={handleSendAiMessage}
                      className="flex gap-2 border-t border-white/5 pt-4 mt-4"
                    >
                      <input
                        type="text"
                        value={aiChatText}
                        disabled={isSendingAi}
                        onChange={(e) => setAiChatText(e.target.value)}
                        placeholder="Ask about your schedule, burnout risk, or habit streaks..."
                        className="flex-1 h-10 px-4 rounded-xl bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-[#9146FF] text-white disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={isSendingAi || !aiChatText.trim()}
                        className="px-4 h-10 bg-primary text-white rounded-xl flex items-center justify-center hover:opacity-95 transition-opacity disabled:opacity-50"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>

                  <div className="space-y-6">
                    <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
                      <div className="flex items-center gap-2 text-white font-bold text-sm">
                        <Sparkles className="w-4 h-4 text-primary" />
                        <h3>Momentum Optimizer</h3>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Analyze your backend goals, priorities, and estimated durations to generate an optimized daily sequence.
                      </p>
                      <button
                        onClick={handleOptimizeSchedule}
                        disabled={isOptimizing}
                        className="w-full h-10 bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity shadow-md disabled:opacity-50"
                      >
                        {isOptimizing ? (
                          <>
                            <Loader2 className="w-4 h-4" />
                            Calculating schedule...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            Optimize My Schedule
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>
      </main>

      {/* Edit Goal Modal Overlay */}
      <AnimatePresence>
        {editingGoal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-panel w-full max-w-md p-6 rounded-3xl border border-white/15 space-y-4 shadow-2xl"
            >
              <h3 className="text-lg font-bold text-white">Modify Task</h3>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                    Title
                  </label>
                  <input
                    type="text"
                    value={editingGoal.title}
                    onChange={(e) => setEditingGoal({ ...editingGoal, title: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                    placeholder="Task title"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                    Description
                  </label>
                  <input
                    type="text"
                    value={editingGoal.description || ''}
                    onChange={(e) => setEditingGoal({ ...editingGoal, description: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                    placeholder="Brief description"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Planning Date
                    </label>
                    <input
                      type="date"
                      min={todayKey}
                      value={
                        editingGoal.startAt && !Number.isNaN(new Date(editingGoal.startAt).getTime())
                          ? toLocalDateKey(new Date(editingGoal.startAt))
                          : todayKey
                      }
                      onChange={(e) => {
                        if (!/^\d{4}-\d{2}-\d{2}$/.test(e.target.value) || e.target.value < todayKey) return;
                        const oldDt = editingGoal.startAt ? new Date(editingGoal.startAt) : new Date();
                        const nextDt = parseDateKeyLocal(e.target.value);
                        nextDt.setHours(
                          Number.isNaN(oldDt.getTime()) ? 9 : oldDt.getHours(),
                          Number.isNaN(oldDt.getTime()) ? 0 : oldDt.getMinutes(),
                          0,
                          0,
                        );
                        setEditingGoal({ ...editingGoal, startAt: nextDt.toISOString() });
                      }}
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Status
                    </label>
                    <select
                      value={editingGoal.status}
                      onChange={(e) =>
                        setEditingGoal({ ...editingGoal, status: e.target.value as any })
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                    >
                      <option value="TODO" className="bg-[#0C1024]">TODO</option>
                      <option value="IN_PROGRESS" className="bg-[#0C1024]">IN_PROGRESS</option>
                      <option value="COMPLETED" className="bg-[#0C1024]">COMPLETED</option>
                      <option value="MISSED" className="bg-[#0C1024]">MISSED</option>
                      <option value="ARCHIVED" className="bg-[#0C1024]">ARCHIVED</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Priority
                    </label>
                    <select
                      value={editingGoal.priority}
                      onChange={(e) =>
                        setEditingGoal({ ...editingGoal, priority: e.target.value as any })
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                    >
                      <option value="LOW" className="bg-[#0C1024]">LOW</option>
                      <option value="MEDIUM" className="bg-[#0C1024]">MEDIUM</option>
                      <option value="HIGH" className="bg-[#0C1024]">HIGH</option>
                      <option value="URGENT" className="bg-[#0C1024]">URGENT</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Minutes
                    </label>
                    <input
                      type="number"
                      value={editingGoal.estimatedTime || 30}
                      onChange={(e) =>
                        setEditingGoal({ ...editingGoal, estimatedTime: Number(e.target.value) })
                      }
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                    />
                  </div>
                </div>
              </div>
              <div className="flex gap-3 justify-end pt-2">
                <button
                  onClick={() => setEditingGoal(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm font-semibold transition-colors text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveEditedGoal}
                  disabled={isSavingGoal}
                  className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {isSavingGoal ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create Habit Modal */}
      <AnimatePresence>
        {isAddingHabit && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-panel w-full max-w-sm p-6 rounded-3xl border border-white/15 space-y-4 shadow-2xl"
            >
              <h3 className="text-lg font-bold text-white">Create New Habit</h3>
              <div className="space-y-1">
                <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                  Habit Name
                </label>
                <input
                  type="text"
                  value={newHabitName}
                  onChange={(e) => setNewHabitName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                  placeholder="e.g. Drink 3L Water"
                />
              </div>
              <div className="flex gap-3 justify-end pt-2">
                <button
                  onClick={() => {
                    setIsAddingHabit(false);
                    setNewHabitName('');
                  }}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm font-semibold transition-colors text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateHabit}
                  disabled={isSavingHabit}
                  className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {isSavingHabit ? 'Creating...' : 'Create Habit'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modify Habit Modal */}
      <AnimatePresence>
        {editingHabit && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-panel w-full max-w-sm p-6 rounded-3xl border border-white/15 space-y-4 shadow-2xl"
            >
              <h3 className="text-lg font-bold text-white">Modify Habit</h3>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                    Habit Name
                  </label>
                  <input
                    type="text"
                    value={editingHabit.name}
                    onChange={(e) => setEditingHabit({ ...editingHabit, name: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4 pt-1 text-xs text-muted-foreground">
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span className="block text-[9px] uppercase">Current Streak</span>
                    <span className="text-sm font-bold text-white">{editingHabit.currentStreak} days</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span className="block text-[9px] uppercase">Longest Streak</span>
                    <span className="text-sm font-bold text-emerald-400">
                      {editingHabit.longestStreak} days
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex gap-3 justify-end pt-2">
                <button
                  onClick={() => setEditingHabit(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm font-semibold transition-colors text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveEditedHabit}
                  disabled={isSavingHabit}
                  className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {isSavingHabit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Profile Settings Modal Overlay */}
      <AnimatePresence>
        {isProfileModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass-panel w-full max-w-md p-6 rounded-3xl border border-white/15 space-y-4 shadow-2xl"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <h3 className="text-base font-bold text-white">Profile Settings</h3>
                <button
                  onClick={() => setIsProfileModalOpen(false)}
                  className="text-xs text-muted-foreground hover:text-white transition-colors"
                >
                  Close
                </button>
              </div>

              <div className="flex border-b border-white/5 gap-4">
                <button
                  onClick={() => setActiveProfileTab('details')}
                  className={`pb-2 text-xs font-bold transition-all relative ${
                    activeProfileTab === 'details'
                      ? 'text-primary'
                      : 'text-muted-foreground hover:text-white'
                  }`}
                >
                  Edit Profile
                  {activeProfileTab === 'details' && (
                    <motion.div
                      layoutId="profileTabLine"
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary"
                    />
                  )}
                </button>
                <button
                  onClick={() => setActiveProfileTab('security')}
                  className={`pb-2 text-xs font-bold transition-all relative ${
                    activeProfileTab === 'security'
                      ? 'text-primary'
                      : 'text-muted-foreground hover:text-white'
                  }`}
                >
                  Account Security
                  {activeProfileTab === 'security' && (
                    <motion.div
                      layoutId="profileTabLine"
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary"
                    />
                  )}
                </button>
              </div>

              {activeProfileTab === 'details' ? (
                <div className="space-y-4 py-2">
                  <div className="flex flex-col items-center gap-2">
                    <div className="relative group cursor-pointer w-20 h-20 rounded-full border border-white/10 overflow-hidden bg-white/5 flex items-center justify-center">
                      {profilePic ? (
                        <img src={profilePic} alt="Avatar" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-2xl font-bold text-white uppercase">
                          {(profileDisplayName || profileName || 'U').charAt(0)}
                        </span>
                      )}
                      <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-[10px] text-white font-bold transition-opacity cursor-pointer">
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              const compressed = await resizeAvatarImage(file);
                              setProfileFeedback(null);
                              setProfilePic(compressed);
                            } catch (err: any) {
                              setProfileFeedback({
                                text: err?.message || 'Failed to process selected image.',
                                type: 'error',
                              });
                            }
                          }}
                        />
                      </label>
                    </div>
                    {profilePic && (
                      <button
                        onClick={() => setProfilePic(null)}
                        className="text-[10px] text-red-400 hover:underline"
                      >
                        Remove Photo
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={profileDisplayName}
                      onChange={(e) => setProfileDisplayName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                      placeholder="e.g. Saurabh Chakarvarti"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Username
                    </label>
                    <input
                      type="text"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                      placeholder="e.g. saurabh_c"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Bio
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={profileBio}
                      onChange={(e) => setProfileBio(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                      placeholder="Short status or focus bio"
                    />
                  </div>

                  {profileFeedback && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-bold text-center ${
                        profileFeedback.type === 'success'
                          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                          : 'bg-red-500/10 border-red-500/20 text-red-400'
                      }`}
                    >
                      {profileFeedback.text}
                    </div>
                  )}

                  <button
                    onClick={handleSaveProfile}
                    disabled={isSavingProfile}
                    className="w-full h-10 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary/90 transition-colors mt-2 disabled:opacity-50"
                  >
                    {isSavingProfile ? 'Saving...' : 'Save & Apply Settings'}
                  </button>
                </div>
              ) : (
                <div className="space-y-3 py-2">
                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Current Password
                    </label>
                    <input
                      type="password"
                      value={oldPassword}
                      onChange={(e) => setOldPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                      placeholder="••••••••"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      New Password
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                      placeholder="Minimum 8 characters"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                      Confirm New Password
                    </label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#9146FF] text-white"
                      placeholder="••••••••"
                    />
                  </div>

                  {securityMessage && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-bold text-center ${
                        securityMessage.type === 'success'
                          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                          : 'bg-red-500/10 border-red-500/20 text-red-400'
                      }`}
                    >
                      {securityMessage.text}
                    </div>
                  )}

                  <button
                    onClick={handleChangePassword}
                    disabled={isChangingPassword}
                    className="w-full h-10 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary/90 transition-colors mt-4 disabled:opacity-50"
                  >
                    {isChangingPassword ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Loader2({ className }: { className?: string }) {
  return (
    <svg
      className={`animate-spin ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}
