'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Brain,
  Calendar,
  LogOut,
  MessageSquare,
  Settings,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import { api } from '@/utils/api';
import { disconnectBattleSocket } from '@/utils/socket';
import { AnimatedProgressBar } from '@/components/ui/MotionPrimitives';

export type DashboardViewId =
  | 'overview'
  | 'calendar'
  | 'chat'
  | 'friends'
  | 'analytics'
  | 'ai';

interface UnifiedSidebarProps {
  /** Provided only when rendered inside `/dashboard` for instant zero-reload tab switching. */
  activeDashboardView?: DashboardViewId;
  onSelectDashboardView?: (view: DashboardViewId) => void;
  /** Mobile drawer open state (controlled by parent shell or header button). */
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  /** Optional custom user snapshot (avoids extra /profile/me call when Dashboard already loaded it). */
  userDisplayName?: string;
  userUsername?: string;
}

interface NavEntry {
  key: string;
  label: string;
  href: string;
  icon: typeof Brain;
  dashboardView?: DashboardViewId;
}

/**
 * Single unified navigation bar used across EVERY route in Momentum.
 * Navigation never changes shape, order, logo, or footer between pages.
 */
export const UNIFIED_NAV_ENTRIES: ReadonlyArray<NavEntry> = [
  { key: 'overview', label: 'Dashboard', href: '/dashboard', icon: Brain, dashboardView: 'overview' },
  { key: 'calendar', label: 'Calendar Planner', href: '/dashboard?view=calendar', icon: Calendar, dashboardView: 'calendar' },
  { key: 'chat', label: 'Encrypted Chat', href: '/dashboard?view=chat', icon: MessageSquare, dashboardView: 'chat' },
  { key: 'friends', label: 'Friend Hub', href: '/dashboard?view=friends', icon: Users, dashboardView: 'friends' },
  { key: 'analytics', label: 'Analytics', href: '/dashboard?view=analytics', icon: TrendingUp, dashboardView: 'analytics' },
  { key: 'planner-ai', label: 'AI Planning', href: '/dashboard?view=ai', icon: Sparkles, dashboardView: 'ai' },
  { key: 'solo-quiz', label: 'Solo Quiz', href: '/studymate/solo', icon: Sparkles },
  { key: 'battles', label: 'Quiz Battles', href: '/studymate/challenges', icon: Swords },
  { key: 'leaderboard', label: 'Leaderboard', href: '/leaderboard', icon: Trophy },
  { key: 'ai-tutor', label: 'AI Tutor', href: '/studymate/ai', icon: Brain },
  { key: 'profile', label: 'Profile', href: '/profile', icon: User },
  { key: 'settings', label: 'Settings', href: '/settings', icon: Settings },
];

