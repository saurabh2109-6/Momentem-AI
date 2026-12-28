'use client';

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  motion,
  useReducedMotion,
  type HTMLMotionProps,
} from 'framer-motion';

/* -------------------------------------------------------------------------- */
/*  AuroraBackground: Clean neutral obsidian canvas (no neon orbs/grids)      */
/* -------------------------------------------------------------------------- */

interface AuroraBackgroundProps {
  variant?: 'hero' | 'app' | 'auth';
  className?: string;
}

export function AuroraBackground({ variant = 'app', className = '' }: AuroraBackgroundProps) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none ${
        variant === 'app' ? 'fixed inset-0 z-0' : 'absolute inset-0 z-0'
      } bg-[#0c0c0e] ${className}`}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  SpotlightCard: Clean flat matte surface (crisp hairline border)           */
/* -------------------------------------------------------------------------- */

interface SpotlightCardProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: ReactNode;
  spotlightColor?: string;
  hoverLift?: boolean;
  className?: string;
}

export function SpotlightCard({
  children,
  spotlightColor: _spotlightColor,
  hoverLift = false,
  className = '',
  ...props
}: SpotlightCardProps) {
  const prefersReducedMotion = useReducedMotion();
  void _spotlightColor;

  return (
    <motion.div
      {...props}
      whileHover={hoverLift && !prefersReducedMotion ? { y: -1 } : undefined}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      className={`relative rounded-xl border border-white/[0.08] bg-[#141417] transition-colors hover:border-white/[0.14] ${className}`}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  AnimatedProgressBar: Crisp restrained solid progress bar                  */
/* -------------------------------------------------------------------------- */

const PROGRESS_TONES = {
  primary: {
    bar: 'bg-[#2563eb]',
    text: 'text-blue-400',
  },
  emerald: {
    bar: 'bg-emerald-500',
    text: 'text-emerald-400',
  },
  amber: {
    bar: 'bg-amber-500',
    text: 'text-amber-400',
  },
  fuchsia: {
    bar: 'bg-zinc-200',
    text: 'text-zinc-300',
  },
  cyan: {
    bar: 'bg-sky-500',
    text: 'text-sky-400',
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
  heightClass = 'h-1.5',
  label,
  sublabel,
  showPercent = false,
  delay = 0.04,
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
          <span className="font-medium text-zinc-400 truncate">{label}</span>
          <span className={`font-mono font-medium shrink-0 ${palette.text}`}>
            {sublabel ?? (showPercent ? `${Math.round(pct)}%` : '')}
          </span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`relative w-full ${heightClass} rounded-full bg-white/[0.07] overflow-hidden`}
      >
        <motion.div
          initial={prefersReducedMotion ? { width: `${pct}%` } : { width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }
          }
          className={`h-full rounded-full ${palette.bar}`}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  AnimatedCounter: Smooth subtle count-up metric                            */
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
  durationMs = 550,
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
/*  RevealSection / Stagger / PageTransition                                  */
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
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.3, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export function StaggerContainer({
  children,
  className = '',
  delayChildren = 0.02,
  staggerChildren = 0.04,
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
              hidden: { opacity: 0, y: 10 },
              visible: {
                opacity: 1,
                y: 0,
                transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
              },
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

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
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
