'use client';

import Link from 'next/link';
import { ArrowLeft, Calendar, Swords } from 'lucide-react';
import { StudyMateShell } from '@/components/StudyMateShell';

/**
 * Global Leaderboard is temporarily paused per product direction.
 * Backend endpoint remains intact so it can be re-enabled cleanly later.
 */
export default function LeaderboardPausedPage() {
  return (
    <StudyMateShell
      title="Standings"
      subtitle="Global rankings are currently paused while we focus on daily progress"
    >
      <div className="max-w-xl mx-auto mt-10 rounded-3xl border border-[#FFFFFF]/10 bg-[#131A27] p-8 sm:p-10 text-center space-y-5 shadow-[0_18px_40px_rgba(4,8,16,0.35)]">
        <div className="w-14 h-14 rounded-2xl bg-[#171E2E] border border-[#7C9BFF]/25 flex items-center justify-center text-[#7C9BFF] mx-auto">
          <Swords className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h2 className="font-heading text-xl font-bold text-[#E2E8F0]">
            Global Leaderboard is paused for now
          </h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Focus on your own momentum, daily tasks, and friendly 1v1 quiz matches. Personal
            progress and battle history remain available anytime.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 px-5 h-10 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Dashboard
          </Link>
          <Link
            href="/dashboard?view=calendar"
            className="inline-flex items-center gap-2 px-5 h-10 rounded-xl bg-[#171E2E] border border-[#FFFFFF]/12 hover:border-[#7C9BFF]/40 text-[#E2E8F0] text-xs font-semibold transition-colors"
          >
            <Calendar className="w-3.5 h-3.5 text-[#93AEFF]" />
            Open Calendar
          </Link>
        </div>
      </div>
    </StudyMateShell>
  );
}
