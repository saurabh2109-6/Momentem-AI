'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Menu, Zap } from 'lucide-react';
import { getProfileMeCached } from '@/utils/api';
import { AuroraBackground, PageTransition } from '@/components/ui/MotionPrimitives';
import { UnifiedSidebar } from '@/components/UnifiedSidebar';
import { UserAvatar, formatDisplayName } from '@/components/ui/UiKit';

interface StudyMateShellProps {
  title: string;
  subtitle?: string;
  headerAction?: ReactNode;
  hideGlobalLanguageSelector?: boolean;
  fullHeight?: boolean;
  children: ReactNode;
}

/**
 * Shared Momentum authenticated shell wrapping the unified sidebar across feature routes.
 */
export function StudyMateShell({
  title,
  subtitle,
  headerAction,
  fullHeight = false,
  children,
}: StudyMateShellProps) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [xp, setXp] = useState<number | null>(null);
  const [userName, setUserName] = useState('Student');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) {
      router.replace('/login');
      return;
    }

    let active = true;
    getProfileMeCached()
      .then((res) => {
        if (!active || !res.data) return;
        setXp(res.data.statistics?.xp ?? 0);
        setUserName(formatDisplayName(res.data.displayName || res.data.username || 'Student'));
        setAvatarUrl(res.data.avatarUrl || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div
      className={`relative isolate bg-[#0F141E] text-[#E2E8F0] flex overflow-x-clip ${
        fullHeight ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      <AuroraBackground variant="app" />

      <UnifiedSidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        userDisplayName={userName}
        userAvatarUrl={avatarUrl}
      />

      <div
        className={`relative z-10 flex-1 min-w-0 flex flex-col ${
          fullHeight ? 'h-[100dvh] overflow-hidden' : ''
        }`}
      >
        <header
          className={`${
            fullHeight ? 'flex-none' : 'sticky top-0'
          } z-30 border-b border-white/[0.08] bg-[#131A27]/95 backdrop-blur-md px-4 sm:px-7 py-3.5`}
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-[#171E2E] border border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer shrink-0"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-heading text-base sm:text-xl font-bold text-[#E2E8F0] tracking-tight truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-[#94A3B8] mt-0.5 truncate">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {headerAction}
              {xp !== null && (
                <div className="hidden sm:inline-flex items-center gap-1.5 px-3 h-9 rounded-xl surface-3d-elevated border-[#E6CFA8]/25 text-xs font-semibold text-[#E6CFA8] tabular-nums transition-transform duration-200 hover:-translate-y-0.5">
                  <Zap className="w-3.5 h-3.5 text-[#E6CFA8]" />
                  {xp.toLocaleString()} XP
                </div>
              )}
              <Link
                href="/profile"
                className="hidden sm:inline-flex rounded-full ring-offset-[#131A27] hover:ring-2 hover:ring-[#7C9BFF]/40 transition-all"
                title="View profile"
              >
                <UserAvatar
                  name={userName}
                  src={avatarUrl}
                  size="sm"
                  borderTone="border-[#131A27]"
                />
              </Link>
            </div>
          </div>
        </header>

        <main
          className={
            fullHeight
              ? 'flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden p-0'
              : 'flex-1 min-w-0 px-4 sm:px-7 py-6'
          }
        >
          {fullHeight ? (
            <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              {children}
            </div>
          ) : (
            <PageTransition className="max-w-6xl mx-auto min-w-0">{children}</PageTransition>
          )}
        </main>
      </div>
    </div>
  );
}
