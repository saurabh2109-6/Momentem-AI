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
  User,
  Users,
  X,
} from 'lucide-react';
import { api, getProfileMeCached, invalidateProfileCache } from '@/utils/api';
import { disconnectBattleSocket } from '@/utils/socket';
import { MomentumLogo } from '@/components/MomentumLogo';
import { AnimatedProgressBar, MA_EASE } from '@/components/ui/MotionPrimitives';
import { UserAvatar, formatDisplayName } from '@/components/ui/UiKit';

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
  userAvatarUrl?: string | null;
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
  userAvatarUrl,
}: UnifiedSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [userSummary, setUserSummary] = useState<{
    displayName: string;
    username: string;
    avatarUrl: string | null;
    level: number;
    xp: number;
  }>({
    displayName: 'Student',
    username: 'learner',
    avatarUrl: null,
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
    getProfileMeCached()
      .then((res) => {
        if (cancelled || !res.data) return;
        setUserSummary({
          displayName: res.data.displayName || res.data.username || 'Student',
          username: res.data.username || 'learner',
          avatarUrl: res.data.avatarUrl || null,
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
    const hbTimer = setInterval(sendHeartbeat, 45000);
    window.addEventListener('focus', sendHeartbeat);

    return () => {
      cancelled = true;
      clearInterval(hbTimer);
      window.removeEventListener('focus', sendHeartbeat);
    };
  }, []);

  const effectiveDisplayName = formatDisplayName(userDisplayName || userSummary.displayName);
  const effectiveUsername = userUsername || userSummary.username;
  const effectiveAvatarUrl =
    userAvatarUrl !== undefined ? userAvatarUrl : userSummary.avatarUrl;
  const levelXpCurrent = userSummary.xp % 250;

  const handleLogout = async () => {
    invalidateProfileCache();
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
        } rounded-xl text-[13px] font-medium transition-colors cursor-pointer group ${
          active ? 'text-[#E2E8F0]' : 'text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-white/[0.04]'
        }`;

        const indicator = active && (
          <>
            <motion.span
              layoutId={`mm-nav-pill-${scope}`}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 -z-10 rounded-xl surface-3d-active"
            />
            <span className="absolute left-0 top-2.5 bottom-2.5 w-[2.5px] bg-gradient-to-b from-[#A8D8E8] to-[#7C9BFF] rounded-full shadow-[0_0_8px_rgba(124,155,255,0.55)]" />
          </>
        );

        const content = (
          <>
            {indicator}
            <Icon
              className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-105 ${
                active ? 'text-[#7C9BFF]' : 'text-[#718096] group-hover:text-[#E2E8F0]'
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
        <div className="p-3 rounded-xl surface-3d-elevated space-y-2">
          <div className="flex items-center gap-2.5">
            <UserAvatar
              name={effectiveDisplayName}
              src={effectiveAvatarUrl}
              size="sm"
              borderTone="border-[#0F141E]"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-[#E2E8F0] truncate">
                  {effectiveDisplayName}
                </span>
                <span className="text-[10px] font-bold text-[#E6CFA8] shrink-0">
                  LV {userSummary.level}
                </span>
              </div>
              <p className="text-[10px] text-[#718096] truncate">@{effectiveUsername}</p>
            </div>
          </div>
          <AnimatedProgressBar
            value={levelXpCurrent}
            max={250}
            tone="gold"
            heightClass="h-[3px]"
            label="XP Progress"
            sublabel={`${userSummary.xp} XP`}
            delay={0}
          />
        </div>
      ) : (
        <div
          title={`${effectiveDisplayName} · Lv.${userSummary.level} (${userSummary.xp} XP)`}
          className="flex justify-center"
        >
          <UserAvatar
            name={effectiveDisplayName}
            src={effectiveAvatarUrl}
            size="sm"
            borderTone="border-[#131A27]"
          />
        </div>
      )}

      <button
        type="button"
        onClick={handleLogout}
        title={isCompact ? 'Sign out' : undefined}
        className={`w-full flex items-center ${
          isCompact ? 'justify-center px-0' : 'gap-2.5 px-3'
        } py-2 rounded-xl text-xs font-medium text-[#94A3B8] hover:text-[#F29B9B] hover:bg-[#F29B9B]/10 transition-colors cursor-pointer`}
      >
        <LogOut className="w-4 h-4 shrink-0" />
        {!isCompact && <span>Sign out</span>}
      </button>
    </div>
  );

  return (
    <>
      <aside
        className={`relative z-20 hidden lg:flex shrink-0 flex-col border-r border-white/[0.08] bg-[#131A27] px-3 py-4 sticky top-0 h-screen transition-[width] duration-250 ease-out ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        {/* Top-left corner: Momentum Logo Mark ONLY */}
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between px-1.5'} mb-6`}>
          <Link href="/dashboard" aria-label="Momentum dashboard" className="inline-flex items-center">
            <MomentumLogo size={collapsed ? 'sm' : 'md'} showWordmark={false} animated />
          </Link>

          {!collapsed && (
            <button
              type="button"
              onClick={toggleCollapse}
              className="p-1.5 rounded-lg text-[#718096] hover:text-[#E2E8F0] hover:bg-white/[0.06] transition-colors cursor-pointer"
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
            className="mx-auto mb-3 p-1.5 rounded-lg border border-white/[0.08] bg-[#0F141E] text-[#94A3B8] hover:text-[#E2E8F0] transition-colors cursor-pointer"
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
              className="fixed inset-0 bg-black/75"
              onClick={() => onCloseMobile?.()}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.25, ease: MA_EASE }}
              className="relative z-10 w-68 max-w-[85vw] bg-[#131A27] border-r border-white/[0.08] p-4 flex flex-col h-full shadow-2xl"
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
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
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