export function UnifiedSidebar({
  activeDashboardView,
  onSelectDashboardView,
  mobileOpen = false,
  onCloseMobile,
  userDisplayName,
  userUsername,
}: UnifiedSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [userSummary, setUserSummary] = useState({
    displayName: 'Student',
    username: 'learner',
    level: 1,
    xp: 0,
  });

  useEffect(() => {
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) return;

    let cancelled = false;
    api
      .get('/profile/me')
      .then((res) => {
        if (cancelled || !res.data) return;
        setUserSummary({
          displayName: res.data.displayName || res.data.username || 'Student',
          username: res.data.username || 'learner',
          level: res.data.statistics?.level ?? 1,
          xp: res.data.statistics?.xp ?? 0,
        });
      })
      .catch(() => {
        // Handled globally by api interceptor on 401
      });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  const effectiveDisplayName = userDisplayName || userSummary.displayName;
  const effectiveUsername = userUsername || userSummary.username;
  const levelXpCurrent = userSummary.xp % 250;

  const handleLogout = async () => {
    try {
      const refreshToken = localStorage.getItem('momentum_refresh_token');
      await api.post('/auth/logout', refreshToken ? { refreshToken } : {});
    } catch {
      // ignore
    }
    disconnectBattleSocket();
    Object.keys(localStorage)
      .filter((k) => k.startsWith('momentum_'))
      .forEach((k) => localStorage.removeItem(k));
    router.replace('/');
  };

  const isEntryActive = (entry: NavEntry) => {
    if (entry.dashboardView) {
      return pathname === '/dashboard' && activeDashboardView === entry.dashboardView;
    }
    if (entry.href === '/studymate/challenges' && pathname.startsWith('/studymate/battles')) {
      return true;
    }
    return pathname === entry.href || pathname.startsWith(`${entry.href}/`);
  };

  const renderNavItems = (scope: string) => (
    <nav className="space-y-1">
      {UNIFIED_NAV_ENTRIES.map((entry) => {
        const active = isEntryActive(entry);
        const Icon = entry.icon;
        const baseCls = `relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition-colors z-10 cursor-pointer ${
          active ? 'text-white' : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
        }`;

        const pill = active && (
          <motion.span
            layoutId={`unified-nav-pill-${scope}`}
            transition={{ type: 'spring', stiffness: 440, damping: 34 }}
            className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500/25 via-purple-500/20 to-sky-500/15 border border-indigo-400/35 shadow-[0_0_18px_rgba(99,102,241,0.16)] -z-10"
          />
        );

        // When on /dashboard, clicking dashboard tabs switches immediately without full navigation
        if (entry.dashboardView && onSelectDashboardView) {
          return (
            <button
              key={entry.key}
              type="button"
              onClick={() => {
                onSelectDashboardView(entry.dashboardView!);
                onCloseMobile?.();
              }}
              className={baseCls}
            >
              {pill}
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-300' : 'text-slate-400'}`} />
              <span>{entry.label}</span>
            </button>
          );
        }

        return (
          <Link
            key={entry.key}
            href={entry.href}
            onClick={() => onCloseMobile?.()}
            className={baseCls}
          >
            {pill}
            <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-300' : 'text-slate-400'}`} />
            <span>{entry.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const renderFooter = () => (
    <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-2.5">
      <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
        <div className="flex items-center justify-between text-xs gap-2">
          <span className="font-bold text-white truncate">{effectiveDisplayName}</span>
          <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 font-bold shrink-0">
            Lv.{userSummary.level}
          </span>
        </div>
        <AnimatedProgressBar
          value={levelXpCurrent}
          max={250}
          tone="primary"
          heightClass="h-1.5"
          label={`@${effectiveUsername}`}
          sublabel={`${userSummary.xp} XP`}
          delay={0.1}
        />
      </div>
      <button
        type="button"
        onClick={handleLogout}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        Sign Out
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop Unified Sidebar — Identical across ALL routes */}
      <aside className="relative z-20 hidden lg:flex w-64 shrink-0 flex-col border-r border-white/[0.08] bg-[#060916]/96 px-4 py-5 sticky top-0 h-screen">
        <Link href="/dashboard" className="flex items-center gap-3 px-2 mb-6 group">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-sky-400 flex items-center justify-center font-black text-white shadow-lg shadow-indigo-500/30 animate-pulse-glow group-hover:scale-105 transition-transform">
            M
          </div>
          <div>
            <p className="font-extrabold text-sm tracking-tight text-white leading-none">MOMENTUM</p>
            <p className="text-[10px] font-medium text-slate-400 mt-1">Planner &amp; AI Study</p>
          </div>
        </Link>

        <div className="flex-1 overflow-y-auto scrollbar-thin pr-1">{renderNavItems('desktop')}</div>
        {renderFooter()}
      </aside>

      {/* Mobile Drawer — Identical Navigation */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/75"
              onClick={() => onCloseMobile?.()}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="relative z-10 w-72 max-w-[85vw] bg-[#060916] border-r border-white/10 p-4 flex flex-col h-full shadow-2xl"
            >
              <div className="flex items-center justify-between mb-5">
                <Link
                  href="/dashboard"
                  onClick={() => onCloseMobile?.()}
                  className="flex items-center gap-2.5"
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-sky-400 flex items-center justify-center font-black text-white">
                    M
                  </div>
                  <span className="font-extrabold text-white tracking-tight">MOMENTUM</span>
                </Link>
                <button
                  type="button"
                  onClick={() => onCloseMobile?.()}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto scrollbar-thin">{renderNavItems('mobile')}</div>
              {renderFooter()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
