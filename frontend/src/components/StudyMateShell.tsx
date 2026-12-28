'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Menu } from 'lucide-react';
import { PageTransition } from '@/components/ui/MotionPrimitives';
import { UnifiedSidebar } from '@/components/UnifiedSidebar';

interface StudyMateShellProps {
  title: string;
  subtitle?: string;
  headerAction?: ReactNode;
  hideGlobalLanguageSelector?: boolean;
  children: ReactNode;
}

/**
 * Shared page shell wrapping the ONE single UnifiedSidebar used identically by /dashboard and all feature pages.
 */
export function StudyMateShell({
  title,
  subtitle,
  headerAction,
  children,
}: StudyMateShellProps) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) {
      router.replace('/auth');
    }
  }, [router]);

  return (
    <div className="relative isolate min-h-screen bg-[#0c0c0e] text-zinc-100 flex overflow-x-clip">
      <UnifiedSidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#0f0f12] px-4 sm:px-7 py-3.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-zinc-300 hover:text-white cursor-pointer shrink-0"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold text-white tracking-tight truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-zinc-400 mt-0.5 truncate">{subtitle}</p>
                )}
              </div>
            </div>
            {headerAction && (
              <div className="flex items-center gap-2 flex-wrap">{headerAction}</div>
            )}
          </div>
        </header>

        <main className="flex-1 min-w-0 px-4 sm:px-7 py-6">
          <PageTransition className="max-w-6xl mx-auto min-w-0">{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
