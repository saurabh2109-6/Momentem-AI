'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Menu, X } from 'lucide-react';
import { MomentumLogo } from '@/components/MomentumLogo';
import {
  AuroraBackground,
  MA_EASE,
  MagneticButton,
  RevealSection,
  ScrollProgressLine,
  SplitTextReveal,
  TiltSurface,
} from '@/components/ui/MotionPrimitives';

const MomentumScene = dynamic(
  () => import('@/components/three/MomentumScene').then((m) => m.MomentumScene),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[300px] flex items-center justify-center">
        <MomentumLogo size="xl" animated />
      </div>
    ),
  },
);

const PUBLIC_NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'About', href: '#about' },
];

const STORY_STEPS = [
  {
    num: '01',
    title: 'Choose your exam.',
    body: 'Enter any competitive track or semester syllabus — UPSC, GATE, JEE, NEET, SSC, Banking, or custom university exams. Momentum shapes the session around your real target.',
    meta: 'Dynamic syllabus setup · No fixed templates',
  },
  {
    num: '02',
    title: 'Select your topic.',
    body: 'Dial in the exact subject, sub-topic, difficulty tier, question count, and language (English or हिन्दी) so every minute sharpens what matters most.',
    meta: 'Precision focus · EN ⇄ हिन्दी questions',
  },
  {
    num: '03',
    title: 'Challenge your friends.',
    body: 'Pick an opponent from your live friend list and enter a synchronized battle room. Both players face the identical question set under an authoritative server clock.',
    meta: 'Live 1v1 sync · Real-time invites & chat',
  },
  {
    num: '04',
    title: 'Improve your performance.',
    body: 'Review every explanation side by side, isolate weak concepts, save structured AI notes, and keep daily habit streaks compounding across your workspace.',
    meta: 'Verified scoring · Persistent analytics',
  },
];

