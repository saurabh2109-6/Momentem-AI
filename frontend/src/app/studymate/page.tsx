'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

/**
 * Unified single-dashboard app: /studymate redirects smoothly to the single /dashboard.
 */
export default function StudyMateRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/dashboard');
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#080B18] text-slate-300 gap-2 text-sm">
      <Loader2 className="w-4 h-4 animate-spin text-[#C4B5FD]" />
      Opening Momentum Dashboard...
    </div>
  );
}
