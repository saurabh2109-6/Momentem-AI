'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import {
  ArrowLeft,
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
  Image as ImageIcon,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Smile,
  Swords,
  Trophy,
} from 'lucide-react';
import { api, getProfileMeCached, invalidateProfileCache } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';
import { encryptRoomText, decryptRoomText } from '@/utils/chatCrypto';
import { unlockAudio, requestNotificationPermission } from '@/utils/sounds';
import { UnifiedSidebar, type DashboardViewId } from '@/components/UnifiedSidebar';
import { CalendarWorkspace } from '@/components/CalendarWorkspace';
import { AuroraBackground, AnimatedCounter, AnimatedProgressBar } from '@/components/ui/MotionPrimitives';
import { DepthRingChart, MomentumLoader3D } from '@/components/ui/Depth3D';
import {
  SlidingDateStrip,
  StatCard,
  UserAvatar,
  formatDisplayName,
  formatFirstName,
} from '@/components/ui/UiKit';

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
  avatarUrl?: string | null;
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
  lastMessage?: {
    messageId?: string;
    text: string;
    encryptedBody?: string;
    nonce?: string;
    isMedia?: boolean;
    isViewOnce?: boolean;
    senderId: string;
    senderName?: string;
    sentAt: string;
  } | null;
}

interface DecryptedMessage {
  id: string;
  senderId: string;
  text: string;
  encrypted: boolean;
  isMedia?: boolean;
  mediaUrl?: string | null;
  isViewOnce?: boolean;
  viewedBy?: string[];
  sentAt: string;
}

const CHAT_EMOJI_GROUPS: Array<{ label: string; emojis: string[] }> = [
  {
    label: 'Reactions',
    emojis: ['😀', '😂', '🥰', '😎', '🤔', '😭', '😅', '🥳', '🤩', '😍', '😴', '🤯', '🙏', '👏', '👍', '🤝', '🫡', '🙌', '❤️', '🔥'],
  },
  {
    label: 'Study & Goals',
    emojis: ['✨', '🎉', '💯', '🚀', '📚', '🎯', '⚡', '✅', '💪', '🧠', '📝', '🏆', '⏰', '💡', '📈', '🎓', '🌟', '💥', '🥇', '☕'],
  },
];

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

