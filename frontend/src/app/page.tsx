'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  Menu,
  MessageSquare,
  Shield,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  AnimatedCounter,
  AnimatedProgressBar,
  AuroraBackground,
  GlassCard,
  MA_EASE,
  SectionReveal,
} from '@/components/ui/MotionPrimitives';

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Leaderboard', href: '/leaderboard' },
  { label: 'About', href: '#why' },
];

const FEATURES = [
  {
    icon: Sparkles,
    title: 'AI-Powered Questions',
    desc: 'Generate fresh, exam-relevant MCQs, numericals, and conceptual problems in English or Hindi tailored to your exact syllabus.',
    accent: 'text-[#C4B5FD] bg-[#8B5CF6]/15 border-[#8B5CF6]/30',
  },
  {
    icon: Swords,
    title: 'Real-Time Quiz Battles',
    desc: 'Face off 1v1 on identical questions with synchronized server clocks, live progress tracking, and instant speed bonuses.',
    accent: 'text-[#22D3EE] bg-[#22D3EE]/12 border-[#22D3EE]/30',
  },
  {
    icon: Users,
    title: 'Challenge Your Friends',
    desc: 'Send instant battle invitations, see who is online right now, chat directly, and connect over voice or video calls.',
    accent: 'text-[#C4B5FD] bg-[#6366F1]/15 border-[#6366F1]/30',
  },
  {
    icon: Target,
    title: 'Three Difficulty Levels',
    desc: 'Choose Easy, Medium, or Hard — or enable Progressive Mode to automatically adapt difficulty as your accuracy climbs.',
    accent: 'text-[#22C55E] bg-[#22C55E]/12 border-[#22C55E]/30',
  },
  {
    icon: BarChart3,
    title: 'Performance Analytics',
    desc: 'Track accuracy trends, daily focus completion, habit streaks, weak topics, and burnout signals in one clean overview.',
    accent: 'text-[#F59E0B] bg-[#F59E0B]/12 border-[#F59E0B]/30',
  },
  {
    icon: Trophy,
    title: 'Global Leaderboards',
    desc: 'Earn XP on every question, unlock achievement badges, and climb Global, Friends, Weekly, and Monthly rankings.',
    accent: 'text-[#22D3EE] bg-[#6366F1]/15 border-[#22D3EE]/25',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Select your exam',
    desc: 'Enter any course or exam — UPSC, GATE, JEE, NEET, SSC, Banking, or university semesters.',
    icon: GraduationCap,
  },
  {
    step: '02',
    title: 'Choose your topic',
    desc: 'Pick subjects, specific topics, difficulty tier, question count, and English or Hindi.',
    icon: BookOpen,
  },
  {
    step: '03',
    title: 'Challenge your friend',
    desc: 'Invite a friend from your searchable popup list and launch a synchronized battle room.',
    icon: Swords,
  },
  {
    step: '04',
    title: 'Compete and improve',
    desc: 'Review detailed explanations, earn XP, keep your streak alive, and climb the board.',
    icon: Trophy,
  },
];

const PREVIEW_LEADERS = [
  { rank: 1, name: 'Aarav Mehta', xp: 4820, acc: 94 },
  { rank: 2, name: 'Ananya Verma', xp: 4410, acc: 91 },
  { rank: 3, name: 'Rohan Kulkarni', xp: 4195, acc: 89 },
];

