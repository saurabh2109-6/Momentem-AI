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
 * Shared Momentum authenticated shell wrapping the unified sidebar across feature routes.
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
  const [initials, setInitials] = useState('M');

  useEffect(() => {
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) {
      router.replace('/login');
      return;
    }

    let active = true;
    api
      .get('/profile/me')
      .then((res) => {
        if (!active || !res.data) return;
        setXp(res.data.statistics?.xp ?? 0);
        const name = res.data.displayName || res.data.username || 'M';
        setInitials(String(name).charAt(0).toUpperCase());
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className="relative isolate min-h-screen bg-[#101820] text-[#E8EEF1] flex overflow-x-clip">
      <AuroraBackground variant="app" />

      <UnifiedSidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#101820]/90 backdrop-blur-md px-4 sm:px-7 py-3.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-lg bg-[#15212B] border border-white/[0.08] text-[#91A4AE] hover:text-white cursor-pointer shrink-0"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="font-heading text-base sm:text-xl font-bold text-[#E8EEF1] tracking-tight truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-[#91A4AE] mt-0.5 truncate">{subtitle}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {headerAction}
              {xp !== null && (
                <div className="hidden sm:inline-flex items-center gap-1.5 px-3 h-9 border border-white/[0.1] bg-[#15212B] text-xs font-display font-semibold text-[#75C9C1]">
                  <Zap className="w-3.5 h-3.5 text-[#75C9C1]" />
                  {xp.toLocaleString()} XP
                </div>
              )}
              <Link
                href="/profile"
                className="hidden sm:flex w-9 h-9 rounded-full bg-[#24343E] border border-white/[0.14] items-center justify-center font-heading font-bold text-xs text-[#E8EEF1] hover:border-[#75C9C1]/60 transition-colors"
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
