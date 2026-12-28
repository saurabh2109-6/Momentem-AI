'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Menu, Zap } from 'lucide-react';
import { api } from '@/utils/api';
import { AuroraBackground, PageTransition } from '@/components/ui/MotionPrimitives';
import { UnifiedSidebar } from '@/components/UnifiedSidebar';

interface StudyMateShellProps {
  title: string;
  subtitle?: string;
  headerAction?: ReactNode;
  hideGlobalLanguageSelector?: boolean;
  children: ReactNode;
}

/**
 * Shared Midnight Aurora shell wrapping the single UnifiedSidebar across feature pages.
 */
export function StudyMateShell({
  title,
  subtitle,
  headerAction,
  children,
}: StudyMateShellProps) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [xp, setXp] = useState<number | null>(null);
  const [initials, setInitials] = useState('S');

  useEffect(() => {
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) {
      router.replace('/auth');
      return;
    }

    let active = true;
    api
      .get('/profile/me')
      .then((res) => {
        if (!active || !res.data) return;
        setXp(res.data.statistics?.xp ?? 0);
        const name = res.data.displayName || res.data.username || 'S';
        setInitials(String(name).charAt(0).toUpperCase());
      })
      .catch(() => {
        // silent
      });
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className="relative isolate min-h-screen bg-[#080B18] text-[#F8FAFC] flex overflow-x-clip">
      <AuroraBackground variant="app" />

      <UnifiedSidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#101528]/92 backdrop-blur-md px-4 sm:px-7 py-3.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-[#151C32] border border-white/[0.08] text-[#CBD5E1] hover:text-white cursor-pointer shrink-0"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-heading text-base sm:text-xl font-bold text-[#F8FAFC] tracking-tight truncate">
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
                <div className="hidden sm:inline-flex items-center gap-1.5 px-3 h-9 rounded-xl bg-[#151C32] border border-[#8B5CF6]/25 text-xs font-display font-semibold text-[#C4B5FD]">
                  <Zap className="w-3.5 h-3.5 text-[#22D3EE]" />
                  {xp.toLocaleString()} XP
                </div>
              )}
              <Link
                href="/profile"
                className="hidden sm:flex w-9 h-9 rounded-full bg-gradient-to-br from-[#8B5CF6] to-[#6366F1] border border-white/15 items-center justify-center font-heading font-bold text-xs text-white hover:scale-105 transition-transform"
                title="View profile"
              >
                {initials}
              </Link>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 sm:px-7 py-6">
          <PageTransition className="max-w-6xl mx-auto min-w-0">{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