export default function Home() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [activeNav, setActiveNav] = useState('#home');

  const mainRef = useRef<HTMLDivElement | null>(null);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    setIsLoggedIn(Boolean(localStorage.getItem('momentum_token')));
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // GSAP ScrollTrigger subtle parallax & storytelling orchestration
  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !mainRef.current) return;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>('[data-parallax-y]').forEach((el) => {
        const dist = Number(el.dataset.parallaxY || 36);
        gsap.fromTo(
          el,
          { y: dist },
          {
            y: -dist,
            ease: 'none',
            scrollTrigger: {
              trigger: el,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.7,
            },
          },
        );
      });

      stepRefs.current.forEach((el, idx) => {
        if (!el) return;
        ScrollTrigger.create({
          trigger: el,
          start: 'top 58%',
          end: 'bottom 42%',
          onEnter: () => setActiveStep(idx),
          onEnterBack: () => setActiveStep(idx),
        });
      });

      ['#home', '#features', '#how-it-works', '#about'].forEach((id) => {
        const el = document.querySelector(id);
        if (!el) return;
        ScrollTrigger.create({
          trigger: el,
          start: 'top 45%',
          end: 'bottom 45%',
          onEnter: () => setActiveNav(id),
          onEnterBack: () => setActiveNav(id),
        });
      });
    }, mainRef);

    return () => ctx.revert();
  }, []);

  return (
    <div
      id="home"
      ref={mainRef}
      className="relative isolate min-h-screen flex flex-col bg-[#070916] text-[#F8FAFC] overflow-x-clip"
    >
      <ScrollProgressLine />
      <AuroraBackground variant="hero" />

      {/* Floating Navigation Bar — LOGO ONLY in top-left corner, ZERO Leaderboard link */}
      <header
        className={`sticky top-0 z-50 transition-all duration-300 ${
          scrolled
            ? 'bg-[#070916]/88 backdrop-blur-md border-b border-white/[0.07]'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-[1380px] mx-auto px-6 sm:px-10 h-[76px] flex items-center justify-between gap-6">
          <Link
            href="/"
            aria-label="Momentum home"
            className="inline-flex items-center shrink-0 focus-visible:rounded-xl"
          >
            <MomentumLogo size="md" showWordmark={false} animated />
          </Link>

          <nav className="hidden lg:flex items-center gap-8 shrink-0" aria-label="Primary navigation">
            {PUBLIC_NAV_LINKS.map((item) => {
              const isActive = activeNav === item.href;
              return (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setActiveNav(item.href)}
                  className={`relative text-[13px] font-medium tracking-wide transition-colors whitespace-nowrap shrink-0 link-kinetic ${
                    isActive ? 'text-[#F8FAFC]' : 'text-[#A1A1B5] hover:text-[#F8FAFC]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <motion.span
                      layoutId="mm-public-nav-dot"
                      className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#36D9FF]"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center gap-4 shrink-0">
            {isLoggedIn ? (
              <MagneticButton>
                <Link
                  href="/dashboard"
                  className="btn-shimmer inline-flex items-center gap-2 px-5 h-10 rounded-full bg-[#F8FAFC] text-[#070916] hover:bg-[#36D9FF] text-xs font-bold tracking-wide transition-colors whitespace-nowrap shrink-0"
                >
                  Open Workspace <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </MagneticButton>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-[13px] font-medium text-[#A1A1B5] hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0 link-kinetic"
                >
                  Login
                </Link>
                <MagneticButton>
                  <Link
                    href="/signup"
                    className="btn-shimmer inline-flex items-center gap-1.5 px-5 h-10 rounded-full bg-[#F8FAFC] text-[#070916] hover:bg-[#36D9FF] text-xs font-bold tracking-wide transition-colors whitespace-nowrap shrink-0"
                  >
                    Get Started <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </MagneticButton>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-2.5 rounded-full border border-white/[0.12] bg-[#0C1024] text-[#F8FAFC] cursor-pointer shrink-0"
            aria-label="Open menu"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile & Tablet Slide-Out Navigation Drawer (NO Leaderboard) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/80"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.28, ease: MA_EASE }}
              className="relative ml-auto w-76 max-w-[85vw] h-full bg-[#0C1024] border-l border-white/[0.08] p-6 flex flex-col gap-8 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <MomentumLogo size="sm" showWordmark={false} />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-full border border-white/[0.1] text-[#A1A1B5] hover:text-white cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex flex-col gap-2">
                {PUBLIC_NAV_LINKS.map((item) => (
                  <a
                    key={item.label}
                    href={item.href}
                    onClick={() => {
                      setActiveNav(item.href);
                      setMobileMenuOpen(false);
                    }}
                    className="py-3 border-b border-white/[0.06] font-heading text-xl font-semibold text-[#F8FAFC] hover:text-[#36D9FF] transition-colors"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
              <div className="mt-auto flex flex-col gap-3">
                {isLoggedIn ? (
                  <Link
                    href="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="h-11 rounded-full bg-[#F8FAFC] text-[#070916] font-bold text-xs flex items-center justify-center gap-2"
                  >
                    Open Workspace <ArrowRight className="w-4 h-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="h-11 rounded-full border border-white/[0.14] text-[#F8FAFC] font-semibold text-xs flex items-center justify-center"
                    >
                      Login
                    </Link>
                    <Link
                      href="/signup"
                      onClick={() => setMobileMenuOpen(false)}
                      className="h-11 rounded-full bg-[#F8FAFC] text-[#070916] font-bold text-xs flex items-center justify-center gap-2"
                    >
                      Get Started <ArrowUpRight className="w-4 h-4" />
                    </Link>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================================================================== */}
      {/*  HERO — Monumental 3D Metallic "M" Stage (Asymmetric Editorial)    */}
      {/* ================================================================== */}
      <section className="relative z-10 max-w-[1380px] mx-auto w-full px-6 sm:px-10 pt-8 sm:pt-12 lg:pt-10 pb-14 lg:pb-20 min-h-[calc(100vh-76px)] flex flex-col justify-between">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-center my-auto">
          <div className="lg:col-span-7 space-y-6 order-2 lg:order-1">
            <motion.div
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.45, ease: MA_EASE }}
              className="flex items-center gap-3 text-[11px] font-display uppercase tracking-[0.26em] text-[#A1A1B5]"
            >
              <span className="w-8 h-px bg-[#36D9FF]" />
              <span>Momentum · Interactive Learning</span>
            </motion.div>

            <h1 className="font-heading text-[2.6rem] sm:text-6xl xl:text-[4.65rem] font-extrabold leading-[1.01] tracking-[-0.04em] text-[#F8FAFC]">
              <SplitTextReveal text="Your Growth" delay={0.05} />
              <br />
              <span className="gradient-text-kinetic">
                <SplitTextReveal text="Has No Limits." delay={0.22} />
              </span>
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.4, ease: MA_EASE }}
              className="font-display text-lg sm:text-xl font-medium text-[#F8FAFC]/90 max-w-2xl leading-snug"
            >
              Learn together. Challenge your limits. Build your momentum.
            </motion.p>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.5, ease: MA_EASE }}
              className="text-sm sm:text-base text-[#A1A1B5] max-w-xl leading-relaxed"
            >
              An intelligent learning platform where preparation becomes a competition and every
              challenge takes you closer to your goals.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.6, ease: MA_EASE }}
              className="pt-3 flex flex-wrap items-center gap-5"
            >
              <MagneticButton>
                <Link
                  href={isLoggedIn ? '/dashboard' : '/signup'}
                  className="btn-shimmer inline-flex items-center justify-center gap-2.5 px-7 h-12 rounded-full bg-[#F8FAFC] text-[#070916] hover:bg-[#36D9FF] text-sm font-bold transition-colors"
                >
                  Start Your Journey
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </MagneticButton>

              <a
                href="#features"
                className="group inline-flex items-center gap-2 text-sm font-semibold text-[#F8FAFC] hover:text-[#36D9FF] transition-colors link-kinetic"
              >
                Explore Momentum
                <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </a>
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.9, delay: 0.12, ease: MA_EASE }}
            className="lg:col-span-5 order-1 lg:order-2 h-[300px] sm:h-[380px] lg:h-[520px] xl:h-[580px] w-full relative"
          >
            <MomentumScene variant="hero" />
          </motion.div>
        </div>

        {/* Architectural Bottom Spec Rail */}
        <div className="pt-8 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-[11px] font-display uppercase tracking-[0.22em] text-[#A1A1B5]">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            <span>01 / Adaptive Practice</span>
            <span>02 / Real-Time 1v1 Battles</span>
            <span>03 / Daily Consistency</span>
          </div>
          <a href="#features" className="text-[#36D9FF] hover:text-white transition-colors">
            Scroll ↓
          </a>
        </div>
      </section>

      {/* ================================================================== */}
      {/*  FEATURES — Distinct Editorial Compositions (NO identical cards!)  */}
      {/* ================================================================== */}
      <section
        id="features"
        className="relative z-10 border-t border-white/[0.08] bg-[#0C1024]/50"
      >
        <div className="max-w-[1380px] mx-auto px-6 sm:px-10 py-24 sm:py-32 space-y-28 sm:space-y-36">
          {/* Intro Statement */}
          <RevealSection className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7 space-y-4">
              <p className="text-[11px] font-display uppercase tracking-[0.26em] text-[#36D9FF]">
                Platform Architecture
              </p>
              <h2 className="font-heading text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.06] text-[#F8FAFC]">
                Built for learners who refuse static worksheets.
              </h2>
            </div>
            <p className="lg:col-span-5 text-sm sm:text-base text-[#A1A1B5] leading-relaxed lg:pb-1">
              Every tool inside Momentum shares one rhythm — plan the day, practice deliberately,
              challenge friends live, and measure real improvement over time.
            </p>
          </RevealSection>

          {/* Feature Band 01 — Asymmetric AI Learning Split + 3D Tilt Study Sheet */}
          <RevealSection className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
            <div className="lg:col-span-5 space-y-5">
              <span className="font-display text-6xl sm:text-7xl font-bold text-[#9146FF]/25 leading-none block">
                01
              </span>
              <h3 className="font-heading text-2xl sm:text-4xl font-bold text-[#F8FAFC] tracking-tight">
                AI-powered learning
              </h3>
              <p className="text-sm sm:text-base text-[#A1A1B5] leading-relaxed">
                Ask difficult questions, simplify dense concepts, generate worked examples, or
                build a focused revision plan. Your study notes persist automatically across every
                device and session.
              </p>
              <div className="pt-2 border-t border-white/[0.08] flex flex-wrap gap-x-6 gap-y-2 text-xs font-display text-[#A1A1B5]">
                <span>Persistent Notes</span>
                <span>•</span>
                <span>EN ⇄ हिन्दी Switch</span>
                <span>•</span>
                <span>Structured Breakdowns</span>
              </div>
            </div>

            <div className="lg:col-span-7" data-parallax-y="22">
              <TiltSurface
                maxTilt={5}
                className="border border-white/[0.09] bg-gradient-to-br from-[#111633] via-[#0C1024] to-[#070916] p-7 sm:p-10"
              >
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-4 mb-6 text-xs font-display uppercase tracking-[0.2em] text-[#A1A1B5]">
                  <span>Study Brief · Active Session</span>
                  <span className="text-[#36D9FF]">Saved</span>
                </div>
                <div className="space-y-5">
                  <div>
                    <p className="text-xs font-display text-[#9146FF] uppercase tracking-wider mb-1">
                      Core Principle
                    </p>
                    <p className="font-heading text-lg sm:text-xl font-semibold text-[#F8FAFC]">
                      Compare Dijkstra and Bellman-Ford edge relaxation constraints.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-white/[0.06] text-xs sm:text-sm">
                    <div className="space-y-1.5">
                      <p className="font-display font-bold text-[#36D9FF]">Dijkstra</p>
                      <p className="text-[#A1A1B5] leading-relaxed">
                        Greedy priority queue; requires non-negative edge weights. Optimal at{' '}
                        <span className="font-mono text-[#F8FAFC]">O((V+E) log V)</span>.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <p className="font-display font-bold text-[#9146FF]">Bellman-Ford</p>
                      <p className="text-[#A1A1B5] leading-relaxed">
                        Relaxes every edge <span className="font-mono text-[#F8FAFC]">V − 1</span>{' '}
                        times; handles negative weights and flags negative cycles.
                      </p>
                    </div>
                  </div>
                </div>
              </TiltSurface>
            </div>
          </RevealSection>

          {/* Feature Band 02 — Full-Width Dark Violet Battle Track (Distinct visual rhythm!) */}
          <RevealSection className="relative overflow-hidden border-y border-white/[0.1] bg-gradient-to-r from-[#21123F]/60 via-[#0C1024] to-[#09182E]/70 px-6 sm:px-12 py-12 sm:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-6 space-y-6 order-2 lg:order-1">
                <div className="space-y-4">
                  {[
                    { label: 'Question Synchronization', pct: '100%', bar: 'w-full from-[#36D9FF] to-[#397BFF]' },
                    { label: 'Server-Verified Scoring', pct: '100%', bar: 'w-full from-[#397BFF] to-[#9146FF]' },
                    { label: 'Live Presence & Messaging', pct: 'Active', bar: 'w-4/5 from-[#9146FF] to-[#36D9FF]' },
                  ].map((item) => (
                    <div key={item.label} className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-display tracking-wide">
                        <span className="text-[#F8FAFC]">{item.label}</span>
                        <span className="text-[#36D9FF] tabular-nums">{item.pct}</span>
                      </div>
                      <div className="h-[3px] w-full bg-white/[0.08] overflow-hidden">
                        <div className={`h-full bg-gradient-to-r ${item.bar}`} />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs font-display uppercase tracking-[0.2em] text-[#A1A1B5]">
                  Identical question IDs · Shared countdown clock · Zero client-side tampering
                </p>
              </div>

              <div className="lg:col-span-6 space-y-4 order-1 lg:order-2 lg:pl-8">
                <span className="font-display text-6xl sm:text-7xl font-bold text-[#36D9FF]/25 leading-none block">
                  02
                </span>
                <h3 className="font-heading text-2xl sm:text-4xl font-bold text-[#F8FAFC] tracking-tight">
                  Real-time friend battles
                </h3>
                <p className="text-sm sm:text-base text-[#A1A1B5] leading-relaxed">
                  Turn solo revision into a live head-to-head race. Invite a friend, answer the
                  exact same sequence independently, lock your choice, and compare explanations the
                  moment the final timer clears.
                </p>
              </div>
            </div>
          </RevealSection>

          {/* Feature Bands 03–05 — Open Hairline-Ruled Editorial Columns (NO boxes!) */}
          <RevealSection className="grid grid-cols-1 md:grid-cols-3 gap-10 lg:gap-14">
            {[
              {
                num: '03',
                title: 'Smart question generation',
                desc: 'Original MCQs, multi-select, true/false, and numerical prompts created on demand for your exact exam, subject, and topic — validated before delivery.',
                accent: 'bg-[#36D9FF]',
              },
              {
                num: '04',
                title: 'Adaptive difficulty',
                desc: 'Stay comfortable with Easy fundamentals, push deeper with Medium and Hard, or toggle Progressive Mode to escalate automatically as your accuracy rises.',
                accent: 'bg-[#397BFF]',
              },
              {
                num: '05',
                title: 'Performance tracking',
                desc: 'Pair daily planning and midnight-resetting habit streaks with completion heatmaps, past read-only logs, weak-topic diagnostics, and battle history.',
                accent: 'bg-[#9146FF]',
              },
            ].map((item) => (
              <div key={item.num} className="pt-6 border-t border-white/[0.14] space-y-4 group">
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold tracking-[0.2em] text-[#A1A1B5]">
                    {item.num}
                  </span>
                  <span className={`w-6 h-[2px] ${item.accent} transition-all duration-300 group-hover:w-12`} />
                </div>
                <h3 className="font-heading text-xl font-bold text-[#F8FAFC] tracking-tight">
                  {item.title}
                </h3>
                <p className="text-sm text-[#A1A1B5] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </RevealSection>
        </div>
      </section>

      {/* ================================================================== */}
      {/*  HOW IT WORKS — Scroll-Driven Sticky 3D Storytelling               */}
      {/* ================================================================== */}
      <section
        id="how-it-works"
        className="relative z-10 border-t border-white/[0.08] bg-[#070916]"
      >
        <div className="max-w-[1380px] mx-auto px-6 sm:px-10 py-24 sm:py-32">
          <RevealSection className="mb-14 lg:mb-20 max-w-2xl space-y-4">
            <p className="text-[11px] font-display uppercase tracking-[0.26em] text-[#9146FF]">
              How It Works
            </p>
            <h2 className="font-heading text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-[#F8FAFC] leading-[1.06]">
              Four steps from intention to measurable progress.
            </h2>
          </RevealSection>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            {/* Sticky Morphing 3D Emblem Stage */}
            <div className="hidden lg:flex lg:col-span-6 lg:sticky lg:top-24 h-[480px] xl:h-[520px] flex-col justify-between border border-white/[0.08] bg-gradient-to-b from-[#0C1024] to-[#070916] p-6">
              <div className="flex items-center justify-between text-xs font-display uppercase tracking-[0.24em] text-[#A1A1B5]">
                <span>Step {STORY_STEPS[activeStep].num} / 04</span>
                <span className="text-[#36D9FF]">{STORY_STEPS[activeStep].title}</span>
              </div>
              <div className="flex-1 min-h-0">
                <MomentumScene variant="step" stepIndex={activeStep} />
              </div>
              <div className="grid grid-cols-4 gap-2 pt-3 border-t border-white/[0.07]">
                {STORY_STEPS.map((st, idx) => (
                  <button
                    key={st.num}
                    type="button"
                    onClick={() => {
                      setActiveStep(idx);
                      stepRefs.current[idx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className={`h-[3px] transition-all cursor-pointer ${
                      idx === activeStep ? 'bg-[#36D9FF]' : idx < activeStep ? 'bg-[#9146FF]/60' : 'bg-white/[0.1]'
                    }`}
                    aria-label={`Jump to step ${idx + 1}: ${st.title}`}
                  />
                ))}
              </div>
            </div>

            {/* Scrolling Storytelling Chapters */}
            <div className="lg:col-span-6 space-y-8 lg:space-y-0">
              {STORY_STEPS.map((step, idx) => {
                const isActive = idx === activeStep;
                return (
                  <div
                    key={step.num}
                    ref={(el) => {
                      stepRefs.current[idx] = el;
                    }}
                    className={`lg:min-h-[34vh] py-8 lg:py-12 border-t border-white/[0.1] flex flex-col justify-center transition-opacity duration-300 ${
                      isActive ? 'opacity-100' : 'lg:opacity-55 lg:hover:opacity-90'
                    }`}
                    onMouseEnter={() => setActiveStep(idx)}
                  >
                    <div className="flex items-center gap-4 mb-4">
                      <span
                        className={`font-display text-sm font-bold tracking-[0.24em] ${
                          isActive ? 'text-[#36D9FF]' : 'text-[#A1A1B5]'
                        }`}
                      >
                        STEP {step.num}
                      </span>
                      <span className="h-px flex-1 bg-white/[0.08]" />
                    </div>
                    <h3 className="font-heading text-2xl sm:text-3xl font-bold text-[#F8FAFC] tracking-tight mb-3">
                      {step.title}
                    </h3>
                    <p className="text-sm sm:text-base text-[#A1A1B5] leading-relaxed mb-4 max-w-lg">
                      {step.body}
                    </p>
                    <span className="text-[11px] font-display uppercase tracking-[0.18em] text-[#9146FF]">
                      {step.meta}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================== */}
      {/*  ABOUT — Clean Typographic Manifesto                               */}
      {/* ================================================================== */}
      <section
        id="about"
        className="relative z-10 border-t border-white/[0.08] bg-[#0C1024]/60"
      >
        <div className="max-w-[1380px] mx-auto px-6 sm:px-10 py-24 sm:py-32 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <RevealSection className="lg:col-span-4 space-y-3">
            <p className="text-[11px] font-display uppercase tracking-[0.26em] text-[#397BFF]">
              About Momentum
            </p>
            <h2 className="font-heading text-2xl sm:text-4xl font-bold text-[#F8FAFC] tracking-tight leading-tight">
              One workspace. Zero fragmented apps.
            </h2>
          </RevealSection>

          <RevealSection delay={0.08} className="lg:col-span-8 space-y-8">
            <p className="font-heading text-lg sm:text-2xl font-normal text-[#F8FAFC]/90 leading-relaxed">
              Students lose hours switching between planners, scattered PDFs, quiz apps, and chat
              threads. Momentum unites daily planning, habit streaks, live 1v1 competitions, direct
              messaging, audio/video calls, and bilingual AI tutoring inside one focused environment.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-white/[0.1] text-sm">
              <div>
                <p className="font-display font-bold text-[#F8FAFC] mb-1">Daily Discipline</p>
                <p className="text-[#A1A1B5] text-xs leading-relaxed">
                  Past plans stay read-only while habits reset cleanly each new day.
                </p>
              </div>
              <div>
                <p className="font-display font-bold text-[#F8FAFC] mb-1">Verified Fairness</p>
                <p className="text-[#A1A1B5] text-xs leading-relaxed">
                  Shared question sets and server-timed grading keep every match honest.
                </p>
              </div>
              <div>
                <p className="font-display font-bold text-[#F8FAFC] mb-1">Private Standings</p>
                <p className="text-[#A1A1B5] text-xs leading-relaxed">
                  Rankings and peer stats live strictly inside your authenticated workspace.
                </p>
              </div>
            </div>
          </RevealSection>
        </div>
      </section>

      {/* ================================================================== */}
      {/*  FINAL CLOSING SECTION                                             */}
      {/* ================================================================== */}
      <section
        className="relative z-10 border-t border-white/[0.08] overflow-hidden"
        style={{
          background:
            'radial-gradient(ellipse 75% 65% at 50% 100%, rgba(145,70,255,0.22) 0%, rgba(33,18,63,0.45) 38%, #070916 74%)',
        }}
      >
        <RevealSection className="max-w-[1100px] mx-auto px-6 sm:px-10 py-28 sm:py-36 text-center space-y-8">
          <p className="text-[11px] font-display uppercase tracking-[0.28em] text-[#36D9FF]">
            Ready When You Are
          </p>
          <h2 className="font-heading text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-[-0.035em] leading-[1.02] text-[#F8FAFC]">
            Don&apos;t Just Prepare.
            <br />
            <span className="gradient-text-kinetic">Make Progress.</span>
          </h2>
          <div className="pt-2">
            <MagneticButton strength={0.28}>
              <Link
                href={isLoggedIn ? '/dashboard' : '/signup'}
                className="btn-shimmer inline-flex items-center justify-center gap-2.5 px-9 h-13 rounded-full bg-[#F8FAFC] text-[#070916] hover:bg-[#36D9FF] text-sm sm:text-base font-bold transition-colors"
              >
                Experience Momentum
                <ArrowRight className="w-4 h-4" />
              </Link>
            </MagneticButton>
          </div>
        </RevealSection>
      </section>

      {/* Minimal Architectural Footer — NO public Leaderboard link */}
      <footer className="relative z-10 mt-auto border-t border-white/[0.08] bg-[#070916] px-6 sm:px-10 py-14">
        <div className="max-w-[1380px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
          <div className="space-y-4">
            <MomentumLogo size="sm" showWordmark />
            <p className="text-xs text-[#A1A1B5] leading-relaxed max-w-xs">
              Learn together. Challenge your limits. Build your momentum.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <p className="font-display font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
              Explore
            </p>
            <div className="flex flex-col gap-2 text-[#A1A1B5]">
              <a href="#home" className="hover:text-white transition-colors">Home</a>
              <a href="#features" className="hover:text-white transition-colors">Features</a>
              <a href="#how-it-works" className="hover:text-white transition-colors">How It Works</a>
              <a href="#about" className="hover:text-white transition-colors">About</a>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <p className="font-display font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
              Workspace
            </p>
            <div className="flex flex-col gap-2 text-[#A1A1B5]">
              <Link href="/dashboard" className="hover:text-white transition-colors">Dashboard</Link>
              <Link href="/studymate/solo" className="hover:text-white transition-colors">Solo Practice</Link>
              <Link href="/studymate/challenges" className="hover:text-white transition-colors">Quiz Battles</Link>
              <Link href="/studymate/ai" className="hover:text-white transition-colors">AI Assistant</Link>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <p className="font-display font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
              Account
            </p>
            <div className="flex flex-col gap-2 text-[#A1A1B5]">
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

        <div className="max-w-[1380px] mx-auto mt-12 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-[#A1A1B5]/70">
          <p>&copy; {new Date().getFullYear()} Momentum. All rights reserved.</p>
          <p>Focused learning · Verified competition</p>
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
              className="fixed inset-0 bg-black/80"
              onClick={() => setLegalOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.22, ease: MA_EASE }}
              className="relative z-10 w-full max-w-lg border border-white/[0.12] bg-[#0C1024] p-7 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-heading text-base font-bold text-[#F8FAFC]">
                    Privacy &amp; Terms
                  </h3>
                  <p className="text-xs text-[#A1A1B5]">Momentum Platform Summary</p>
                </div>
                <button
                  type="button"
                  onClick={() => setLegalOpen(false)}
                  className="p-1.5 text-[#A1A1B5] hover:text-white cursor-pointer"
                  aria-label="Close privacy and terms"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs text-[#A1A1B5] leading-relaxed">
                <p>
                  <strong className="text-[#F8FAFC]">Your Data:</strong> Passwords are hashed and
                  sessions are authenticated securely. Tasks, habits, quiz attempts, and AI study
                  notes belong solely to your account.
                </p>
                <p>
                  <strong className="text-[#F8FAFC]">Generated Questions:</strong> Practice quizzes
                  and explanations are original study material and are not official previous-year
                  examination papers.
                </p>
                <p>
                  <strong className="text-[#F8FAFC]">Fair Play &amp; Privacy:</strong> Battle
                  scores and timers are server-verified. Leaderboards and friend statistics are
                  visible only inside authenticated sessions.
                </p>
              </div>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setLegalOpen(false)}
                  className="px-5 h-9 rounded-full bg-[#F8FAFC] text-[#070916] hover:bg-[#36D9FF] text-xs font-bold cursor-pointer transition-colors"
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
