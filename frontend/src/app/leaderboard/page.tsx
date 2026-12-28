'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Award, Crown, Flame, Medal, Trophy } from 'lucide-react';
import { api } from '@/utils/api';
import { StudyMateShell } from '@/components/StudyMateShell';
import {
  AnimatedCounter,
  AnimatedProgressBar,
  SpotlightCard,
  StaggerContainer,
  StaggerItem,
} from '@/components/ui/MotionPrimitives';

interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  level: number;
  xp: number;
  totalXp: number;
  currentStreak: number;
  totalWins: number;
  totalQuizzesCompleted: number;
  averageAccuracy: number;
  isCurrentUser: boolean;
}

interface AchievementRow {
  id: string;
  code: string;
  title: string;
  description: string;
  icon: string;
  xpReward: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export default function LeaderboardPage() {
  const [scope, setScope] = useState<'global' | 'friends' | 'weekly' | 'monthly'>('global');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [achievements, setAchievements] = useState<AchievementRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) return;

    let active = true;
    Promise.all([
      api.get(`/studymate/leaderboards?scope=${scope}`),
      api.get('/studymate/achievements'),
    ])
      .then(([lbRes, achRes]) => {
        if (!active) return;
        setEntries(Array.isArray(lbRes.data?.entries) ? lbRes.data.entries : []);
        setAchievements(Array.isArray(achRes.data) ? achRes.data : []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope]);

  const topXp = Math.max(100, entries[0]?.xp ?? 100);
  const topThree = entries.slice(0, 3);
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <StudyMateShell
      title="Leaderboards & Achievements"
      subtitle="Track global standings, compete inside your friend circle, and unlock competitive milestones"
    >
      {/* Scope Switcher with sliding layoutId pill */}
      <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-white/[0.04] border border-white/10 mb-6">
        {(
          [
            { id: 'global', label: 'Global All-Time' },
            { id: 'friends', label: 'Friends Circle' },
            { id: 'weekly', label: 'Weekly XP' },
            { id: 'monthly', label: 'Monthly XP' },
          ] as const
        ).map((tab) => {
          const active = scope === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setLoading(true);
                setScope(tab.id);
              }}
              className={`relative px-4 py-2 rounded-xl text-xs font-bold transition-colors z-10 cursor-pointer ${
                active ? 'text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="leaderboard-scope-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#9146FF] to-[#397BFF] hover:from-[#A15CFF] hover:to-[#4D89FF] shadow-md shadow-[#9146FF]/25 -z-10"
                />
              )}
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Top 3 Animated Podium */}
      {!loading && topThree.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          {topThree.map((entry, idx) => (
            <motion.div
              key={entry.userId}
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: idx * 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            >
              <SpotlightCard
                className={`p-5 text-center ${
                  idx === 0
                    ? 'border-amber-400/40 bg-gradient-to-b from-amber-500/15 to-[#0C1024]/80'
                    : ''
                }`}
                spotlightColor={
                  idx === 0
                    ? 'rgba(245,158,11,0.25)'
                    : idx === 1
                    ? 'rgba(148,163,184,0.22)'
                    : 'rgba(249,115,22,0.22)'
                }
              >
                <div
                  className={`mx-auto w-11 h-11 rounded-2xl flex items-center justify-center mb-3 font-black ${
                    idx === 0
                      ? 'bg-amber-500/25 border border-amber-400/50 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.35)]'
                      : idx === 1
                      ? 'bg-slate-300/20 border border-slate-300/40 text-slate-200'
                      : 'bg-orange-500/20 border border-orange-400/40 text-orange-300'
                  }`}
                >
                  {idx === 0 ? <Crown className="w-5 h-5" /> : `#${entry.rank}`}
                </div>
                <p className="font-bold text-white truncate">
                  {entry.displayName}{' '}
                  {entry.isCurrentUser && (
                    <span className="text-[10px] text-[#C4B5FD]">(You)</span>
                  )}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  @{entry.username} · Lv.{entry.level}
                </p>
                <p className="text-xl font-extrabold font-mono text-[#C4B5FD] mt-2">
                  <AnimatedCounter value={entry.xp} suffix=" XP" />
                </p>
              </SpotlightCard>
            </motion.div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Standings Table */}
        <SpotlightCard className="lg:col-span-2 p-5" hoverLift={false}>
          <h2 className="font-bold text-white flex items-center gap-2 mb-4">
            <Trophy className="w-4 h-4 text-amber-400" />
            Standings
          </h2>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-16 rounded-xl bg-white/5 animate-pulse" />
              ))}
            </div>
          ) : entries.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              No leaderboard activity recorded yet. Complete a quiz or battle to claim #1!
            </p>
          ) : (
            <StaggerContainer className="space-y-2.5">
              {entries.map((entry, idx) => (
                <StaggerItem key={entry.userId}>
                  <div
                    className={`p-3.5 rounded-xl border space-y-2.5 transition-all hover:bg-white/[0.06] ${
                      entry.isCurrentUser
                        ? 'bg-[#9146FF]/12 border-[#9146FF]/45 '
                        : 'bg-white/[0.03] border-white/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                            entry.rank === 1
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                              : entry.rank === 2
                              ? 'bg-slate-300/20 text-slate-200'
                              : entry.rank === 3
                              ? 'bg-orange-500/20 text-orange-300'
                              : 'bg-white/5 text-slate-400'
                          }`}
                        >
                          {entry.rank === 1 ? <Crown className="w-4 h-4" /> : `#${entry.rank}`}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-white truncate">
                            {entry.displayName}{' '}
                            {entry.isCurrentUser && (
                              <span className="text-[10px] text-[#C4B5FD] ml-1">(You)</span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            @{entry.username} &middot; Lv.{entry.level}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-5 text-xs">
                        <div className="text-right">
                          <p className="font-mono font-bold text-[#C4B5FD]">{entry.xp} XP</p>
                          <p className="text-[10px] text-slate-400">{entry.averageAccuracy}% acc</p>
                        </div>
                        <div className="text-right hidden sm:block">
                          <p className="font-bold text-white flex items-center gap-1 justify-end">
                            <Medal className="w-3.5 h-3.5 text-amber-400" /> {entry.totalWins}
                          </p>
                          <p className="text-[10px] text-orange-300 flex items-center gap-0.5 justify-end">
                            <Flame className="w-3 h-3" /> {entry.currentStreak}d
                          </p>
                        </div>
                      </div>
                    </div>

                    <AnimatedProgressBar
                      value={entry.xp}
                      max={topXp}
                      tone={entry.rank === 1 ? 'amber' : entry.isCurrentUser ? 'primary' : 'cyan'}
                      heightClass="h-1.5"
                      delay={0.08 + idx * 0.04}
                    />
                  </div>
                </StaggerItem>
              ))}
            </StaggerContainer>
          )}
        </SpotlightCard>

        {/* Achievement Badges */}
        <SpotlightCard className="p-5 space-y-4" hoverLift={false} spotlightColor="rgba(145,70,255,0.22)">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-[#C4B5FD]" />
              Achievements
            </h2>
            <span className="text-[11px] font-mono font-bold text-slate-200">
              {unlockedCount}/{achievements.length}
            </span>
          </div>

          <AnimatedProgressBar
            value={unlockedCount}
            max={Math.max(1, achievements.length)}
            tone="fuchsia"
            heightClass="h-2"
            label="Badges Unlocked"
            showPercent
          />

          <div className="space-y-3 pt-1">
            {achievements.map((ach) => (
              <div
                key={ach.id}
                className={`p-3.5 rounded-xl border transition-all duration-300 hover:scale-[1.01] ${
                  ach.unlocked
                    ? 'bg-emerald-500/10 border-emerald-400/40 shadow-[0_0_18px_rgba(16,185,129,0.14)]'
                    : 'bg-white/[0.02] border-white/10 opacity-70 hover:opacity-95'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-white">{ach.title}</p>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      ach.unlocked
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/5 text-slate-400'
                    }`}
                  >
                    {ach.unlocked ? 'Unlocked ✓' : `+${ach.xpReward} XP`}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">{ach.description}</p>
              </div>
            ))}
          </div>
        </SpotlightCard>
      </div>
    </StudyMateShell>
  );
}