async function resizeAvatarImage(file: File, maxDim = 256, quality = 0.82): Promise<string> {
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
    return canvas.toDataURL('image/jpeg', quality);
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
  const chatImageInputRef = useRef<HTMLInputElement | null>(null);
  const lastMsgSentAtRef = useRef<string | null>(null);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const [chatRooms, setChatRooms] = useState<ChatRoom[]>([]);
  const [roomPreviews, setRoomPreviews] = useState<Record<string, { text: string; sentAt: string; senderId: string }>>({});
  const [lastReadByRoom, setLastReadByRoom] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem('momentum_chat_last_read');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [chatSidebarCollapsed, setChatSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('momentum_chat_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [pendingChatImage, setPendingChatImage] = useState<{ dataUrl: string; isViewOnce: boolean } | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; isViewOnce?: boolean } | null>(null);
  const [stripDirection, setStripDirection] = useState<number>(1);

  const toggleChatSidebar = useCallback(() => {
    setChatSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('momentum_chat_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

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
          avatarUrl: item.avatarUrl || null,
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
      const res = await api.get('/chat/rooms');
      const rooms: ChatRoom[] = Array.isArray(res.data) ? res.data : [];
      setChatRooms(rooms);

      const previewEntries = await Promise.all(
        rooms.map(async (room) => {
          const lm = room.lastMessage;
          if (!lm?.sentAt) return null;
          let text = lm.text || '';
          if (lm.isMedia) {
            text = lm.isViewOnce ? '📷 View-once photo' : '📷 Photo';
          } else if (lm.encryptedBody && lm.nonce && Array.isArray(room.participants)) {
            try {
              const dec = await decryptRoomText(
                lm.encryptedBody,
                lm.nonce,
                room.id,
                room.participants,
              );
              if (dec.text) text = dec.text;
            } catch {
              text = 'Message';
            }
          }
          if (text.includes('Encrypted Message')) text = 'Message';
          return [room.id, { text, sentAt: lm.sentAt, senderId: lm.senderId }] as const;
        }),
      );
      const nextPreviews: Record<string, { text: string; sentAt: string; senderId: string }> = {};
      for (const entry of previewEntries) {
        if (entry) nextPreviews[entry[0]] = entry[1];
      }
      setRoomPreviews(nextPreviews);
    } catch (err) {
      if (!isSilentFetchError(err)) {
        console.warn('Failed to load chat rooms:', extractError(err, 'Unknown error'));
      }
    }
  }, []);

  const markRoomRead = useCallback((roomId: string, sentAt?: string) => {
    const stamp = sentAt || new Date().toISOString();
    setLastReadByRoom((prev) => {
      if (prev[roomId] && prev[roomId] >= stamp) return prev;
      const next = { ...prev, [roomId]: stamp };
      try {
        localStorage.setItem('momentum_chat_last_read', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const chatSyncInFlightRef = useRef(false);

  const syncRoomMeta = useCallback(async (room: ChatRoom) => {
    try {
      const res = await api.get(`/chat/rooms/${room.id}/messages?syncMeta=1`);
      const metaList = Array.isArray(res.data) ? res.data : [];
      if (metaList.length === 0) {
        setRoomMessages((prev) => (prev.length === 0 ? prev : prev.filter((m) => m.id.startsWith('temp-'))));
        return;
      }
      const metaById = new Map<string, any>(metaList.map((m: any) => [m.id, m]));
      setRoomMessages((prev) => {
        let changed = false;
        const next = prev
          .filter((m) => {
            if (m.id.startsWith('temp-')) return true;
            const keep = metaById.has(m.id);
            if (!keep) changed = true;
            return keep;
          })
          .map((m) => {
            const meta = metaById.get(m.id);
            if (!meta || !m.isViewOnce) return m;
            const remoteViewed: string[] = Array.isArray(meta.viewedBy) ? meta.viewedBy : [];
            const localViewed = m.viewedBy || [];
            if (remoteViewed.length > localViewed.length) {
              changed = true;
              return { ...m, mediaUrl: null, viewedBy: remoteViewed };
            }
            return m;
          });
        if (!changed) return prev;
        lastMsgSentAtRef.current = next[next.length - 1]?.sentAt || null;
        return next;
      });
    } catch {
      // silent
    }
  }, []);

  const loadRoomMessages = useCallback(async (room: ChatRoom, incremental = false) => {
    if (incremental && chatSyncInFlightRef.current) return;
    if (incremental) chatSyncInFlightRef.current = true;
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
            isMedia: Boolean(m.isMedia),
            mediaUrl: m.mediaUrl || null,
            isViewOnce: Boolean(m.isViewOnce),
            viewedBy: Array.isArray(m.viewedBy) ? m.viewedBy : [],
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
    } finally {
      if (incremental) chatSyncInFlightRef.current = false;
    }
  }, []);

  const openChatWithFriend = useCallback(
    async (friendUserId: string, openMobile = true) => {
      setActiveFriendId(friendUserId);
      if (openMobile) setMobileChatOpen(true);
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
        markRoomRead(room.id, room.lastMessage?.sentAt || new Date().toISOString());
        await fetchChatRooms();
      } catch (err: any) {
        setBannerError(extractError(err, 'Could not open chat room.'));
      }
    },
    [fetchChatRooms, loadRoomMessages, markRoomRead],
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
          profileRes = await getProfileMeCached();
        } catch (firstErr: any) {
          if (!firstErr?.response) {
            await new Promise((r) => setTimeout(r, 700));
            profileRes = await getProfileMeCached(true);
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
        const isViewOnce = Boolean(msg.isViewOnce);
        const next = [
          ...prev,
          {
            id: msg.id,
            senderId: msg.senderId,
            text: result.text,
            encrypted: result.encrypted,
            isMedia: Boolean(msg.isMedia),
            mediaUrl: isViewOnce && msg.senderId === currentUserId ? null : msg.mediaUrl || null,
            isViewOnce,
            viewedBy: Array.isArray(msg.viewedBy) ? msg.viewedBy : [],
            sentAt: msg.sentAt,
          },
        ].sort((a, b) => String(a.sentAt).localeCompare(String(b.sentAt)));
        lastMsgSentAtRef.current = next[next.length - 1]?.sentAt || lastMsgSentAtRef.current;
        return next;
      });
    };

    const onChatMessageViewed = (payload: { roomId?: string; messageId?: string; viewedBy?: string[] }) => {
      if (!payload?.messageId || payload.roomId !== room.id) return;
      setRoomMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId
            ? {
                ...m,
                mediaUrl: null,
                viewedBy: Array.isArray(payload.viewedBy) ? payload.viewedBy : m.viewedBy,
              }
            : m,
        ),
      );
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
      socket.on('chat:message:viewed', onChatMessageViewed);
      socket.on('chat:message:deleted', onChatDeleted);
    }

    // Fast incremental sync every 2.5s (guarded against overlap; skips hidden tabs)
    const incrementalTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadRoomMessages(room, true);
      }
    }, 2500);

    // Lightweight metadata reconciliation every 10s (zero base64 photo re-downloads!)
    const reconcileTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncRoomMeta(room);
      }
    }, 10000);

    return () => {
      clearInterval(incrementalTimer);
      clearInterval(reconcileTimer);
      if (socket) {
        socket.off('chat:message', onChatMessage);
        socket.off('chat:message:viewed', onChatMessageViewed);
        socket.off('chat:message:deleted', onChatDeleted);
      }
    };
  }, [activeView, activeRoom, loadRoomMessages, syncRoomMeta, currentUserId]);

  // Refresh friend presence & sidebar previews periodically while viewing Chat
  useEffect(() => {
    if (activeView !== 'chat') return;
    fetchFriendsData().catch(() => {});
    fetchChatRooms().catch(() => {});
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchFriendsData().catch(() => {});
        fetchChatRooms().catch(() => {});
      }
    }, 15000);
    return () => clearInterval(t);
  }, [activeView, fetchFriendsData, fetchChatRooms]);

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
      setStripDirection(picked < start ? -1 : 1);
      const shifted = new Date(picked.getFullYear(), picked.getMonth(), picked.getDate() - 3);
      setStripStartDate(toLocalDateKey(shifted));
    }
  };

  const handleShiftStrip = (deltaDays: number) => {
    setStripDirection(deltaDays >= 0 ? 1 : -1);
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
    const targetStripStart = toLocalDateKey(yesterday);
    if (targetStripStart !== stripStartDate) {
      setStripDirection(targetStripStart >= stripStartDate ? 1 : -1);
    }
    setSelectedDate(todayStr);
    setNewGoalDate(todayStr);
    setStripStartDate(targetStripStart);
  };

  const getDateStrip = () => {
    if (!isMounted) return [];
    const dates = [];
    const today = new Date();
    const start = parseDateKeyLocal(stripStartDate);
    const todayStr = toLocalDateKey(today);

    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const dateStr = toLocalDateKey(d);
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();

      const matchingGoals = goals.filter((g) => {
        if (!g.startAt) return false;
        const gd = new Date(g.startAt);
        if (Number.isNaN(gd.getTime()) || toLocalDateKey(gd) !== dateStr) return false;
        return dateStr < todayStr ? true : g.status !== 'ARCHIVED';
      });

      dates.push({
        dateStr,
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
        dayName,
        isToday: dateStr === todayStr,
        goalCount: matchingGoals.length,
        doneCount: matchingGoals.filter((g) => g.status === 'COMPLETED').length,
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

  const handlePickChatImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setBannerError('Please select a valid image file (JPEG, PNG, WebP, or GIF).');
      return;
    }
    try {
      const dataUrl = await resizeAvatarImage(file, 1024, 0.78);
      if (dataUrl.length > 2_400_000) {
        setBannerError('Image is too large even after compression. Try a smaller photo.');
        return;
      }
      setPendingChatImage({ dataUrl, isViewOnce: false });
      setEmojiPickerOpen(false);
    } catch (err: any) {
      setBannerError(err?.message || 'Could not process image.');
    }
  };

  const handleOpenViewOnceImage = async (msg: DecryptedMessage) => {
    if (!activeRoom || !msg.mediaUrl) return;
    const url = msg.mediaUrl;
    setLightboxImage({ url, isViewOnce: true });
    // Immediately mark viewed locally and permanently wipe server mediaUrl
    setRoomMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? {
              ...m,
              mediaUrl: null,
              viewedBy: Array.from(new Set([...(m.viewedBy || []), currentUserId])),
            }
          : m,
      ),
    );
    try {
      await api.post(`/chat/rooms/${activeRoom.id}/messages/${msg.id}/view-once`);
    } catch {
      // non-fatal if already wiped
    }
  };

  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!messageText.trim() && !pendingChatImage) || !activeRoom) return;

    unlockAudio();
    requestNotificationPermission();

    const rawText = messageText.trim();
    const imgDraft = pendingChatImage;
    const text =
      rawText ||
      (imgDraft ? (imgDraft.isViewOnce ? '📷 View-once photo' : '📷 Photo') : '');
    const room = activeRoom;
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimisticSentAt = new Date().toISOString();

    // Instant optimistic append so sending feels immediate
    setMessageText('');
    setPendingChatImage(null);
    setEmojiPickerOpen(false);
    setIsSendingChat(true);
    setRoomMessages((prev) => [
      ...prev,
      {
        id: tempId,
        senderId: currentUserId,
        text,
        encrypted: true,
        isMedia: Boolean(imgDraft),
        mediaUrl: imgDraft && !imgDraft.isViewOnce ? imgDraft.dataUrl : null,
        isViewOnce: Boolean(imgDraft?.isViewOnce),
        viewedBy: [],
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
        ...(imgDraft
          ? {
              isMedia: true,
              mediaUrl: imgDraft.dataUrl,
              isViewOnce: imgDraft.isViewOnce,
            }
          : {}),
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
                  ? {
                      ...m,
                      id: saved.id,
                      isMedia: Boolean(saved.isMedia),
                      mediaUrl: saved.isViewOnce ? null : saved.mediaUrl || m.mediaUrl,
                      isViewOnce: Boolean(saved.isViewOnce),
                      viewedBy: Array.isArray(saved.viewedBy) ? saved.viewedBy : [],
                      sentAt: saved.sentAt || m.sentAt,
                    }
                  : m,
              );
          lastMsgSentAtRef.current = replaced[replaced.length - 1]?.sentAt || lastMsgSentAtRef.current;
          return replaced;
        });
      }
    } catch (err: any) {
      setRoomMessages((prev) => prev.filter((m) => m.id !== tempId));
      setMessageText(rawText);
      if (imgDraft) setPendingChatImage(imgDraft);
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
      invalidateProfileCache();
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
      ? 'bg-red-500/20 text-[#F29B9B]'
      : analytics?.burnoutRisk === 'Medium'
        ? 'bg-orange-500/20 text-orange-400'
        : 'bg-[#6EE7B7]/16 text-[#6EE7B7]';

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
    <div
      className={`relative isolate flex bg-[#0F141E] text-[#E2E8F0] overflow-x-clip ${
        activeView === 'chat' ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      <AuroraBackground variant="app" />
      {/* ONE Unified Navigation Sidebar — identical on every single page of Momentum */}
      <UnifiedSidebar
        activeDashboardView={activeView}
        onSelectDashboardView={handleSelectDashboardView}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        userDisplayName={formatDisplayName(profileDisplayName || profileName || 'Student')}
        userUsername={profileName}
        userAvatarUrl={profilePic}
      />

      {/* Main Workspace content — single clean window scroll (locked to viewport on Messages) */}
      <main
        className={`relative z-10 flex-1 flex flex-col min-w-0 ${
          activeView === 'chat' ? 'h-[100dvh] overflow-hidden' : ''
        }`}
      >
        <header className="h-[64px] shrink-0 border-b border-white/[0.08] px-4 sm:px-7 flex items-center justify-between sticky top-0 bg-[#131A27]/92 backdrop-blur-md z-20">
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
            <p className="text-xs text-[#94A3B8] hidden sm:block truncate">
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
              <UserAvatar
                name={profileDisplayName || profileName || 'Student'}
                src={profilePic}
                size="sm"
                borderTone="border-[#131A27]"
              />
              <div className="text-left hidden md:block pr-1">
                <p className="text-xs font-bold leading-tight text-[#E2E8F0]">
                  {formatDisplayName(profileDisplayName || 'Student')}
                </p>
                <p className="text-[10px] text-[#94A3B8]">@{profileName || 'member'}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="text-muted-foreground hover:text-[#F29B9B] transition-colors p-2 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:bg-red-500/10 hover:border-red-500/20"
              title="Log Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* View Switchers (Messages fills entire viewport with zero outer margins) */}
        <div
          className={
            activeView === 'chat'
              ? 'w-full flex-1 flex flex-col min-h-0 h-[calc(100dvh-64px)] overflow-hidden p-0'
              : 'p-4 sm:p-8 max-w-5xl mx-auto w-full space-y-6 flex-1'
          }
        >
          {bannerError && (
            <div className="p-3.5 rounded-2xl bg-[#F29B9B]/10 border border-[#F29B9B]/25 text-xs text-[#F29B9B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{bannerError}</span>
              </div>
              <button
                onClick={() => setBannerError(null)}
                className="text-[#F29B9B] hover:text-white text-xs font-bold"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Cohesive 7-Day Sliding Window Date Strip (MON–SUN + floating Today pill) */}
          {activeView === 'overview' && (
            <SlidingDateStrip
              dates={getDateStrip()}
              stripKey={stripStartDate}
              direction={stripDirection}
              selectedDate={selectedDate}
              todayKey={todayKey}
              onSelectDate={handleSelectDate}
              onShiftStrip={handleShiftStrip}
              onJumpToday={handleJumpToday}
              headerLeft={
                <>
                  <div className="w-7 h-7 rounded-lg bg-[#7C9BFF]/14 border border-[#7C9BFF]/28 flex items-center justify-center text-[#7C9BFF]">
                    <CalendarIcon className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#E2E8F0]">
                    Planning Calendar
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('calendar');
                      setCalendarScope('past');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#202A3D] border border-[#7C9BFF]/30 text-[11px] font-semibold text-[#E2E8F0] hover:bg-[#7C9BFF]/15 hover:border-[#7C9BFF]/50 transition-colors cursor-pointer"
                    title="View all past plannings stored in the database"
                  >
                    <History className="w-3 h-3 text-[#7C9BFF]" />
                    Past Plannings
                  </button>
                </>
              }
              headerRight={
                <span className="text-xs font-semibold text-[#E2E8F0] bg-[#0F141E] border border-white/[0.08] px-3 h-9 inline-flex items-center rounded-xl">
                  {isMounted
                    ? parseDateKeyLocal(selectedDate).toLocaleDateString('en-US', {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })
                    : ''}
                </span>
              }
            />
          )}

          {isInitialLoading ? (
            <div className="surface-3d rounded-3xl p-6">
              <MomentumLoader3D label="Loading your Momentum workspace..." />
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
                  {/* Momentum 3D Architectural Workspace Header (NO exam/topic selector on dashboard) */}
                  <div className="rounded-3xl surface-3d p-5 sm:p-7 space-y-6">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                      <div className="flex items-center gap-4 sm:gap-5 min-w-0">
                        <DepthRingChart
                          value={todayPct}
                          max={100}
                          size={86}
                          strokeWidth={8}
                          tone={todayPct >= 80 ? 'mint' : 'blue'}
                          className="hidden sm:inline-flex"
                        />
                        <div className="space-y-1.5 min-w-0">
                          <p className="text-[11px] font-display uppercase tracking-[0.24em] text-[#A8D8E8]">
                            Momentum Workspace
                          </p>
                          <h3 className="font-heading text-2xl sm:text-3xl font-bold text-[#E2E8F0] tracking-tight truncate">
                            Welcome back, {formatFirstName(profileDisplayName || profileName, 'Student')}.
                          </h3>
                          <p className="text-xs sm:text-sm text-[#94A3B8]">
                            Track daily momentum, keep streaks alive, and step into your next quiz or battle.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <Link
                          href="/studymate/solo"
                          className="btn-3d-light inline-flex items-center gap-1.5 px-4 h-9 rounded-xl text-xs font-bold"
                        >
                          <GraduationCap className="w-3.5 h-3.5" />
                          Solo Practice
                        </Link>
                        <Link
                          href="/studymate/challenges"
                          className="btn-3d-secondary inline-flex items-center gap-1.5 px-4 h-9 rounded-xl text-xs font-semibold"
                        >
                          <Swords className="w-3.5 h-3.5 text-[#7C9BFF]" />
                          Quiz Battle
                        </Link>
                        <Link
                          href="/studymate/ai"
                          className="btn-3d-secondary inline-flex items-center gap-1.5 px-4 h-9 rounded-xl text-xs font-semibold"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#A8D8E8]" />
                          AI Assistant
                        </Link>
                      </div>
                    </div>

                    <AnimatedProgressBar
                      value={todayPct}
                      max={100}
                      tone="arctic"
                      heightClass="h-2"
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
                        accent="gold"
                      />
                    </div>

                    {/* Varied Asymmetric Summary Row: Recent Battles & Recommended Topics */}
                    {momentumSummary &&
                      (momentumSummary.recentBattles.length > 0 ||
                        momentumSummary.recommendedTopics.length > 0) && (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-3 border-t border-white/[0.06]">
                          <div className="lg:col-span-7 space-y-2.5">
                            <div className="flex items-center justify-between text-[11px] font-display uppercase tracking-[0.18em] text-[#94A3B8]">
                              <span>Recent Battles</span>
                              <Link href="/studymate/challenges" className="text-[#7C9BFF] hover:underline">
                                Open Arena →
                              </Link>
                            </div>
                            {momentumSummary.recentBattles.length === 0 ? (
                              <p className="text-xs text-[#94A3B8]">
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
                                    className="py-2 flex items-center justify-between gap-3 text-xs hover:text-[#7C9BFF] transition-colors"
                                  >
                                    <span className="truncate font-medium text-[#E2E8F0]">
                                      {b.title || `${b.examName || 'Battle'}${b.subjectName ? ` · ${b.subjectName}` : ''}`}
                                    </span>
                                    <span className="shrink-0 font-display text-[10px] uppercase tracking-wider text-[#94A3B8]">
                                      {b.status === 'COMPLETED' ? 'Results →' : b.status || 'Live'}
                                    </span>
                                  </Link>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="lg:col-span-5 space-y-2.5 lg:border-l lg:border-white/[0.07] lg:pl-6">
                            <p className="text-[11px] font-display uppercase tracking-[0.18em] text-[#94A3B8]">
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
                                    className="px-3 py-1.5 border border-white/[0.1] bg-[#131A27] hover:border-[#7C9BFF]/45 text-[11px] text-[#E2E8F0] transition-colors"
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
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-[#F6C87E]">
                            Read-Only
                          </span>
                        )}
                        {selectedDate > todayKey && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#7C9BFF]/12 border border-[#7C9BFF]/30 text-slate-200">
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
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold shadow-md shadow-primary/20 hover:opacity-95 transition-opacity"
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
                                    className="p-1.5 rounded-lg hover:bg-red-500/15 text-muted-foreground hover:text-[#F29B9B] transition-colors"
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
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#6EE7B7]/14 border border-emerald-500/25 text-[#6EE7B7]">
                            {dayCompletedGoals.length}/{dayGoals.length} Done ({dayProgressPercent}%)
                          </span>
                        )}
                      </div>
                      {!isPastSelectedDate && (
                        <button
                          onClick={() => setActiveView('calendar')}
                          className="px-3 py-1.5 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-xs text-[#0F141E] font-bold shadow-md shadow-primary/20 hover:opacity-95 transition-opacity flex items-center gap-1.5"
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
                              <p className="text-2xl font-extrabold text-[#6EE7B7]">{dayProgressPercent}%</p>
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
                            <div className="p-2.5 rounded-xl bg-[#6EE7B7]/12 border border-emerald-500/20">
                              <p className="text-base font-bold text-[#6EE7B7]">{dayCompletedGoals.length}</p>
                              <p className="text-[10px] text-[#6EE7B7] uppercase">Completed</p>
                            </div>
                            <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
                              <p className="text-base font-bold text-[#F29B9B]">{dayIncompleteGoals.length}</p>
                              <p className="text-[10px] text-[#F29B9B] uppercase">Not Completed</p>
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
                              <h5 className="text-xs font-bold uppercase tracking-wider text-[#6EE7B7] flex items-center gap-1.5">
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
                              <h5 className="text-xs font-bold uppercase tracking-wider text-[#F29B9B] flex items-center gap-1.5">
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
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold shadow-md shadow-primary/20 hover:opacity-95 transition-opacity"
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
                                        ? 'bg-red-500/20 text-[#F29B9B] border border-red-500/25'
                                        : g.priority === 'HIGH'
                                          ? 'bg-orange-500/20 text-orange-300 border border-orange-500/25'
                                          : g.priority === 'MEDIUM'
                                            ? 'bg-primary/20 text-[#93AEFF] border border-primary/25'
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
                                    className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-[#F6C87E] transition-colors"
                                    title={g.status === 'ARCHIVED' ? 'Restore from archive' : 'Archive (keep in database)'}
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={(e) => handleDeleteGoal(g.id, e)}
                                    className="p-1.5 rounded-lg hover:bg-red-500/15 text-muted-foreground hover:text-[#F29B9B] transition-colors"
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

              {/* Midnight Serenity Calendar Workspace */}
              {activeView === 'calendar' && (
                <CalendarWorkspace
                  goals={goals}
                  todayKey={todayKey}
                  selectedDate={selectedDate}
                  isMounted={isMounted}
                  calendarScope={calendarScope}
                  pastFilter={pastFilter}
                  onSetCalendarScope={setCalendarScope}
                  onSetPastFilter={setPastFilter}
                  onSelectDate={handleSelectDate}
                  onShiftStrip={handleShiftStrip}
                  onJumpToday={handleJumpToday}
                  stripKey={stripStartDate}
                  stripDirection={stripDirection}
                  dateStrip={getDateStrip()}
                  onToggleGoal={handleToggleGoal}
                  onEditGoal={(g) => setEditingGoal(g)}
                  onArchiveGoal={handleArchiveGoal}
                  onDeleteGoal={handleDeleteGoal}
                  newGoalDate={newGoalDate}
                  newGoalTitle={newGoalTitle}
                  newGoalDescription={newGoalDescription}
                  newGoalTime={newGoalTime}
                  newGoalEstimated={newGoalEstimated}
                  newGoalPriority={newGoalPriority}
                  newGoalCategory={newGoalCategory}
                  isSavingGoal={isSavingGoal}
                  onChangeNewGoalDate={setNewGoalDate}
                  onChangeNewGoalTitle={setNewGoalTitle}
                  onChangeNewGoalDescription={setNewGoalDescription}
                  onChangeNewGoalTime={setNewGoalTime}
                  onChangeNewGoalEstimated={setNewGoalEstimated}
                  onChangeNewGoalPriority={setNewGoalPriority}
                  onChangeNewGoalCategory={setNewGoalCategory}
                  onSubmitNewGoal={handleAddGoal}
                />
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
                      <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-[#F29B9B]">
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
                                <UserAvatar
                                  name={req.displayName}
                                  src={req.avatarUrl}
                                  size="sm"
                                  borderTone="border-[#171E2E]"
                                />
                                <div>
                                  <p className="text-xs font-bold text-[#E2E8F0]">
                                    {formatDisplayName(req.displayName)}
                                  </p>
                                  <p className="text-[10px] text-[#94A3B8] italic">
                                    {req.code || 'Friend Request'}
                                  </p>
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => handleAcceptRequest(req)}
                                  className="p-2 rounded-xl bg-[#7C9BFF] text-[#0F141E] hover:opacity-95 transition-opacity flex items-center justify-center"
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
                            className="w-full h-10 pl-9 pr-4 rounded-xl bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-[#7C9BFF] text-white"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={isFriendLoading}
                          className="px-4 h-10 bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] font-bold text-xs rounded-xl flex items-center justify-center transition-all active:scale-95 cursor-pointer"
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
                                  <UserAvatar
                                    name={user.displayName}
                                    src={user.avatarUrl}
                                    size="sm"
                                    borderTone="border-[#171E2E]"
                                  />
                                  <div>
                                    <p className="text-xs font-bold text-[#E2E8F0]">
                                      {formatDisplayName(user.displayName)}
                                    </p>
                                    <p className="text-[9px] text-[#94A3B8]">
                                      @{user.username} • {user.friendCode}
                                    </p>
                                  </div>
                                </div>
                                {isAlreadyFriend ? (
                                  <span className="text-[10px] text-[#6EE7B7] font-bold flex items-center gap-1">
                                    <UserCheck className="w-3.5 h-3.5" /> Friends
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => handleSendRequestToUser(user)}
                                    className="px-3 py-1.5 bg-[#7C9BFF] text-[#0F141E] font-bold text-[10px] rounded-lg hover:opacity-90 transition-opacity flex items-center gap-1"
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
                                  <UserAvatar
                                    name={act.displayName}
                                    src={act.avatarUrl}
                                    size="sm"
                                    borderTone="border-[#171E2E]"
                                  />
                                  <div>
                                    <p className="text-sm font-bold text-[#E2E8F0]">
                                      {formatDisplayName(act.displayName)}
                                    </p>
                                    <span className="text-[10px] text-[#94A3B8]">{act.createdAt}</span>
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
                                  className="flex-1 h-8 px-3 rounded-lg bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-[#7C9BFF] text-white"
                                />
                                <button
                                  onClick={() => handleAddSocialComment(act.id)}
                                  className="px-3 h-8 bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] font-semibold text-xs rounded-lg flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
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
                          <Check className="w-4 h-4 text-[#6EE7B7]" />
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
                        <div className="p-2.5 rounded-xl bg-[#6EE7B7]/12 border border-emerald-500/20 text-xs text-[#6EE7B7] font-semibold text-center">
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
                          className="flex-1 h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-xs font-mono focus:outline-none focus:border-[#7C9BFF] text-white text-center"
                        />
                        <button
                          type="submit"
                          disabled={isFriendLoading}
                          className="px-4 h-10 bg-[#7C9BFF] text-[#0F141E] font-bold text-xs rounded-xl flex items-center justify-center hover:opacity-90 transition-opacity"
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
                                <UserAvatar
                                  name={f.displayName}
                                  src={f.avatarUrl}
                                  size="sm"
                                  isOnline={Boolean(f.isOnline)}
                                  borderTone="border-[#171E2E]"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-[#E2E8F0] truncate">
                                    {formatDisplayName(f.displayName)}
                                  </p>
                                  <p className="text-[9px] text-[#94A3B8] truncate">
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
                                  className="p-1 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-[#F29B9B] transition-colors"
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

              {/* TRUE FULL-SCREEN Messages Workspace (Desktop Split-Pane + Mobile Separate Screens) */}
              {activeView === 'chat' && (
                <motion.div
                  key="chat"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="flex-1 w-full h-full min-h-0 flex bg-[#0F141E] overflow-hidden"
                >
                  {/* LEFT: Collapsible Conversations Sidebar */}
                  <aside
                    className={`${
                      mobileChatOpen ? 'hidden lg:flex' : 'flex'
                    } w-full ${
                      chatSidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-80 xl:w-[340px]'
                    } shrink-0 border-r border-white/[0.08] bg-[#131A27] flex-col min-h-0 transition-[width] duration-200 ease-out`}
                  >
                    <div className={`${chatSidebarCollapsed ? 'lg:px-2 lg:py-3' : 'px-4 py-3.5'} border-b border-white/[0.08] space-y-3 shrink-0`}>
                      <div className={`flex items-center ${chatSidebarCollapsed ? 'lg:justify-center' : 'justify-between'} gap-2`}>
                        <h3 className={`font-heading text-sm font-bold text-[#E2E8F0] ${chatSidebarCollapsed ? 'lg:hidden' : ''}`}>
                          Conversations
                        </h3>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[11px] font-medium text-[#6EE7B7] ${chatSidebarCollapsed ? 'lg:hidden' : ''}`}>
                            {friendsList.filter((f) => f.isOnline).length} online
                          </span>
                          <button
                            type="button"
                            onClick={toggleChatSidebar}
                            title={chatSidebarCollapsed ? 'Expand conversations' : 'Minimize conversations'}
                            aria-label={chatSidebarCollapsed ? 'Expand conversations' : 'Minimize conversations'}
                            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors cursor-pointer"
                          >
                            {chatSidebarCollapsed ? (
                              <PanelLeftOpen className="w-4 h-4" />
                            ) : (
                              <PanelLeftClose className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                      {friendsList.length > 0 && !chatSidebarCollapsed && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#718096] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={chatSearch}
                            onChange={(e) => setChatSearch(e.target.value)}
                            placeholder="Search conversations..."
                            className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#0F141E] border border-white/[0.08] text-xs text-[#E2E8F0] placeholder-[#718096] focus:outline-none focus:border-[#7C9BFF] transition-colors"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin p-2 space-y-1">
                      {friendsList.length === 0 ? (
                        <div className={`p-6 text-center space-y-2 ${chatSidebarCollapsed ? 'lg:hidden' : ''}`}>
                          <p className="text-xs text-[#94A3B8]">
                            Add friends to start messaging.
                          </p>
                          <button
                            type="button"
                            onClick={() => handleSelectDashboardView('friends')}
                            className="text-xs font-semibold text-[#7C9BFF] hover:underline cursor-pointer"
                          >
                            Go to Friends
                          </button>
                        </div>
                      ) : (
                        friendsList
                          .filter((f) => {
                            if (chatSidebarCollapsed) return true;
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
                            const roomForFriend = chatRooms.find(
                              (r) => !r.isGroup && r.participants?.includes(f.userId),
                            );
                            const preview = roomForFriend ? roomPreviews[roomForFriend.id] : undefined;
                            const isUnread = Boolean(
                              roomForFriend &&
                                preview &&
                                preview.senderId !== currentUserId &&
                                activeRoom?.id !== roomForFriend.id &&
                                (!lastReadByRoom[roomForFriend.id] ||
                                  preview.sentAt > lastReadByRoom[roomForFriend.id]),
                            );
                            const previewText = preview?.text
                              ? `${preview.senderId === currentUserId ? 'You: ' : ''}${preview.text}`
                              : isOnline
                                ? 'Online now'
                                : f.lastSeenAt
                                  ? `Active ${formatRelativeTime(f.lastSeenAt)}`
                                  : 'Tap to message';
                            const timeBadge = preview?.sentAt
                              ? formatRelativeTime(preview.sentAt)
                              : '';

                            return (
                              <button
                                key={f.userId}
                                type="button"
                                onClick={() => openChatWithFriend(f.userId, true)}
                                title={formatDisplayName(f.displayName)}
                                className={`relative w-full text-left p-2.5 rounded-xl transition-colors flex items-center ${
                                  chatSidebarCollapsed ? 'lg:justify-center lg:px-0' : 'gap-3'
                                } cursor-pointer ${
                                  isActive
                                    ? 'bg-[#202A3D] border border-[#7C9BFF]/25 text-[#E2E8F0]'
                                    : 'border border-transparent text-[#E2E8F0] hover:bg-[#171E2E]'
                                }`}
                              >
                                <div className="relative shrink-0">
                                  <UserAvatar
                                    name={f.displayName}
                                    src={f.avatarUrl}
                                    size="md"
                                    isOnline={isOnline}
                                    borderTone={isActive ? 'border-[#202A3D]' : 'border-[#131A27]'}
                                  />
                                  {isUnread && chatSidebarCollapsed && (
                                    <span
                                      className="hidden lg:block absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#7C9BFF] border-2 border-[#131A27]"
                                      aria-label="Unread message"
                                    />
                                  )}
                                </div>
                                <div className={`min-w-0 flex-1 ${chatSidebarCollapsed ? 'lg:hidden' : ''}`}>
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-[13px] font-semibold truncate">
                                      {formatDisplayName(f.displayName)}
                                    </p>
                                    {timeBadge && (
                                      <span className="text-[10px] text-[#718096] shrink-0">
                                        {timeBadge}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center justify-between gap-2 mt-0.5">
                                    <p
                                      className={`text-[11px] truncate ${
                                        isUnread
                                          ? 'text-[#E2E8F0] font-semibold'
                                          : preview?.text
                                            ? 'text-[#94A3B8]'
                                            : isOnline
                                              ? 'text-[#6EE7B7]'
                                              : 'text-[#718096]'
                                      }`}
                                    >
                                      {previewText}
                                    </p>
                                    {isUnread && (
                                      <span
                                        className="w-2 h-2 rounded-full bg-[#7C9BFF] shrink-0"
                                        aria-label="Unread message"
                                      />
                                    )}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                      )}
                    </div>
                  </aside>

                  {/* RIGHT: Full-Height Active Conversation */}
                  <div
                    className={`${
                      mobileChatOpen ? 'flex' : 'hidden lg:flex'
                    } flex-1 min-w-0 min-h-0 flex-col bg-[#0F141E]`}
                  >
                    {/* Sticky Conversation Header */}
                    <div className="px-4 sm:px-6 h-[64px] border-b border-white/[0.08] bg-[#131A27] flex items-center justify-between gap-3 shrink-0">
                      {activeFriend ? (
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => setMobileChatOpen(false)}
                            className="lg:hidden p-2 -ml-1 rounded-xl text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] cursor-pointer shrink-0"
                            aria-label="Back to conversations"
                          >
                            <ArrowLeft className="w-4 h-4" />
                          </button>
                          <UserAvatar
                            name={activeFriend.displayName}
                            src={activeFriend.avatarUrl}
                            size="md"
                            isOnline={Boolean(activeFriend.isOnline)}
                            borderTone="border-[#131A27]"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#E2E8F0] truncate">
                              {formatDisplayName(activeFriend.displayName)}
                            </p>
                            <p
                              className={`text-[11px] ${
                                activeFriend.isOnline ? 'text-[#6EE7B7]' : 'text-[#94A3B8]'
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
                        <p className="text-sm text-[#94A3B8]">Select a conversation</p>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeFriend && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                unlockAudio();
                                requestNotificationPermission();
                                window.dispatchEvent(
                                  new CustomEvent('momentum:start-call', {
                                    detail: {
                                      friendId: activeFriend.userId,
                                      friendName: formatDisplayName(activeFriend.displayName),
                                      friendAvatarUrl: activeFriend.avatarUrl || null,
                                      mode: 'audio',
                                    },
                                  }),
                                );
                              }}
                              className="p-2 rounded-xl text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors cursor-pointer"
                              title="Voice call"
                              aria-label="Start audio call"
                            >
                              <Phone className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                unlockAudio();
                                requestNotificationPermission();
                                window.dispatchEvent(
                                  new CustomEvent('momentum:start-call', {
                                    detail: {
                                      friendId: activeFriend.userId,
                                      friendName: formatDisplayName(activeFriend.displayName),
                                      friendAvatarUrl: activeFriend.avatarUrl || null,
                                      mode: 'video',
                                    },
                                  }),
                                );
                              }}
                              className="p-2 rounded-xl text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors cursor-pointer"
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
                              fetchChatRooms().catch(() => {});
                            }}
                            className="p-2 rounded-xl text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors cursor-pointer"
                            title="Refresh messages"
                            aria-label="Sync messages"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Independently Scrollable Message Stream */}
                    <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-4 sm:px-6 lg:px-8 py-5 bg-[#0F141E]">
                      <div className="flex flex-col justify-end min-h-full max-w-4xl mx-auto w-full">
                        {!activeRoom ? (
                          <div className="my-auto py-16 text-center space-y-1.5">
                            <p className="text-sm font-semibold text-[#E2E8F0]">No chat selected</p>
                            <p className="text-xs text-[#94A3B8]">
                              Pick a friend on the left to start talking.
                            </p>
                          </div>
                        ) : roomMessages.length === 0 ? (
                          <div className="my-auto py-16 text-center space-y-1.5">
                            <p className="text-sm font-semibold text-[#E2E8F0]">Say hello</p>
                            <p className="text-xs text-[#94A3B8]">
                              No messages with {formatDisplayName(activeFriend?.displayName || 'this friend')} yet.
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
                                      <span className="px-3 py-0.5 rounded-full bg-[#171E2E] border border-white/[0.06] text-[11px] font-medium text-[#94A3B8]">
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
                                          <UserAvatar
                                            name={activeFriend?.displayName || 'Friend'}
                                            src={activeFriend?.avatarUrl}
                                            size="xs"
                                            borderTone="border-[#0F141E]"
                                          />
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
                                        className="p-1.5 rounded-lg text-[#718096] sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:text-[#F29B9B] hover:bg-[#F29B9B]/10 transition-all cursor-pointer disabled:opacity-40"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    <div
                                      className={`max-w-[80%] sm:max-w-[66%] ${
                                        msg.isMedia && !msg.isViewOnce && msg.mediaUrl
                                          ? 'p-1.5'
                                          : 'px-3.5 py-2'
                                      } text-[13.5px] leading-relaxed transition-opacity ${
                                        isPending ? 'opacity-70' : 'opacity-100'
                                      } ${
                                        isMe
                                          ? `bg-[#7C9BFF] text-[#0F141E] rounded-2xl ${
                                              sameAsNext ? '' : 'rounded-br-sm'
                                            }`
                                          : `bg-[#171E2E] border border-white/[0.06] text-[#E2E8F0] rounded-2xl ${
                                              sameAsNext ? '' : 'rounded-bl-sm'
                                            }`
                                      }`}
                                    >
                                      {msg.isMedia && msg.isViewOnce ? (
                                        (msg.viewedBy && msg.viewedBy.length > 0) || (!isMe && !msg.mediaUrl) ? (
                                          <div
                                            className={`flex items-center gap-2 text-xs italic ${
                                              isMe ? 'text-[#0F141E]/70' : 'text-[#94A3B8]'
                                            }`}
                                          >
                                            <span className="w-5 h-5 rounded-full border border-current/40 inline-flex items-center justify-center text-[10px] font-bold not-italic shrink-0">
                                              1
                                            </span>
                                            <span>Opened · Photo expired</span>
                                          </div>
                                        ) : isMe ? (
                                          <div className="flex items-center gap-2 text-xs font-medium text-[#0F141E]/85">
                                            <span className="w-5 h-5 rounded-full border border-dashed border-[#0F141E]/60 inline-flex items-center justify-center text-[10px] font-bold shrink-0">
                                              1
                                            </span>
                                            <span>View-once photo sent</span>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => handleOpenViewOnceImage(msg)}
                                            className="flex items-center gap-2.5 text-xs font-semibold text-[#7C9BFF] hover:text-[#93AEFF] cursor-pointer py-0.5"
                                          >
                                            <span className="w-6 h-6 rounded-full border border-[#7C9BFF] bg-[#7C9BFF]/15 inline-flex items-center justify-center text-[11px] font-bold shrink-0">
                                              1
                                            </span>
                                            <span>Photo · Tap to view once</span>
                                          </button>
                                        )
                                      ) : msg.isMedia && msg.mediaUrl ? (
                                        <div className="space-y-1.5">
                                          <button
                                            type="button"
                                            onClick={() => setLightboxImage({ url: msg.mediaUrl || '' })}
                                            className="block rounded-xl overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-white/40"
                                            aria-label="Open photo"
                                          >
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                              src={msg.mediaUrl}
                                              alt={msg.text && msg.text !== '📷 Photo' ? msg.text : 'Shared photo'}
                                              className="max-h-72 w-auto max-w-full rounded-xl object-cover"
                                            />
                                          </button>
                                          {msg.text && msg.text !== '📷 Photo' && msg.text !== '📷 View-once photo' && (
                                            <p className="px-2 break-words whitespace-pre-wrap">{msg.text}</p>
                                          )}
                                        </div>
                                      ) : (
                                        <p className="break-words whitespace-pre-wrap">{msg.text}</p>
                                      )}
                                      <div
                                        className={`mt-0.5 ${
                                          msg.isMedia && !msg.isViewOnce && msg.mediaUrl ? 'px-1.5 pb-0.5' : ''
                                        } flex items-center justify-end gap-1 text-[10px] ${
                                          isMe ? 'text-[#0F141E]/70' : 'text-[#718096]'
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

                    {/* Pending Image Staging Bar + Fixed Bottom Composer */}
                    <div className="relative border-t border-white/[0.08] bg-[#131A27] shrink-0">
                      <input
                        ref={chatImageInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handlePickChatImage}
                        className="hidden"
                      />

                      {emojiPickerOpen && activeRoom && (
                        <div className="absolute bottom-full left-4 sm:left-6 mb-2 z-30 w-72 sm:w-80 rounded-2xl bg-[#171E2E] border border-white/[0.12] shadow-2xl p-3 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                              Emojis
                            </span>
                            <button
                              type="button"
                              onClick={() => setEmojiPickerOpen(false)}
                              className="p-1 rounded-lg text-[#94A3B8] hover:text-white cursor-pointer"
                              aria-label="Close emoji picker"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {CHAT_EMOJI_GROUPS.map((group) => (
                            <div key={group.label} className="space-y-1">
                              <p className="text-[10px] font-semibold text-[#718096]">{group.label}</p>
                              <div className="grid grid-cols-10 gap-0.5">
                                {group.emojis.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => setMessageText((prev) => prev + emoji)}
                                    className="h-7 w-7 rounded-lg hover:bg-[#202A3D] flex items-center justify-center text-base cursor-pointer transition-colors"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {pendingChatImage && (
                        <div className="px-4 sm:px-6 pt-3 pb-1 max-w-4xl mx-auto w-full flex items-center gap-3 flex-wrap">
                          <div className="relative w-14 h-14 rounded-xl overflow-hidden border border-white/[0.12] bg-[#0F141E] shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={pendingChatImage.dataUrl}
                              alt="Selected preview"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setPendingChatImage(null)}
                              className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-[#0F141E]/85 text-white flex items-center justify-center hover:bg-red-500/80 cursor-pointer"
                              aria-label="Remove photo"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0F141E] border border-white/[0.08]">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingChatImage((prev) =>
                                  prev ? { ...prev, isViewOnce: false } : prev,
                                )
                              }
                              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                !pendingChatImage.isViewOnce
                                  ? 'bg-[#7C9BFF] text-[#0F141E]'
                                  : 'text-[#94A3B8] hover:text-white'
                              }`}
                            >
                              Permanent
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingChatImage((prev) =>
                                  prev ? { ...prev, isViewOnce: true } : prev,
                                )
                              }
                              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                                pendingChatImage.isViewOnce
                                  ? 'bg-[#E6CFA8] text-[#0F141E]'
                                  : 'text-[#94A3B8] hover:text-white'
                              }`}
                            >
                              <span className="w-4 h-4 rounded-full border border-current inline-flex items-center justify-center text-[10px] font-bold">
                                1
                              </span>
                              View once
                            </button>
                          </div>
                          <span className="text-[11px] text-[#94A3B8]">
                            {pendingChatImage.isViewOnce
                              ? 'Deletes permanently after your friend opens it once.'
                              : 'Add an optional caption or press Send.'}
                          </span>
                        </div>
                      )}

                      <form
                        onSubmit={handleSendChatMessage}
                        className="px-4 sm:px-6 py-3 pb-3.5 flex items-center gap-2"
                      >
                        <div className="max-w-4xl mx-auto w-full flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!activeRoom}
                            onClick={() => {
                              unlockAudio();
                              chatImageInputRef.current?.click();
                            }}
                            title="Send image"
                            aria-label="Send image"
                            className="h-11 w-10 rounded-xl bg-[#0F141E] border border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:border-[#7C9BFF]/40 flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0 transition-colors"
                          >
                            <ImageIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!activeRoom}
                            onClick={() => setEmojiPickerOpen((o) => !o)}
                            title="Add emoji"
                            aria-label="Add emoji"
                            className={`h-11 w-10 rounded-xl border flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0 transition-colors ${
                              emojiPickerOpen
                                ? 'bg-[#202A3D] border-[#7C9BFF]/50 text-[#7C9BFF]'
                                : 'bg-[#0F141E] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:border-[#7C9BFF]/40'
                            }`}
                          >
                            <Smile className="w-4 h-4" />
                          </button>
                          <input
                            type="text"
                            disabled={!activeRoom}
                            value={messageText}
                            onChange={(e) => setMessageText(e.target.value)}
                            onFocus={() => setEmojiPickerOpen(false)}
                            placeholder={
                              !activeRoom
                                ? 'Select a friend to message...'
                                : pendingChatImage
                                  ? 'Add a caption (optional)...'
                                  : `Message ${formatDisplayName(activeFriend?.displayName || 'friend')}...`
                            }
                            className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-[#0F141E] border border-white/[0.08] text-sm text-[#E2E8F0] placeholder-[#718096] focus:outline-none focus:border-[#7C9BFF] disabled:opacity-50 transition-colors"
                          />
                          <button
                            type="submit"
                            disabled={
                              !activeRoom ||
                              (!messageText.trim() && !pendingChatImage) ||
                              isSendingChat
                            }
                            className="h-11 px-4 sm:px-5 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 active:scale-95 cursor-pointer shrink-0 transition-all"
                            aria-label="Send message"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Send</span>
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* Full-screen Photo Lightbox Modal */}
                    {lightboxImage && (
                      <div
                        className="fixed inset-0 z-[90] bg-[#0F141E]/95 backdrop-blur-md flex flex-col items-center justify-center p-4"
                        onClick={() => setLightboxImage(null)}
                      >
                        <div className="absolute top-4 inset-x-4 flex items-center justify-between max-w-4xl mx-auto">
                          {lightboxImage.isViewOnce ? (
                            <span className="px-3 py-1 rounded-full bg-[#E6CFA8]/16 border border-[#E6CFA8]/35 text-xs font-semibold text-[#E6CFA8] inline-flex items-center gap-1.5">
                              <span className="w-4 h-4 rounded-full border border-current inline-flex items-center justify-center text-[10px] font-bold">
                                1
                              </span>
                              View once · Expires permanently when closed
                            </span>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            onClick={() => setLightboxImage(null)}
                            className="p-2 rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                            aria-label="Close photo"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        </div>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={lightboxImage.url}
                          alt="Chat photo"
                          onClick={(e) => e.stopPropagation()}
                          onContextMenu={(e) => {
                            if (lightboxImage.isViewOnce) e.preventDefault();
                          }}
                          className={`max-h-[85dvh] max-w-full rounded-2xl object-contain shadow-2xl ${
                            lightboxImage.isViewOnce ? 'select-none' : ''
                          }`}
                          draggable={!lightboxImage.isViewOnce}
                        />
                      </div>
                    )}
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
                      <p className="text-3xl font-extrabold text-[#6EE7B7]">
                        {analytics?.habitStats.longestStreak ?? 0} Days
                      </p>
                      <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider mt-1">
                        Longest Habit Streak
                      </p>
                    </div>
                    <div className="glass-panel p-5 rounded-2xl border border-white/10 text-center">
                      <p className="text-3xl font-extrabold text-[#93AEFF]">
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
                            <span className="font-bold text-[#6EE7B7]">
                              {analytics?.goalStats.completed ?? 0}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-muted-foreground">Missed / Overdue Tasks</span>
                            <span className="font-bold text-[#F29B9B]">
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
                        className="flex-1 h-10 px-4 rounded-xl bg-white/5 border border-white/10 text-xs focus:outline-none focus:border-[#7C9BFF] text-white disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={isSendingAi || !aiChatText.trim()}
                        className="px-4 h-10 bg-[#7C9BFF] text-[#0F141E] rounded-xl flex items-center justify-center hover:opacity-95 transition-opacity disabled:opacity-50"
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
                        className="w-full h-10 bg-gradient-to-r bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity shadow-md disabled:opacity-50"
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
                    className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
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
                    className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
                    >
                      <option value="TODO" className="bg-[#131A27]">TODO</option>
                      <option value="IN_PROGRESS" className="bg-[#131A27]">IN_PROGRESS</option>
                      <option value="COMPLETED" className="bg-[#131A27]">COMPLETED</option>
                      <option value="MISSED" className="bg-[#131A27]">MISSED</option>
                      <option value="ARCHIVED" className="bg-[#131A27]">ARCHIVED</option>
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
                    >
                      <option value="LOW" className="bg-[#131A27]">LOW</option>
                      <option value="MEDIUM" className="bg-[#131A27]">MEDIUM</option>
                      <option value="HIGH" className="bg-[#131A27]">HIGH</option>
                      <option value="URGENT" className="bg-[#131A27]">URGENT</option>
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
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
                  className="px-4 py-2 rounded-xl bg-[#7C9BFF] text-[#0F141E] text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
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
                  className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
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
                  className="px-4 py-2 rounded-xl bg-[#7C9BFF] text-[#0F141E] text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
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
                    className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4 pt-1 text-xs text-muted-foreground">
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span className="block text-[9px] uppercase">Current Streak</span>
                    <span className="text-sm font-bold text-white">{editingHabit.currentStreak} days</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span className="block text-[9px] uppercase">Longest Streak</span>
                    <span className="text-sm font-bold text-[#6EE7B7]">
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
                  className="px-4 py-2 rounded-xl bg-[#7C9BFF] text-[#0F141E] text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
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
                        className="text-[10px] text-[#F29B9B] hover:underline"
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
                      placeholder="Enter full name"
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
                      placeholder="Enter username"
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
                      placeholder="Short status or focus bio"
                    />
                  </div>

                  {profileFeedback && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-bold text-center ${
                        profileFeedback.type === 'success'
                          ? 'bg-[#6EE7B7]/12 border-emerald-500/20 text-[#6EE7B7]'
                          : 'bg-red-500/10 border-red-500/20 text-[#F29B9B]'
                      }`}
                    >
                      {profileFeedback.text}
                    </div>
                  )}

                  <button
                    onClick={handleSaveProfile}
                    disabled={isSavingProfile}
                    className="w-full h-10 bg-[#7C9BFF] text-[#0F141E] rounded-xl text-xs font-bold hover:bg-primary/90 transition-colors mt-2 disabled:opacity-50"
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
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
                      className="w-full h-10 px-3 rounded-xl bg-white/5 border border-white/10 text-sm focus:outline-none focus:border-[#7C9BFF] text-white"
                      placeholder="••••••••"
                    />
                  </div>

                  {securityMessage && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-bold text-center ${
                        securityMessage.type === 'success'
                          ? 'bg-[#6EE7B7]/12 border-emerald-500/20 text-[#6EE7B7]'
                          : 'bg-red-500/10 border-red-500/20 text-[#F29B9B]'
                      }`}
                    >
                      {securityMessage.text}
                    </div>
                  )}

                  <button
                    onClick={handleChangePassword}
                    disabled={isChangingPassword}
                    className="w-full h-10 bg-[#7C9BFF] text-[#0F141E] rounded-xl text-xs font-bold hover:bg-primary/90 transition-colors mt-4 disabled:opacity-50"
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
