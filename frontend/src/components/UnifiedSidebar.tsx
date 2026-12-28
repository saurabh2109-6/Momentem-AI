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
  activeDashboardView?: DashboardViewId;
  onSelectDashboardView?: (view: DashboardViewId) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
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

export const UNIFIED_NAV_ENTRIES: ReadonlyArray<NavEntry> = [
  { key: 'overview', label: 'Dashboard', href: '/dashboard', icon: Brain, dashboardView: 'overview' },
  { key: 'calendar', label: 'Calendar', href: '/dashboard?view=calendar', icon: Calendar, dashboardView: 'calendar' },
  { key: 'chat', label: 'Messages', href: '/dashboard?view=chat', icon: MessageSquare, dashboardView: 'chat' },
  { key: 'friends', label: 'Friends', href: '/dashboard?view=friends', icon: Users, dashboardView: 'friends' },
  { key: 'analytics', label: 'Analytics', href: '/dashboard?view=analytics', icon: TrendingUp, dashboardView: 'analytics' },
  { key: 'planner-ai', label: 'Planner Assistant', href: '/dashboard?view=ai', icon: Sparkles, dashboardView: 'ai' },
  { key: 'solo-quiz', label: 'Solo Quiz', href: '/studymate/solo', icon: Sparkles },
  { key: 'battles', label: 'Quiz Battles', href: '/studymate/challenges', icon: Swords },
  { key: 'leaderboard', label: 'Leaderboard', href: '/leaderboard', icon: Trophy },
  { key: 'ai-tutor', label: 'Study Tutor', href: '/studymate/ai', icon: Brain },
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

    // Global online presence heartbeat (every 25s while tab visible)
    const sendHeartbeat = () => {
      if (document.visibilityState === 'visible') {
        api.post('/profile/heartbeat').catch(() => {});
      }
    };
    sendHeartbeat();
    const hbTimer = setInterval(sendHeartbeat, 25000);
    window.addEventListener('focus', sendHeartbeat);

    return () => {
      cancelled = true;
      clearInterval(hbTimer);
      window.removeEventListener('focus', sendHeartbeat);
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

  const renderNavItems = () => (
    <nav className="space-y-0.5">
      {UNIFIED_NAV_ENTRIES.map((entry) => {
        const active = isEntryActive(entry);
        const Icon = entry.icon;
        const baseCls = `w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
          active
            ? 'bg-white/[0.08] text-white'
            : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
        }`;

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
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-zinc-500'}`} />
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
            <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-zinc-500'}`} />
            <span>{entry.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const renderFooter = () => (
    <div className="mt-4 pt-3 border-t border-white/[0.07] space-y-2">
      <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06] space-y-1.5">
        <div className="flex items-center justify-between text-xs gap-2">
          <span className="font-semibold text-zinc-100 truncate">{effectiveDisplayName}</span>
          <span className="text-[11px] font-medium text-zinc-400 shrink-0">
            Lv.{userSummary.level}
          </span>
        </div>
        <AnimatedProgressBar
          value={levelXpCurrent}
          max={250}
          tone="primary"
          heightClass="h-1"
          label={`@${effectiveUsername}`}
          sublabel={`${userSummary.xp} XP`}
          delay={0}
        />
      </div>
      <button
        type="button"
        onClick={handleLogout}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        Sign out
      </button>
    </div>
  );

  return (
    <>
      <aside className="relative z-20 hidden lg:flex w-60 shrink-0 flex-col border-r border-white/[0.07] bg-[#0f0f12] px-3.5 py-4 sticky top-0 h-screen">
        <Link href="/dashboard" className="flex items-center gap-2.5 px-2 mb-5">
          <div className="w-8 h-8 rounded-lg bg-white text-zinc-950 flex items-center justify-center font-black text-sm">
            M
          </div>
          <div className="min-w-0">
            <p className="font-bold text-sm tracking-tight text-white leading-none">Momentum</p>
            <p className="text-[11px] text-zinc-500 mt-0.5">Planner &amp; Study</p>
          </div>
        </Link>

        <div className="flex-1 overflow-y-auto scrollbar-thin pr-0.5">{renderNavItems()}</div>
        {renderFooter()}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/70"
              onClick={() => onCloseMobile?.()}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 w-64 max-w-[85vw] bg-[#0f0f12] border-r border-white/[0.08] p-3.5 flex flex-col h-full shadow-2xl"
            >
              <div className="flex items-center justify-between px-1.5 mb-4">
                <Link
                  href="/dashboard"
                  onClick={() => onCloseMobile?.()}
                  className="flex items-center gap-2"
                >
                  <div className="w-7 h-7 rounded-md bg-white text-zinc-950 flex items-center justify-center font-black text-xs">
                    M
                  </div>
                  <span className="font-bold text-sm text-white">Momentum</span>
                </Link>
                <button
                  type="button"
                  onClick={() => onCloseMobile?.()}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto scrollbar-thin">{renderNavItems()}</div>
              {renderFooter()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
