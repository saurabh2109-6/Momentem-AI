'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Flame,
  Search,
  Swords,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '@/utils/api';
import { getBattleSocket } from '@/utils/socket';
import { StudyMateShell } from '@/components/StudyMateShell';
import { UserAvatar, formatDisplayName } from '@/components/ui/UiKit';

interface FriendOverview {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio?: string | null;
  friendCode: string;
  isOnline: boolean;
  selectedExams: string[];
  selectedSubjects: string[];
  publicStats: {
    level: number;
    xp: number;
    currentStreak: number;
    totalQuizzesCompleted: number;
    totalWins: number;
    totalLosses: number;
    averageAccuracy: number;
  };
}

interface PendingRequest {
  userId: string;
  username?: string;
  displayName: string;
  avatarUrl?: string | null;
  friendCode: string;
}

interface SearchResult {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  friendCode: string;
  selectedExams?: string[];
  level?: number;
  xp?: number;
}

export default function FriendsPage() {
  const [friends, setFriends] = useState<FriendOverview[]>([]);
  const [pending, setPending] = useState<PendingRequest[]>([]);
  const [myFriendCode, setMyFriendCode] = useState('');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [friendsRes, pendingRes, profileRes] = await Promise.all([
        api.get('/studymate/friends/overview'),
        api.get('/friends/pending'),
        api.get('/profile/me'),
      ]);
      setFriends(Array.isArray(friendsRes.data) ? friendsRes.data : []);
      setPending(Array.isArray(pendingRes.data) ? pendingRes.data : []);
      setMyFriendCode(profileRes.data?.friendCode || '');
    } catch {
      setFeedback('Could not load friends network.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/studymate/friends/overview'),
      api.get('/friends/pending'),
      api.get('/profile/me'),
    ])
      .then(([friendsRes, pendingRes, profileRes]) => {
        if (!active) return;
        setFriends(Array.isArray(friendsRes.data) ? friendsRes.data : []);
        setPending(Array.isArray(pendingRes.data) ? pendingRes.data : []);
        setMyFriendCode(profileRes.data?.friendCode || '');
      })
      .catch(() => {
        if (active) setFeedback('Could not load friends network.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const socket = getBattleSocket();
    if (!socket) {
      return () => {
        active = false;
      };
    }

    const onPresence = (payload: { userId: string; isOnline: boolean }) => {
      setFriends((prev) =>
        prev.map((f) => (f.userId === payload.userId ? { ...f, isOnline: payload.isOnline } : f)),
      );
    };

    socket.on('presence:update', onPresence);
    return () => {
      active = false;
      socket.off('presence:update', onPresence);
    };
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setFeedback(null);
    try {
      const res = await api.get(`/profile/search?q=${encodeURIComponent(query.trim())}`);
      setSearchResults(Array.isArray(res.data) ? res.data : []);
    } catch {
      setFeedback('Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (friendCode: string) => {
    setFeedback(null);
    try {
      const res = await api.post('/friends/request', { friendCode });
      setFeedback(res.data?.message || 'Friend request sent!');
      await loadData();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setFeedback(msg || 'Could not send friend request.');
    }
  };

  const handleAccept = async (friendId: string) => {
    await api.post('/friends/accept', { friendId });
    await loadData();
  };

  const handleReject = async (friendId: string) => {
    await api.post('/friends/reject', { friendId });
    await loadData();
  };

  const handleRemove = async (friendId: string) => {
    await api.delete(`/friends/${friendId}`);
    await loadData();
  };

  const friendIdSet = new Set(friends.map((f) => f.userId));

  return (
    <StudyMateShell
      title="Friends & Study Circle"
      subtitle="Connect by username, email, or friend code to view stats and battle 1v1"
      headerAction={
        myFriendCode ? (
          <div className="px-3.5 py-2 rounded-xl bg-[#171E2E] border border-white/[0.08] text-xs text-[#94A3B8]">
            Friend Code: <span className="font-mono font-bold text-[#7C9BFF]">{myFriendCode}</span>
          </div>
        ) : undefined
      }
    >
      {feedback && (
        <div className="mb-5 p-3.5 rounded-xl bg-[#7C9BFF]/12 border border-[#7C9BFF]/30 text-xs text-[#E2E8F0]">
          {feedback}
        </div>
      )}

      {/* Search Users */}
      <div className="rounded-2xl p-5 border border-white/[0.08] bg-[#171E2E] mb-6 space-y-4">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#718096] absolute left-3.5 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search students by username, email address, or friend code..."
              className="w-full h-10 pl-10 pr-4 rounded-xl glass-input text-sm text-[#E2E8F0] placeholder-[#718096]"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-5 h-10 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            {searching ? 'Searching...' : 'Search Users'}
          </button>
        </form>

        {searchResults.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            {searchResults.map((u) => {
              const alreadyFriend = friendIdSet.has(u.userId);
              return (
                <div
                  key={u.userId}
                  className="p-3.5 rounded-xl bg-[#131A27] border border-white/[0.08] flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar
                      name={u.displayName}
                      src={u.avatarUrl}
                      size="sm"
                      borderTone="border-[#131A27]"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#E2E8F0] truncate">
                        {formatDisplayName(u.displayName)}
                      </p>
                      <p className="text-xs text-[#94A3B8] truncate">
                        @{u.username} &middot; Lv.{u.level ?? 1}
                      </p>
                    </div>
                  </div>
                  {alreadyFriend ? (
                    <span className="text-[11px] font-bold text-[#6EE7B7] px-2.5 py-1 rounded-lg bg-[#6EE7B7]/12 shrink-0">
                      Connected
                    </span>
                  ) : (
                    <button
                      onClick={() => handleSendRequest(u.friendCode)}
                      className="px-3 py-1.5 rounded-lg bg-[#7C9BFF]/18 hover:bg-[#7C9BFF] text-[#7C9BFF] hover:text-[#0F141E] text-xs font-bold flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Add
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pending Friend Requests */}
      {pending.length > 0 && (
        <div className="rounded-2xl p-5 bg-[#171E2E] border border-[#F6C87E]/25 mb-6">
          <h2 className="font-bold text-sm text-[#E2E8F0] mb-3">
            Incoming Friend Requests ({pending.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pending.map((req) => (
              <div
                key={req.userId}
                className="p-3.5 rounded-xl bg-[#131A27] border border-white/[0.08] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar
                    name={req.displayName}
                    src={req.avatarUrl}
                    size="sm"
                    borderTone="border-[#131A27]"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#E2E8F0] truncate">
                      {formatDisplayName(req.displayName)}
                    </p>
                    <p className="text-xs text-[#94A3B8] font-mono">{req.friendCode}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleAccept(req.userId)}
                    className="p-2 rounded-lg bg-[#6EE7B7]/14 text-[#6EE7B7] hover:bg-[#6EE7B7]/25 cursor-pointer"
                    title="Accept"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleReject(req.userId)}
                    className="p-2 rounded-lg bg-[#F29B9B]/14 text-[#F29B9B] hover:bg-[#F29B9B]/25 cursor-pointer"
                    title="Reject"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friends Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-40 rounded-2xl bg-[#171E2E] border border-white/[0.06] animate-pulse" />
          ))}
        </div>
      ) : friends.length === 0 ? (
        <div className="rounded-2xl p-10 bg-[#171E2E] border border-white/[0.08] text-center space-y-3">
          <Users className="w-8 h-8 text-[#7C9BFF] mx-auto" />
          <h3 className="font-bold text-[#E2E8F0]">No study friends connected yet</h3>
          <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
            Search above by username, email, or friend code to connect and challenge friends to real-time quiz battles.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {friends.map((f) => (
            <div
              key={f.userId}
              className="rounded-2xl p-5 bg-[#171E2E] border border-white/[0.08] hover:border-[#7C9BFF]/30 transition-all duration-300 hover:-translate-y-1 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    name={f.displayName}
                    src={f.avatarUrl}
                    size="lg"
                    isOnline={f.isOnline}
                    borderTone="border-[#171E2E]"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-sm text-[#E2E8F0] truncate">
                        {formatDisplayName(f.displayName)}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          f.isOnline
                            ? 'bg-[#6EE7B7]/14 text-[#6EE7B7]'
                            : 'bg-white/[0.05] text-[#94A3B8]'
                        }`}
                      >
                        {f.isOnline ? 'Online' : 'Offline'}
                      </span>
                    </div>
                    <p className="text-xs text-[#94A3B8]">@{f.username}</p>
                  </div>
                </div>

                <button
                  onClick={() => handleRemove(f.userId)}
                  className="p-2 rounded-lg text-[#718096] hover:text-[#F29B9B] hover:bg-[#F29B9B]/10 cursor-pointer"
                  title="Remove friend"
                >
                  <UserMinus className="w-4 h-4" />
                </button>
              </div>

              {(f.selectedExams.length > 0 || f.selectedSubjects.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {f.selectedExams.map((ex) => (
                    <span
                      key={ex}
                      className="px-2 py-0.5 rounded-md bg-[#7C9BFF]/14 border border-[#7C9BFF]/25 text-[10px] font-semibold text-[#7C9BFF]"
                    >
                      {ex}
                    </span>
                  ))}
                  {f.selectedSubjects.slice(0, 3).map((sub) => (
                    <span
                      key={sub}
                      className="px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] text-[10px] text-[#94A3B8]"
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-4 gap-2 text-center p-2.5 rounded-xl bg-[#0F141E] border border-white/[0.06]">
                <div>
                  <p className="text-[10px] text-[#718096]">Level</p>
                  <p className="text-xs font-bold text-[#A78BFA]">{f.publicStats.level}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#718096] flex items-center justify-center gap-0.5">
                    <Trophy className="w-3 h-3 text-[#F6C87E]" /> Wins
                  </p>
                  <p className="text-xs font-bold text-[#E2E8F0]">{f.publicStats.totalWins}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#718096]">Accuracy</p>
                  <p className="text-xs font-bold text-[#6EE7B7]">
                    {f.publicStats.averageAccuracy}%
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#718096] flex items-center justify-center gap-0.5">
                    <Flame className="w-3 h-3 text-[#F6C87E]" /> Streak
                  </p>
                  <p className="text-xs font-bold text-[#E2E8F0]">{f.publicStats.currentStreak}d</p>
                </div>
              </div>

              <Link
                href={`/studymate/challenges?friendId=${encodeURIComponent(f.userId)}`}
                className="w-full h-9 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                <Swords className="w-3.5 h-3.5" />
                Challenge {formatDisplayName(f.displayName).split(' ')[0]}
              </Link>
            </div>
          ))}
        </div>
      )}
    </StudyMateShell>
  );
}
