'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

export default function ExamSelectorRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/studymate/solo');
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#070916] text-slate-300 gap-2 text-sm">
      <Loader2 className="w-4 h-4 animate-spin text-[#C4B5FD]" />
      Redirecting to Quiz Setup...
    </div>
  );
}
