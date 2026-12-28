'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Brain,
  Calendar,
  ChevronLeft,
  ChevronRight,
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
import { MomentumLogo } from '@/components/MomentumLogo';
import { AnimatedProgressBar, MA_EASE } from '@/components/ui/MotionPrimitives';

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

/**
 * Single unified Momentum navigation sidebar shared across every authenticated route.
 */
export const UNIFIED_NAV_ENTRIES: ReadonlyArray<NavEntry> = [
  { key: 'overview', label: 'Dashboard', href: '/dashboard', icon: Brain, dashboardView: 'overview' },
  { key: 'calendar', label: 'Calendar', href: '/dashboard?view=calendar', icon: Calendar, dashboardView: 'calendar' },
  { key: 'chat', label: 'Messages', href: '/dashboard?view=chat', icon: MessageSquare, dashboardView: 'chat' },
  { key: 'friends', label: 'Friends', href: '/dashboard?view=friends', icon: Users, dashboardView: 'friends' },
  { key: 'analytics', label: 'Analytics', href: '/dashboard?view=analytics', icon: TrendingUp, dashboardView: 'analytics' },
  { key: 'planner-ai', label: 'Planner Assistant', href: '/dashboard?view=ai', icon: Sparkles, dashboardView: 'ai' },
  { key: 'solo-quiz', label: 'Solo Practice', href: '/studymate/solo', icon: Sparkles },
  { key: 'battles', label: 'Quiz Battle', href: '/studymate/challenges', icon: Swords },
  { key: 'leaderboard', label: 'Leaderboard', href: '/leaderboard', icon: Trophy },
  { key: 'ai-tutor', label: 'AI Assistant', href: '/studymate/ai', icon: Brain },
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
  const [collapsed, setCollapsed] = useState(false);
  const [userSummary, setUserSummary] = useState({
    displayName: 'Student',
    username: 'learner',
    level: 1,
    xp: 0,
  });

  useEffect(() => {
    const saved = localStorage.getItem('momentum_sidebar_collapsed');
    if (saved === 'true') {
      requestAnimationFrame(() => setCollapsed(true));
    }
  }, []);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('momentum_sidebar_collapsed', String(next));
      return next;
    });
  };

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
      .catch(() => {});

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

  const renderNavItems = (scope: 'desktop' | 'mobile', isCompact: boolean) => (
    <nav className="space-y-1">
      {UNIFIED_NAV_ENTRIES.map((entry) => {
        const active = isEntryActive(entry);
        const Icon = entry.icon;
        const baseCls = `relative z-10 w-full flex items-center ${
          isCompact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5'
        } rounded-lg text-[13px] font-medium transition-colors cursor-pointer group ${
          active ? 'text-[#F8FAFC]' : 'text-[#A1A1B5] hover:text-[#F8FAFC] hover:bg-white/[0.04]'
        }`;

        const indicator = active && (
          <>
            <motion.span
              layoutId={`mm-nav-pill-${scope}`}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 -z-10 rounded-lg bg-[#141B38] border border-white/[0.08]"
            />
            <span className="absolute left-0 top-2 bottom-2 w-[2px] bg-[#36D9FF] rounded-full" />
          </>
        );

        const content = (
          <>
            {indicator}
            <Icon
              className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${
                active ? 'text-[#36D9FF]' : 'text-[#6E7292] group-hover:text-[#F8FAFC]'
              }`}
            />
            {!isCompact && <span className="truncate">{entry.label}</span>}
          </>
        );

        if (entry.dashboardView && onSelectDashboardView) {
          return (
            <button
              key={entry.key}
              type="button"
              title={isCompact ? entry.label : undefined}
              onClick={() => {
                onSelectDashboardView(entry.dashboardView!);
                onCloseMobile?.();
              }}
              className={baseCls}
            >
              {content}
            </button>
          );
        }

        return (
          <Link
            key={entry.key}
            href={entry.href}
            title={isCompact ? entry.label : undefined}
            onClick={() => onCloseMobile?.()}
            className={baseCls}
          >
            {content}
          </Link>
        );
      })}
    </nav>
  );

  const renderFooter = (isCompact: boolean) => (
    <div className="mt-4 pt-3 border-t border-white/[0.08] space-y-2.5">
      {!isCompact ? (
        <div className="p-3 border border-white/[0.07] bg-[#070916]/60 space-y-2">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-[#F8FAFC] truncate">{effectiveDisplayName}</span>
            <span className="text-[10px] font-display font-bold text-[#36D9FF] shrink-0">
              LV {userSummary.level}
            </span>
          </div>
          <AnimatedProgressBar
            value={levelXpCurrent}
            max={250}
            tone="primary"
            heightClass="h-[3px]"
            label={`@${effectiveUsername}`}
            sublabel={`${userSummary.xp} XP`}
            delay={0}
          />
        </div>
      ) : (
        <div
          title={`${effectiveDisplayName} · Lv.${userSummary.level} (${userSummary.xp} XP)`}
          className="mx-auto w-9 h-9 rounded-full bg-[#141B38] border border-white/[0.12] flex items-center justify-center font-heading font-bold text-xs text-[#F8FAFC]"
        >
          {effectiveDisplayName.charAt(0).toUpperCase()}
        </div>
      )}

      <button
        type="button"
        onClick={handleLogout}
        title={isCompact ? 'Sign out' : undefined}
        className={`w-full flex items-center ${
          isCompact ? 'justify-center px-0' : 'gap-2.5 px-3'
        } py-2 rounded-lg text-xs font-medium text-[#A1A1B5] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer`}
      >
        <LogOut className="w-4 h-4 shrink-0" />
        {!isCompact && <span>Sign out</span>}
      </button>
    </div>
  );

  return (
    <>
      <aside
        className={`relative z-20 hidden lg:flex shrink-0 flex-col border-r border-white/[0.08] bg-[#0C1024] px-3 py-4 sticky top-0 h-screen transition-[width] duration-250 ease-out ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        {/* Top-left corner: Momentum Logo Mark ONLY (replaces text name) */}
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between px-1.5'} mb-6`}>
          <Link href="/dashboard" aria-label="Momentum dashboard" className="inline-flex items-center">
            <MomentumLogo size={collapsed ? 'sm' : 'md'} showWordmark={false} animated />
          </Link>

          {!collapsed && (
            <button
              type="button"
              onClick={toggleCollapse}
              className="p-1.5 rounded-lg text-[#6E7292] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <button
            type="button"
            onClick={toggleCollapse}
            className="mx-auto mb-3 p-1.5 rounded-lg border border-white/[0.08] bg-[#070916] text-[#A1A1B5] hover:text-white transition-colors cursor-pointer"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="flex-1 overflow-y-auto scrollbar-thin pr-0.5">
          {renderNavItems('desktop', collapsed)}
        </div>
        {renderFooter(collapsed)}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/80"
              onClick={() => onCloseMobile?.()}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.25, ease: MA_EASE }}
              className="relative z-10 w-68 max-w-[85vw] bg-[#0C1024] border-r border-white/[0.08] p-4 flex flex-col h-full shadow-2xl"
            >
              <div className="flex items-center justify-between px-1 mb-6">
                <Link
                  href="/dashboard"
                  onClick={() => onCloseMobile?.()}
                  aria-label="Momentum dashboard"
                  className="inline-flex items-center"
                >
                  <MomentumLogo size="sm" showWordmark={false} />
                </Link>
                <button
                  type="button"
                  onClick={() => onCloseMobile?.()}
                  className="p-1.5 rounded-lg text-[#A1A1B5] hover:text-white cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto scrollbar-thin">
                {renderNavItems('mobile', false)}
              </div>
              {renderFooter(false)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
