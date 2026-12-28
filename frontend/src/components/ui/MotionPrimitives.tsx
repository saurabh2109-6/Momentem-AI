'use client';

import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  type HTMLMotionProps,
} from 'framer-motion';

/* -------------------------------------------------------------------------- */
/*  AuroraBackground: Atmospheric animated mesh orbs + moving subtle grid     */
/* -------------------------------------------------------------------------- */

interface AuroraBackgroundProps {
  variant?: 'hero' | 'app' | 'auth';
  className?: string;
}

export function AuroraBackground({ variant = 'app', className = '' }: AuroraBackgroundProps) {
  const isHero = variant === 'hero';
  const isAuth = variant === 'auth';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none overflow-hidden select-none ${
        variant === 'app' ? 'fixed inset-0 z-0' : 'absolute inset-0 z-0'
      } ${className}`}
    >
      {/* Deep base gradient wash */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_90%_60%_at_50%_-15%,rgba(99,102,241,0.22),transparent_65%),linear-gradient(180deg,#030612_0%,#050918_48%,#030510_100%)]" />

      {/* Moving architectural grid masked softly */}
      <div
        className={`absolute inset-0 bg-cyber-grid mask-radial-fade ${
          isHero ? 'opacity-55' : isAuth ? 'opacity-45' : 'opacity-30'
        }`}
      />

      {/* Ambient Aurora Orbs rendered via pure radial-gradient (zero Gaussian blur filter = 120fps scrolling!) */}
      <div
        className={`animate-aurora-1 absolute rounded-full ${
          isHero
            ? '-top-40 left-[2%] w-[780px] h-[780px]'
            : isAuth
            ? '-top-32 -left-24 w-[680px] h-[680px]'
            : '-top-40 left-[14%] w-[640px] h-[640px]'
        }`}
        style={{
          background: isHero
            ? 'radial-gradient(circle, rgba(99,102,241,0.28) 0%, rgba(99,102,241,0.08) 42%, transparent 72%)'
            : isAuth
            ? 'radial-gradient(circle, rgba(139,92,246,0.26) 0%, rgba(139,92,246,0.08) 42%, transparent 72%)'
            : 'radial-gradient(circle, rgba(99,102,241,0.16) 0%, rgba(99,102,241,0.04) 45%, transparent 72%)',
        }}
      />
      <div
        className={`animate-aurora-2 absolute rounded-full ${
          isHero
            ? 'top-[8%] -right-12 w-[720px] h-[720px]'
            : isAuth
            ? 'bottom-[-18%] right-[-4%] w-[700px] h-[700px]'
            : 'bottom-[-16%] right-[4%] w-[620px] h-[620px]'
        }`}
        style={{
          background: isHero
            ? 'radial-gradient(circle, rgba(192,38,211,0.22) 0%, rgba(168,85,247,0.06) 44%, transparent 72%)'
            : isAuth
            ? 'radial-gradient(circle, rgba(14,165,233,0.2) 0%, rgba(14,165,233,0.06) 44%, transparent 72%)'
            : 'radial-gradient(circle, rgba(147,51,234,0.12) 0%, rgba(147,51,234,0.03) 45%, transparent 72%)',
        }}
      />
      <div
        className={`animate-aurora-3 absolute rounded-full ${
          isHero
            ? 'bottom-[-18%] left-[26%] w-[680px] h-[540px]'
            : isAuth
            ? 'top-[32%] left-[28%] w-[520px] h-[520px]'
            : 'top-[40%] -left-8 w-[480px] h-[480px]'
        }`}
        style={{
          background:
            'radial-gradient(circle, rgba(6,182,212,0.14) 0%, rgba(56,189,248,0.04) 45%, transparent 72%)',
        }}
      />

      {/* Crisp horizon glow line */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/50 to-transparent" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  SpotlightCard: Linear/Raycast cursor-tracking radial spotlight surface    */
/* -------------------------------------------------------------------------- */

interface SpotlightCardProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: ReactNode;
  spotlightColor?: string;
  hoverLift?: boolean;
  className?: string;
}

export function SpotlightCard({
  children,
  spotlightColor = 'rgba(124, 92, 255, 0.22)',
  hoverLift = true,
  className = '',
  ...props
}: SpotlightCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const mouseX = useMotionValue(-300);
  const mouseY = useMotionValue(-300);

  const spotlightBg = useMotionTemplate`radial-gradient(360px circle at ${mouseX}px ${mouseY}px, ${spotlightColor}, transparent 75%)`;

  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
    props.onMouseMove?.(e);
  };

  const handleMouseLeave = (e: ReactMouseEvent<HTMLDivElement>) => {
    mouseX.set(-300);
    mouseY.set(-300);
    props.onMouseLeave?.(e);
  };

  return (
    <motion.div
      {...props}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      whileHover={hoverLift && !prefersReducedMotion ? { y: -2 } : undefined}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
      className={`group relative overflow-hidden rounded-2xl border border-white/10 bg-[#0b1024]/90 shadow-[0_10px_28px_rgba(2,6,23,0.42)] transition-colors hover:border-white/20 ${className}`}
    >
      {/* Dynamic cursor spotlight sheen */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: spotlightBg }}
      />
      {/* Top specular highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent opacity-60 group-hover:via-primary/60 transition-colors duration-300"
      />
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  AnimatedProgressBar: Spring-filled glowing XP / Session progress bar      */
/* -------------------------------------------------------------------------- */

const PROGRESS_TONES = {
  primary: {
    bar: 'from-indigo-500 via-purple-500 to-sky-400',
    glow: 'shadow-[0_0_16px_rgba(124,92,255,0.55)]',
    text: 'text-indigo-300',
  },
  emerald: {
    bar: 'from-emerald-500 via-teal-400 to-cyan-400',
    glow: 'shadow-[0_0_16px_rgba(16,185,129,0.5)]',
    text: 'text-emerald-300',
  },
  amber: {
    bar: 'from-amber-500 via-orange-400 to-yellow-300',
    glow: 'shadow-[0_0_16px_rgba(245,158,11,0.5)]',
    text: 'text-amber-300',
  },
  fuchsia: {
    bar: 'from-fuchsia-500 via-purple-500 to-pink-400',
    glow: 'shadow-[0_0_16px_rgba(217,70,239,0.5)]',
    text: 'text-fuchsia-300',
  },
  cyan: {
    bar: 'from-cyan-400 via-sky-500 to-indigo-400',
    glow: 'shadow-[0_0_16px_rgba(56,189,248,0.5)]',
    text: 'text-cyan-300',
  },
} as const;

interface AnimatedProgressBarProps {
  value: number;
  max?: number;
  tone?: keyof typeof PROGRESS_TONES;
  heightClass?: string;
  label?: string;
  sublabel?: string;
  showPercent?: boolean;
  delay?: number;
  className?: string;
}

export function AnimatedProgressBar({
  value,
  max = 100,
  tone = 'primary',
  heightClass = 'h-2.5',
  label,
  sublabel,
  showPercent = false,
  delay = 0.08,
  className = '',
}: AnimatedProgressBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  const palette = PROGRESS_TONES[tone];

  return (
    <div className={`w-full ${className}`}>
      {(label || sublabel || showPercent) && (
        <div className="flex items-center justify-between gap-2 mb-1.5 text-[11px]">
          <span className="font-semibold text-slate-200 truncate">{label}</span>
          <span className={`font-mono font-bold shrink-0 ${palette.text}`}>
            {sublabel ?? (showPercent ? `${Math.round(pct)}%` : '')}
          </span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`relative w-full ${heightClass} rounded-full bg-white/[0.08] border border-white/[0.06] overflow-hidden`}
      >
        <motion.div
          initial={prefersReducedMotion ? { width: `${pct}%` } : { width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.95, delay, ease: [0.22, 1, 0.36, 1] }
          }
          className={`relative h-full rounded-full bg-gradient-to-r ${palette.bar} ${palette.glow} progress-shimmer`}
        >
          {pct > 4 && (
            <span className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_10px_#fff]" />
          )}
        </motion.div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  AnimatedCounter: Smooth GPU-friendly easing count-up metric               */
/* -------------------------------------------------------------------------- */

interface AnimatedCounterProps {
  value: number;
  durationMs?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}

export function AnimatedCounter({
  value,
  durationMs = 850,
  suffix = '',
  prefix = '',
  className = '',
}: AnimatedCounterProps) {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(() => (prefersReducedMotion ? value : 0));
  const previousRef = useRef(0);

  useEffect(() => {
    const startVal = previousRef.current;
    previousRef.current = value;

    if (prefersReducedMotion || durationMs <= 0) {
      const id = requestAnimationFrame(() => setDisplay(value));
      return () => cancelAnimationFrame(id);
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + (value - startVal) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, prefersReducedMotion]);

  return (
    <span className={className}>
      {prefix}
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  RevealSection: Scroll-triggered fade + lift + subtle unblur               */
/* -------------------------------------------------------------------------- */

interface RevealSectionProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  delay?: number;
}

export function RevealSection({ children, delay = 0, className = '', ...props }: RevealSectionProps) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  StaggerContainer & StaggerItem: Orchestrated grid/list reveals            */
/* -------------------------------------------------------------------------- */

export function StaggerContainer({
  children,
  className = '',
  delayChildren = 0.05,
  staggerChildren = 0.06,
}: {
  children: ReactNode;
  className?: string;
  delayChildren?: number;
  staggerChildren?: number;
}) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            delayChildren,
            staggerChildren,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  return (
    <motion.div
      variants={
        prefersReducedMotion
          ? { hidden: { opacity: 1 }, visible: { opacity: 1 } }
          : {
              hidden: { opacity: 0, y: 18, scale: 0.98 },
              visible: {
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
              },
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  PageTransition: Smooth entrance for authenticated views                   */
/* -------------------------------------------------------------------------- */

export function PageTransition({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) return <div className={className}>{children}</div>;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
