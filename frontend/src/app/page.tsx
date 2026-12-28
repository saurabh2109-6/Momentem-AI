'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar,
  MessageSquare,
  TrendingUp,
  Sparkles,
  Users,
  Clock,
  ArrowRight,
  Lock,
  Activity,
  Swords,
  GraduationCap,
  Trophy,
  Flame,
  Zap,
  Globe,
} from 'lucide-react';
import Link from 'next/link';
import {
  AuroraBackground,
  AnimatedCounter,
  AnimatedProgressBar,
  RevealSection,
  SpotlightCard,
} from '@/components/ui/MotionPrimitives';

type PreviewTab = 'planner' | 'studymate' | 'battle' | 'chat' | 'analytics' | 'ai';

export default function Home() {
  const [activeTab, setActiveTab] = useState<PreviewTab>('studymate');
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    Promise.resolve().then(() => {
      setIsLoggedIn(Boolean(localStorage.getItem('momentum_token')));
    });
  }, []);

  const tabs: ReadonlyArray<{ id: PreviewTab; label: string; icon: typeof Calendar }> = [
    { id: 'planner', label: 'Dynamic Planner', icon: Calendar },
    { id: 'studymate', label: 'StudyMate Quizzes', icon: GraduationCap },
    { id: 'battle', label: '1v1 Live Battles', icon: Swords },
    { id: 'chat', label: 'E2EE Chat', icon: MessageSquare },
    { id: 'analytics', label: 'Analytics', icon: TrendingUp },
    { id: 'ai', label: 'AI Engine', icon: Sparkles },
  ];

  const mockData: Record<
    PreviewTab,
    { title: string; description: string; visual: React.ReactNode }
  > = {
    planner: {
      title: 'Your Day, Optimized.',
      description:
        'Schedule auto-arranged based on priorities and energy levels. Integrate habits, daily objectives, and past review analytics seamlessly.',
      visual: (
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.04] border border-white/10">
            <div className="flex items-center gap-3">
              <div className="w-1.5 h-8 rounded-full bg-indigo-400" />
              <div>
                <p className="text-sm font-semibold text-white">Polity Deep Revision</p>
                <p className="text-xs text-slate-400">09:00 AM - 10:30 AM</p>
              </div>
            </div>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-bold">
              High
            </span>
          </div>
          <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.04] border border-white/10">
            <div className="flex items-center gap-3">
              <div className="w-1.5 h-8 rounded-full bg-emerald-400" />
              <div>
                <p className="text-sm font-semibold text-white">Cardio &amp; Mindfulness</p>
                <p className="text-xs text-slate-400">11:00 AM - 12:00 PM</p>
              </div>
            </div>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
              Done
            </span>
          </div>
          <AnimatedProgressBar
            value={72}
            max={100}
            tone="emerald"
            label="Daily Completion"
            sublabel="5 / 7 tasks"
            delay={0.05}
          />
        </div>
      ),
    },
    studymate: {
      title: 'AI Exam Prep Engine.',
      description:
        'Pick UPSC CSE, GATE CSE, JEE, NEET, SSC, Banking, or University Semesters and practice structured original AI questions in English & Hindi.',
      visual: (
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.04] border border-white/10">
            <div>
              <p className="text-xs text-indigo-300 font-bold">GATE CSE · Algorithms</p>
              <p className="text-sm font-semibold text-white mt-0.5">
                Dynamic Programming &amp; Shortest Paths
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-purple-200 text-[11px] font-bold">
              HARD · +30 XP
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25 text-emerald-300 font-medium">
              ✓ MCQ &amp; Numericals
            </div>
            <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/25 text-sky-300 font-medium">
              ✓ English ⇄ Hindi Questions
            </div>
          </div>
          <AnimatedProgressBar
            value={86}
            max={100}
            tone="primary"
            label="Quiz Mastery XP"
            sublabel="Lv.12 · 2,420 XP"
            delay={0.05}
          />
        </div>
      ),
    },
    battle: {
      title: 'Real-Time 1v1 Quiz Battles.',
      description:
        'Challenge accepted friends over Socket.IO with identical AI questions, synchronized timers, and live speed-bonus leaderboards.',
      visual: (
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.04] border border-white/10">
            <div>
              <p className="text-[11px] text-slate-400">Player A</p>
              <p className="text-sm font-bold text-white">@saurabh · 145 pts</p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/30 text-fuchsia-300 text-xs font-black">
              VS
            </span>
            <div className="text-right">
              <p className="text-[11px] text-slate-400">Player B</p>
              <p className="text-sm font-bold text-emerald-300">@aarav · Ready</p>
            </div>
          </div>
          <AnimatedProgressBar
            value={60}
            max={100}
            tone="fuchsia"
            label="Question 6 / 10 · Server Clock Synced"
            sublabel="12s left"
            delay={0.05}
          />
        </div>
      ),
    },
    chat: {
      title: 'Absolute Privacy.',
      description:
        'Secure communication using the Double Ratchet Protocol. End-to-end encrypted messaging, voice notes, and media sharing.',
      visual: (
        <div className="space-y-3">
          <div className="flex justify-start">
            <div className="max-w-[82%] p-3 rounded-2xl rounded-tl-sm bg-white/[0.05] border border-white/10 text-xs text-slate-200">
              <p className="text-[11px] text-indigo-300 font-bold mb-1">Sarah Jenkins</p>
              <p>Did you check today&apos;s Polity revision sprint? Ready for a 1v1?</p>
            </div>
          </div>
          <div className="flex justify-end">
            <div className="max-w-[82%] p-3 rounded-2xl rounded-tr-sm bg-gradient-to-r from-indigo-500 to-purple-500 text-white text-xs">
              <p>Just locked it in. Send the battle invite!</p>
              <span className="text-[10px] text-white/75 block mt-1 text-right">
                E2EE Secured
              </span>
            </div>
          </div>
        </div>
      ),
    },
    analytics: {
      title: 'Track, Predict, Succeed.',
      description:
        'Visual progress bars, consistency scores, streak counters, and burnout detection built from your real activity.',
      visual: (
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 text-center">
              <p className="text-2xl font-extrabold text-indigo-300">94%</p>
              <p className="text-[11px] text-slate-400">Consistency Score</p>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 text-center">
              <p className="text-2xl font-extrabold text-emerald-300">12 Days</p>
              <p className="text-[11px] text-slate-400">Longest Streak</p>
            </div>
          </div>
          <AnimatedProgressBar
            value={25}
            max={100}
            tone="emerald"
            label="Burnout Risk Index"
            sublabel="Low · Optimal"
            delay={0.05}
          />
        </div>
      ),
    },
    ai: {
      title: 'AI-Powered Productivity.',
      description:
        'Goal recommendations, schedule optimization, topic explanations, and tailored revision plans powered directly by Momentum AI.',
      visual: (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-400/25 flex gap-3 items-start">
            <Sparkles className="w-5 h-5 text-indigo-300 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-white">AI Optimization Suggestion</p>
              <p className="text-xs text-slate-300 mt-1">
                Scheduling &quot;Algorithms &amp; DP&quot; at 09:30 AM boosts your accuracy by an
                estimated 18%.
              </p>
            </div>
          </div>
          <AnimatedProgressBar
            value={91}
            max={100}
            tone="cyan"
            label="Predicted Readiness"
            sublabel="91% Ready"
            delay={0.05}
          />
        </div>
      ),
    },
  };

  const features = [
    {
      title: 'Intuitive Planning Engine',
      desc: 'Organize tasks with Daily, Weekly, and Past-Day read-only review timelines, priorities, and animated progress bars.',
      icon: Calendar,
      tone: 'text-indigo-300 bg-indigo-500/15 border-indigo-400/25',
      spotlight: 'rgba(99, 102, 241, 0.22)',
      href: '/dashboard',
      cta: 'Open Planner',
      span: 'lg:col-span-2',
    },
    {
      title: '1v1 Multiplayer Battles',
      desc: 'Compete live over Socket.IO with identical AI questions, synchronized server clocks, and speed bonuses.',
      icon: Swords,
      tone: 'text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-400/25',
      spotlight: 'rgba(217, 70, 239, 0.22)',
      href: '/studymate/challenges',
      cta: 'Challenge Friends',
      span: 'lg:col-span-1',
    },
    {
      title: 'AI Exam Question Engine',
      desc: 'Prepare for UPSC, GATE, JEE, NEET, SSC, Banking, and University exams with validated AI questions in English & Hindi.',
      icon: GraduationCap,
      tone: 'text-sky-300 bg-sky-500/15 border-sky-400/25',
      spotlight: 'rgba(56, 189, 248, 0.22)',
      href: '/studymate/solo',
      cta: 'Start Solo Quiz',
      span: 'lg:col-span-1',
    },
    {
      title: 'XP, Streaks & Leaderboards',
      desc: 'Earn XP, climb Global/Friends/Weekly/Monthly rankings, maintain study streaks, and unlock achievement badges.',
      icon: Trophy,
      tone: 'text-amber-300 bg-amber-500/15 border-amber-400/25',
      spotlight: 'rgba(245, 158, 11, 0.22)',
      href: '/leaderboard',
      cta: 'View Standings',
      span: 'lg:col-span-2',
    },
    {
      title: 'End-to-End Encrypted Chat',
      desc: 'Chat securely with friends using the Double Ratchet Protocol with locally encrypted messages and media.',
      icon: Lock,
      tone: 'text-purple-300 bg-purple-500/15 border-purple-400/25',
      spotlight: 'rgba(168, 85, 247, 0.22)',
      href: '/friends',
      cta: 'Open Network',
      span: 'lg:col-span-1',
    },
    {
      title: 'AI Study Tutor',
      desc: 'Simplify difficult concepts, create revision notes, analyze mistakes, and build exam plans on demand.',
      icon: Sparkles,
      tone: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/25',
      spotlight: 'rgba(16, 185, 129, 0.22)',
      href: '/studymate/ai',
      cta: 'Study with AI',
      span: 'lg:col-span-1',
    },
    {
      title: 'Consistency Analytics',
      desc: 'Monitor streaks, productivity percentages, completion trends, and burnout risk indicators in real time.',
      icon: Activity,
      tone: 'text-pink-300 bg-pink-500/15 border-pink-400/25',
      spotlight: 'rgba(236, 72, 153, 0.2)',
      href: '/dashboard',
      cta: 'View Analytics',
      span: 'lg:col-span-1',
    },
  ];

  return (
    <div className="relative isolate flex flex-col flex-1 overflow-x-hidden bg-[#030612]">
      <AuroraBackground variant="hero" />

      {/* Navigation Header */}
      <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#040714]/94">
        <div className="max-w-7xl mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-sky-400 flex items-center justify-center font-black text-white shadow-lg shadow-indigo-500/30 animate-pulse-glow group-hover:scale-105 transition-transform">
              M
            </div>
            <span className="font-extrabold text-lg sm:text-xl tracking-tight text-white">
              MOMENTUM
            </span>
          </Link>

          <div className="flex items-center gap-2.5 sm:gap-3.5">
            {isLoggedIn ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/studymate"
                  className="btn-shimmer px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-indigo-500/25 flex items-center gap-1.5"
                >
                  <GraduationCap className="w-4 h-4" />
                  StudyMate AI
                </Link>
                <Link
                  href="/dashboard"
                  className="px-4 py-2 rounded-xl bg-white text-slate-950 font-semibold text-xs sm:text-sm hover:bg-white/90 transition-colors flex items-center gap-1.5"
                >
                  Planner
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <>
                <Link
                  href="/auth"
                  className="text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors px-2"
                >
                  Sign In
                </Link>
                <Link
                  href="/auth?mode=register"
                  className="btn-shimmer px-4 py-2 rounded-xl bg-white text-slate-950 font-bold text-xs sm:text-sm hover:bg-slate-100 transition-all shadow-lg hover:shadow-white/10"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 pt-16 sm:pt-24 pb-16 px-5 sm:px-6 max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-6 text-center lg:text-left space-y-6"
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.05] border border-white/10 text-xs text-slate-200 backdrop-blur-md shadow-inner">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-400" />
            </span>
            <span>Momentum — Planner, AI Study &amp; Live Battles</span>
          </div>

          <h1 className="text-4xl sm:text-5xl xl:text-6xl font-extrabold tracking-tight leading-[1.07] text-white">
            Plan your day.
            <br />
            <span className="gradient-text-kinetic">Master your exams.</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-400 leading-relaxed max-w-xl mx-auto lg:mx-0">
            Combine adaptive daily planning, progress tracking, and encrypted chat with
            AI-powered quizzes, XP gaming progression, leaderboards, and live 1v1 friend
            battles.
          </p>

          <div className="flex flex-col sm:flex-row gap-3.5 justify-center lg:justify-start pt-2">
            <Link
              href={isLoggedIn ? '/studymate' : '/auth?mode=register'}
              className="btn-shimmer whitespace-nowrap px-7 py-3.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 animate-gradient-x text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-[0_12px_36px_rgba(99,102,241,0.38)] hover:scale-[1.02] transition-transform group"
            >
              {isLoggedIn ? 'Launch StudyMate AI' : 'Start Studying Free'}
              <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link
              href={isLoggedIn ? '/dashboard' : '#features'}
              className="whitespace-nowrap px-7 py-3.5 rounded-2xl bg-white/[0.05] border border-white/15 text-white font-semibold text-sm sm:text-base hover:bg-white/[0.1] hover:border-white/25 transition-all flex items-center justify-center gap-2 backdrop-blur-md"
            >
              {isLoggedIn ? 'Open Daily Planner' : 'Explore Features'}
            </Link>
          </div>
        </motion.div>

        {/* Interactive Animated Showcase Window */}
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-6 w-full max-w-xl mx-auto lg:max-w-none relative"
        >
          {/* Floating Glow Badges */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-surface-elevated text-[11px] font-bold text-orange-300 absolute -top-4 -right-3 z-20 animate-float">
            <Flame className="w-3.5 h-3.5" /> 14-Day Streak
          </div>
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-surface-elevated text-[11px] font-bold text-purple-300 absolute -bottom-4 -left-3 z-20 animate-float-delayed">
            <Zap className="w-3.5 h-3.5" /> +30 XP Earned
          </div>

          <div className="glass-surface-elevated p-5 sm:p-6 rounded-3xl relative overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-indigo-400 via-purple-400 to-transparent animate-gradient-x" />

            {/* Window chrome */}
            <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-5">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-rose-500/80" />
                <div className="w-3 h-3 rounded-full bg-amber-400/80" />
                <div className="w-3 h-3 rounded-full bg-emerald-400/80" />
              </div>
              <span className="text-[11px] text-slate-400 font-mono">arena.momentum.app</span>
            </div>

            {/* Sliding layoutId Tab Pills */}
            <div className="flex gap-1.5 border-b border-white/[0.08] pb-3.5 mb-5 overflow-x-auto no-scrollbar">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors z-10 cursor-pointer ${
                      isActive ? 'text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="hero-preview-tab"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-500 shadow-md shadow-indigo-500/30 -z-10"
                      />
                    )}
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Animated Preview Body */}
            <div className="min-h-[210px] flex flex-col justify-between">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-4"
                >
                  <div>
                    <h3 className="text-lg font-bold text-white">{mockData[activeTab].title}</h3>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {mockData[activeTab].description}
                    </p>
                  </div>
                  <div className="bg-black/30 rounded-2xl p-4 border border-white/[0.08]">
                    {mockData[activeTab].visual}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Animated Stats Strip */}
      <RevealSection className="relative z-10 px-5 sm:px-6 max-w-7xl mx-auto w-full pb-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: 'Pre-Seeded Exams', value: 10, suffix: '+', icon: GraduationCap, tone: 'text-indigo-300' },
            { label: 'Question Languages', value: 2, suffix: ' EN/HI', icon: Globe, tone: 'text-sky-300' },
            { label: 'Max Battle Players', value: 2, suffix: ' Live', icon: Swords, tone: 'text-fuchsia-300' },
            { label: 'XP Per Hard Answer', value: 30, suffix: ' pts', icon: Zap, tone: 'text-amber-300' },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <SpotlightCard key={stat.label} className="p-4 sm:p-5 text-center">
                <Icon className={`w-5 h-5 mx-auto mb-2 ${stat.tone}`} />
                <p className="text-2xl sm:text-3xl font-extrabold text-white font-mono">
                  <AnimatedCounter value={stat.value} suffix={stat.suffix} />
                </p>
                <p className="text-[11px] sm:text-xs text-slate-400 mt-1">{stat.label}</p>
              </SpotlightCard>
            );
          })}
        </div>
      </RevealSection>

      {/* Bento Features Grid */}
      <section id="features" className="relative z-10 py-16 px-5 sm:px-6 max-w-7xl mx-auto w-full space-y-12">
        <RevealSection className="text-center space-y-3">
          <span className="inline-block px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-400/25 text-xs font-bold text-indigo-300">
            Unified Ecosystem
          </span>
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white">
            Designed for <span className="gradient-text-kinetic">Peak Performance</span>
          </h2>
          <p className="text-slate-400 max-w-2xl mx-auto text-sm sm:text-base">
            Daily planning, gamified XP systems, AI-generated exams, and real-time multiplayer
            battles — built into one cohesive animated workspace.
          </p>
        </RevealSection>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <RevealSection key={feat.title} delay={idx * 0.05} className={feat.span}>
                <SpotlightCard
                  spotlightColor={feat.spotlight}
                  className="p-6 h-full flex flex-col justify-between"
                >
                  <div className="space-y-4">
                    <div
                      className={`w-12 h-12 rounded-2xl border flex items-center justify-center group-hover:scale-110 transition-transform duration-300 ${feat.tone}`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <h3 className="text-xl font-bold text-white">{feat.title}</h3>
                    <p className="text-sm text-slate-400 leading-relaxed">{feat.desc}</p>
                  </div>
                  <Link
                    href={isLoggedIn ? feat.href : '/auth?mode=register'}
                    className="pt-6 inline-flex items-center gap-1.5 text-xs font-bold text-indigo-300 hover:text-white transition-colors group/link"
                  >
                    {feat.cta}
                    <ArrowRight className="w-3.5 h-3.5 group-hover/link:translate-x-1 transition-transform" />
                  </Link>
                </SpotlightCard>
              </RevealSection>
            );
          })}
        </div>

        {/* Extra Highlight Row */}
        <RevealSection className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
          <SpotlightCard className="p-6 flex items-start gap-4" spotlightColor="rgba(250,204,21,0.16)">
            <div className="w-11 h-11 rounded-2xl bg-yellow-500/15 border border-yellow-400/25 flex items-center justify-center text-yellow-300 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white">Social Accountability</h3>
              <p className="text-sm text-slate-400 mt-1">
                Connect via Friend Codes or usernames, track online status, and compare streaks on
                friends leaderboards.
              </p>
            </div>
          </SpotlightCard>
          <SpotlightCard className="p-6 flex items-start gap-4" spotlightColor="rgba(59,130,246,0.18)">
            <div className="w-11 h-11 rounded-2xl bg-blue-500/15 border border-blue-400/25 flex items-center justify-center text-blue-300 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white">Past-Day Archives &amp; Smart Reminders</h3>
              <p className="text-sm text-slate-400 mt-1">
                Keep completed tasks visible until midnight rollover, then review past planning
                progress percentages anytime.
              </p>
            </div>
          </SpotlightCard>
        </RevealSection>
      </section>

      {/* Bottom CTA Banner */}
      <RevealSection className="relative z-10 px-5 sm:px-6 max-w-7xl mx-auto w-full pb-20">
        <div className="relative overflow-hidden rounded-3xl glass-surface-elevated p-8 sm:p-12 text-center space-y-5">
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-purple-400 via-sky-400 to-transparent animate-gradient-x" />
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Ready to build unstoppable momentum?
          </h2>
          <p className="text-sm sm:text-base text-slate-400 max-w-xl mx-auto">
            Create your account in seconds, verify with email OTP, and unlock your daily planner
            plus live StudyMate AI battles.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href={isLoggedIn ? '/studymate' : '/auth?mode=register'}
              className="btn-shimmer px-7 py-3.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500 animate-gradient-x text-white font-bold text-sm shadow-lg shadow-indigo-500/30 inline-flex items-center gap-2"
            >
              {isLoggedIn ? 'Enter Workspace' : 'Create Free Account'}
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/auth"
              className="px-7 py-3.5 rounded-2xl bg-white/[0.06] border border-white/15 text-white font-semibold text-sm hover:bg-white/[0.12] transition-colors"
            >
              Sign In
            </Link>
          </div>
        </div>
      </RevealSection>

      {/* Footer */}
      <footer className="relative z-10 mt-auto border-t border-white/[0.08] py-10 px-6 bg-[#040714]/95">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-500 to-sky-400 flex items-center justify-center font-black text-xs text-white">
              M
            </div>
            <span className="font-extrabold tracking-tight text-white text-sm">
              MOMENTUM
            </span>
          </div>
          <p className="text-xs text-slate-400">
            © {new Date().getFullYear()} Momentum. Built to production-grade standards.
          </p>
        </div>
      </footer>
    </div>
  );
}