export default function Home() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    setIsLoggedIn(Boolean(localStorage.getItem('momentum_token')));
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div id="home" className="relative isolate min-h-screen flex flex-col bg-[#080B18] text-[#F8FAFC] overflow-x-clip">
      <AuroraBackground variant="hero" />

      {/* Floating Sticky Navbar */}
      <header
        className={`sticky top-0 z-50 transition-all duration-300 ${
          scrolled
            ? 'bg-[#080B18]/90 backdrop-blur-md border-b border-white/[0.08] shadow-[0_8px_28px_rgba(4,6,16,0.45)]'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-[72px] flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#22D3EE] flex items-center justify-center font-heading font-extrabold text-sm text-white shadow-[0_6px_18px_rgba(139,92,246,0.35)] group-hover:scale-105 transition-transform">
              S
            </div>
            <div className="leading-none">
              <span className="font-heading font-bold text-base tracking-tight text-[#F8FAFC] block">
                StudyMate AI
              </span>
              <span className="text-[10px] font-medium text-[#94A3B8]">
                by Momentum
              </span>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#101528]/70 px-2 py-1.5 shrink-0">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="px-3.5 py-1.5 rounded-full text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            {isLoggedIn ? (
              <Link
                href="/dashboard"
                className="btn-shimmer inline-flex items-center gap-2 px-4 h-10 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Open Workspace <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-3.5 h-10 inline-flex items-center text-xs font-semibold text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  Login
                </Link>
                <Link
                  href="/signup"
                  className="btn-shimmer inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Get Started <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-2 rounded-xl border border-white/[0.1] bg-[#151C32] text-[#F8FAFC] cursor-pointer shrink-0"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Nav Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/75"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: MA_EASE }}
              className="relative ml-auto w-72 max-w-[85vw] h-full bg-[#101528] border-l border-white/[0.08] p-5 flex flex-col gap-6 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <span className="font-heading font-bold text-base text-white">StudyMate AI</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex flex-col gap-1">
                {NAV_LINKS.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="px-3.5 py-2.5 rounded-xl text-sm font-medium text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
              <div className="mt-auto space-y-2.5">
                {isLoggedIn ? (
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] text-white text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    Open Workspace <ArrowRight className="w-4 h-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full h-11 rounded-xl border border-white/[0.12] bg-[#151C32] text-white text-sm font-semibold flex items-center justify-center"
                    >
                      Login
                    </Link>
                    <Link
                      href="/signup"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full h-11 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] text-white text-sm font-semibold flex items-center justify-center gap-2"
                    >
                      Get Started <ArrowRight className="w-4 h-4" />
                    </Link>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Hero Section */}
      <section className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 pt-12 sm:pt-20 pb-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: MA_EASE }}
          className="lg:col-span-6 space-y-6 text-center lg:text-left"
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 text-xs font-medium text-[#C4B5FD]">
            <Zap className="w-3.5 h-3.5 text-[#22D3EE]" />
            <span>AI Exam Prep · 1v1 Battles · Daily Planner</span>
          </div>

          <h1 className="font-heading text-4xl sm:text-5xl xl:text-[3.5rem] font-extrabold tracking-tight leading-[1.08] text-[#F8FAFC]">
            Study Smarter.{' '}
            <span className="gradient-text-kinetic">Compete Harder.</span>{' '}
            Achieve More.
          </h1>

          <p className="text-base sm:text-lg text-[#94A3B8] leading-relaxed max-w-xl mx-auto lg:mx-0">
            Turn your preparation into an exciting competition. Challenge your friends,
            practice with AI-powered questions, and become better every day.
          </p>

          <div className="flex flex-col sm:flex-row gap-3.5 justify-center lg:justify-start pt-1">
            <Link
              href={isLoggedIn ? '/dashboard' : '/signup'}
              className="btn-shimmer inline-flex items-center justify-center gap-2 px-7 h-12 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] text-white font-semibold text-sm sm:text-base shadow-[0_10px_30px_rgba(139,92,246,0.32)]"
            >
              Start Learning Free
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href={isLoggedIn ? '/studymate/challenges' : '/signup'}
              className="inline-flex items-center justify-center gap-2 px-7 h-12 rounded-xl border border-white/[0.12] bg-[#151C32] hover:bg-[#1C2540] hover:border-[#22D3EE]/40 text-[#F8FAFC] font-semibold text-sm sm:text-base transition-colors"
            >
              <Swords className="w-4 h-4 text-[#22D3EE]" />
              Challenge a Friend
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-5 pt-3 text-xs text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
              English &amp; Hindi Questions
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
              Real-Time 1v1 Sync
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
              Unified Daily Planner
            </span>
          </div>
        </motion.div>

        {/* Custom CSS Product Composition (No Stock Images) */}
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.08, ease: MA_EASE }}
          className="lg:col-span-6 relative max-w-xl w-full mx-auto lg:max-w-none"
        >
          {/* Floating Achievement Badge */}
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#F59E0B]/35 bg-[#151C32] text-xs font-semibold text-[#F59E0B] shadow-xl absolute -top-4 right-4 z-20 animate-float">
            <Flame className="w-3.5 h-3.5" /> 14-Day Streak
          </div>

          {/* Floating Timer Chip */}
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#22D3EE]/35 bg-[#151C32] text-xs font-display font-bold text-[#22D3EE] shadow-xl absolute -bottom-4 left-4 z-20 animate-float-delayed">
            <Clock className="w-3.5 h-3.5" /> 00:24 · Live Battle
          </div>

          {/* Main Dashboard Preview Window */}
          <div className="glass-surface-elevated rounded-3xl p-5 sm:p-6 space-y-5 relative overflow-hidden">
            <div className="flex items-center justify-between pb-3.5 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E]/80" />
              </div>
              <span className="font-display text-[11px] font-medium text-[#94A3B8]">
                Live Arena Preview
              </span>
            </div>

            {/* Sample Question Card */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#101528] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2.5 py-1 rounded-full bg-[#8B5CF6]/15 border border-[#8B5CF6]/30 text-[11px] font-semibold text-[#C4B5FD]">
                  GATE CSE · Algorithms
                </span>
                <span className="font-display text-xs font-bold text-[#F59E0B]">
                  HARD · +30 XP
                </span>
              </div>
              <p className="text-sm font-medium text-[#F8FAFC] leading-relaxed">
                Which algorithm finds shortest paths in a graph with negative edge weights
                and detects negative cycles?
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="px-3 py-2 rounded-xl border border-white/[0.08] bg-[#151C32] text-[#94A3B8]">
                  A. Dijkstra&apos;s Algorithm
                </div>
                <div className="px-3 py-2 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/12 text-[#22C55E] font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  B. Bellman-Ford
                </div>
              </div>
            </div>

            {/* Compact Leaderboard + Progress Preview */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="rounded-2xl border border-white/[0.08] bg-[#101528] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-wider">
                    Top Standings
                  </span>
                  <Trophy className="w-3.5 h-3.5 text-[#F59E0B]" />
                </div>
                {PREVIEW_LEADERS.map((p) => (
                  <div key={p.rank} className="flex items-center justify-between text-xs gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="font-display font-bold text-[#C4B5FD] w-4">
                        #{p.rank}
                      </span>
                      <span className="text-[#F8FAFC] truncate">{p.name}</span>
                    </span>
                    <span className="font-display font-semibold text-[#22D3EE] shrink-0">
                      {p.xp.toLocaleString()} XP
                    </span>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#101528] p-3.5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-wider">
                    Daily Progress
                  </span>
                  <Award className="w-3.5 h-3.5 text-[#8B5CF6]" />
                </div>
                <AnimatedProgressBar
                  value={84}
                  max={100}
                  tone="fuchsia"
                  label="Accuracy Rate"
                  sublabel="84%"
                  heightClass="h-2"
                />
                <AnimatedProgressBar
                  value={68}
                  max={100}
                  tone="emerald"
                  label="Daily Focus Goal"
                  sublabel="5 / 7"
                  heightClass="h-2"
                />
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Metrics Strip */}
      <SectionReveal className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 pb-14">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          {[
            { label: 'Exam Templates', value: 10, suffix: '+', color: 'text-[#C4B5FD]' },
            { label: 'Difficulty Tiers', value: 3, suffix: ' Modes', color: 'text-[#22D3EE]' },
            { label: 'Question Languages', value: 2, suffix: ' EN/HI', color: 'text-[#22C55E]' },
            { label: 'XP Per Hard Q', value: 30, suffix: ' pts', color: 'text-[#F59E0B]' },
          ].map((stat) => (
            <GlassCard key={stat.label} className="p-5 text-center">
              <p className={`text-2xl sm:text-3xl font-bold ${stat.color}`}>
                <AnimatedCounter value={stat.value} suffix={stat.suffix} />
              </p>
              <p className="text-xs text-[#94A3B8] mt-1">{stat.label}</p>
            </GlassCard>
          ))}
        </div>
      </SectionReveal>

      {/* Features Section */}
      <section id="features" className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 py-16 space-y-12">
        <SectionReveal className="text-center space-y-3 max-w-2xl mx-auto">
          <span className="inline-block px-3 py-1 rounded-full bg-[#8B5CF6]/12 border border-[#8B5CF6]/30 text-xs font-semibold text-[#C4B5FD]">
            Platform Features
          </span>
          <h2 className="font-heading text-3xl sm:text-4xl font-bold text-[#F8FAFC] tracking-tight">
            Built for Focused, Competitive Preparation
          </h2>
          <p className="text-sm sm:text-base text-[#94A3B8]">
            Everything you need to plan your day, practice smartly, and race friends toward
            higher exam scores.
          </p>
        </SectionReveal>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((feat, i) => {
            const Icon = feat.icon;
            return (
              <SectionReveal key={feat.title} delay={i * 0.05}>
                <GlassCard hoverLift className="p-6 h-full space-y-4">
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center ${feat.accent}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-heading text-lg font-bold text-[#F8FAFC]">{feat.title}</h3>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">{feat.desc}</p>
                </GlassCard>
              </SectionReveal>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 py-16 space-y-12">
        <SectionReveal className="text-center space-y-3 max-w-2xl mx-auto">
          <span className="inline-block px-3 py-1 rounded-full bg-[#22D3EE]/12 border border-[#22D3EE]/30 text-xs font-semibold text-[#22D3EE]">
            How It Works
          </span>
          <h2 className="font-heading text-3xl sm:text-4xl font-bold text-[#F8FAFC] tracking-tight">
            From Setup to Battle in Four Steps
          </h2>
        </SectionReveal>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <SectionReveal key={s.step} delay={i * 0.06}>
                <GlassCard hoverLift className="p-6 h-full flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-2xl font-bold text-[#8B5CF6]">
                      {s.step}
                    </span>
                    <div className="w-9 h-9 rounded-lg bg-[#1C2540] border border-white/[0.08] flex items-center justify-center text-[#22D3EE]">
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <h3 className="font-heading text-base font-bold text-[#F8FAFC]">{s.title}</h3>
                    <p className="text-xs text-[#94A3B8] leading-relaxed mt-1.5">{s.desc}</p>
                  </div>
                </GlassCard>
              </SectionReveal>
            );
          })}
        </div>
      </section>

      {/* Why StudyMate AI (Unified Workspace) */}
      <section id="why" className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 py-16">
        <SectionReveal className="glass-surface-elevated rounded-3xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="space-y-5">
            <span className="inline-block px-3 py-1 rounded-full bg-[#6366F1]/15 border border-[#6366F1]/30 text-xs font-semibold text-[#C4B5FD]">
              Why StudyMate AI
            </span>
            <h2 className="font-heading text-2xl sm:text-4xl font-bold text-[#F8FAFC] tracking-tight leading-tight">
              One Unified Workspace for Daily Consistency &amp; Exam Mastery
            </h2>
            <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed">
              Most apps split your schedule, quizzes, notes, and friends into disconnected
              tools. StudyMate AI combines them under one clean roof so every hour compounds.
            </p>
            <div className="space-y-3 pt-1">
              {[
                { icon: Calendar, text: 'Daily planner with midnight habit resets & read-only past review' },
                { icon: MessageSquare, text: 'Direct real-time chat with online status, audio & video calls' },
                { icon: Shield, text: 'Authoritative server-side scoring so every battle is fair' },
              ].map((row) => {
                const Icon = row.icon;
                return (
                  <div key={row.text} className="flex items-start gap-3 text-sm text-[#CBD5E1]">
                    <span className="w-8 h-8 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/30 flex items-center justify-center text-[#C4B5FD] shrink-0">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="pt-1">{row.text}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div className="rounded-2xl bg-[#101528] border border-white/[0.08] p-5 space-y-2">
              <Sparkles className="w-5 h-5 text-[#C4B5FD]" />
              <p className="font-heading font-bold text-sm text-white">Study Tutor</p>
              <p className="text-xs text-[#94A3B8]">
                Persistent notes, explanations, and revision plans saved across sessions.
              </p>
            </div>
            <div className="rounded-2xl bg-[#101528] border border-white/[0.08] p-5 space-y-2">
              <Swords className="w-5 h-5 text-[#22D3EE]" />
              <p className="font-heading font-bold text-sm text-white">Fair 1v1 Matches</p>
              <p className="text-xs text-[#94A3B8]">
                Shared question sets, server clocks, and speed bonuses for both players.
              </p>
            </div>
            <div className="rounded-2xl bg-[#101528] border border-white/[0.08] p-5 space-y-2">
              <Flame className="w-5 h-5 text-[#F59E0B]" />
              <p className="font-heading font-bold text-sm text-white">Habit Streaks</p>
              <p className="text-xs text-[#94A3B8]">
                Keep momentum strong with daily rollover tracking and consistency charts.
              </p>
            </div>
            <div className="rounded-2xl bg-[#101528] border border-white/[0.08] p-5 space-y-2">
              <Trophy className="w-5 h-5 text-[#22C55E]" />
              <p className="font-heading font-bold text-sm text-white">Badges &amp; XP</p>
              <p className="text-xs text-[#94A3B8]">
                Level up your profile and compete weekly against friends or globally.
              </p>
            </div>
          </div>
        </SectionReveal>
      </section>

      {/* Final CTA */}
      <SectionReveal className="relative z-10 max-w-5xl mx-auto w-full px-5 sm:px-8 pt-6 pb-20">
        <div
          className="rounded-3xl border border-[#8B5CF6]/30 p-8 sm:p-14 text-center space-y-6"
          style={{
            background:
              'radial-gradient(ellipse 80% 70% at 50% 0%, rgba(139,92,246,0.22), rgba(21,28,50,0.95) 65%)',
          }}
        >
          <h2 className="font-heading text-3xl sm:text-5xl font-extrabold text-[#F8FAFC] tracking-tight leading-tight">
            Your Next Victory Starts With One Question.
          </h2>
          <p className="text-sm sm:text-base text-[#94A3B8] max-w-xl mx-auto">
            Sign up in seconds, verify with email OTP, and launch your first solo session or
            friend battle today.
          </p>
          <Link
            href={isLoggedIn ? '/dashboard' : '/signup'}
            className="btn-shimmer inline-flex items-center justify-center gap-2 px-8 h-12 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] text-white text-sm sm:text-base font-semibold shadow-[0_12px_32px_rgba(139,92,246,0.35)]"
          >
            Start Your Journey
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </SectionReveal>

      {/* Modern Footer */}
      <footer className="relative z-10 mt-auto border-t border-white/[0.08] bg-[#101528]/90 px-5 sm:px-8 py-12">
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#22D3EE] flex items-center justify-center font-heading font-bold text-xs text-white">
                S
              </div>
              <span className="font-heading font-bold text-sm text-[#F8FAFC]">StudyMate AI</span>
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed max-w-xs">
              Smart daily planning, exam quizzes in English &amp; Hindi, live 1v1 battles, and
              study messaging inside one unified Momentum platform.
            </p>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="font-heading font-semibold text-[#F8FAFC]">Product</p>
            <div className="flex flex-col gap-2 text-[#94A3B8]">
              <Link href="/dashboard" className="hover:text-white transition-colors">Dashboard</Link>
              <Link href="/studymate/solo" className="hover:text-white transition-colors">Solo Practice</Link>
              <Link href="/studymate/challenges" className="hover:text-white transition-colors">Quiz Battles</Link>
              <Link href="/leaderboard" className="hover:text-white transition-colors">Leaderboard</Link>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="font-heading font-semibold text-[#F8FAFC]">Platform</p>
            <div className="flex flex-col gap-2 text-[#94A3B8]">
              <a href="#features" className="hover:text-white transition-colors">Features</a>
              <a href="#how-it-works" className="hover:text-white transition-colors">How It Works</a>
              <a href="#why" className="hover:text-white transition-colors">About</a>
              <Link href="/studymate/ai" className="hover:text-white transition-colors">AI Study Assistant</Link>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="font-heading font-semibold text-[#F8FAFC]">Account &amp; Legal</p>
            <div className="flex flex-col gap-2 text-[#94A3B8]">
              <Link href="/login" className="hover:text-white transition-colors">Login</Link>
              <Link href="/signup" className="hover:text-white transition-colors">Create Account</Link>
              <Link href="/forgot-password" className="hover:text-white transition-colors">Reset Password</Link>
              <button
                type="button"
                onClick={() => setLegalOpen(true)}
                className="text-left hover:text-white transition-colors cursor-pointer"
              >
                Privacy &amp; Terms
              </button>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto mt-10 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
          <p>&copy; {new Date().getFullYear()} StudyMate AI · Momentum. All rights reserved.</p>
          <p>Built for focused learning &amp; fair competition.</p>
        </div>
      </footer>

      {/* Privacy & Terms Modal */}
      <AnimatePresence>
        {legalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/75"
              onClick={() => setLegalOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.2, ease: MA_EASE }}
              className="relative z-10 w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#151C32] p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-heading text-base font-bold text-[#F8FAFC]">
                    Privacy &amp; Terms
                  </h3>
                  <p className="text-xs text-[#94A3B8]">
                    StudyMate AI · Momentum Platform Summary
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLegalOpen(false)}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white cursor-pointer"
                  aria-label="Close privacy and terms"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs text-[#CBD5E1] leading-relaxed">
                <p>
                  <strong className="text-white">Your Data:</strong> Passwords are hashed and
                  authentication uses signed sessions. Your tasks, habits, quiz attempts, and AI
                  study notes are stored solely for your account workspace.
                </p>
                <p>
                  <strong className="text-white">AI-Generated Questions:</strong> Practice
                  questions and explanations are generated for learning and exam preparation and
                  are not official previous-year examination papers.
                </p>
                <p>
                  <strong className="text-white">Fair Play &amp; Messaging:</strong> Multiplayer
                  quiz battle scoring and timers are verified on the server. Respect fellow
                  students in friend messages and calls.
                </p>
              </div>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setLegalOpen(false)}
                  className="px-4 h-9 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] text-white text-xs font-semibold cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
