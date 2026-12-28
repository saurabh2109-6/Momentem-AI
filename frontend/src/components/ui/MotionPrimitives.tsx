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
/*  Midnight Aurora easing curve (single shared motion language app-wide)     */
/* -------------------------------------------------------------------------- */
export const MA_EASE = [0.22, 1, 0.36, 1] as const;

/* -------------------------------------------------------------------------- */
/*  AuroraBackground: Refined, zero-blur radial Midnight Aurora wash          */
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
      className={`pointer-events-none select-none overflow-hidden ${
        variant === 'app' ? 'fixed inset-0 z-0' : 'absolute inset-0 z-0'
      } bg-[#080B18] ${className}`}
    >
      {/* Tasteful static radial gradients (zero blur filter = smooth 60-120fps) */}
      <div
        className="absolute inset-0"
        style={{
          background: isHero
            ? 'radial-gradient(ellipse 70% 50% at 22% 0%, rgba(139,92,246,0.22) 0%, rgba(99,102,241,0.08) 45%, transparent 72%), radial-gradient(ellipse 55% 45% at 88% 12%, rgba(34,211,238,0.14) 0%, transparent 65%), radial-gradient(ellipse 60% 45% at 50% 100%, rgba(99,102,241,0.12) 0%, transparent 70%)'
            : isAuth
            ? 'radial-gradient(ellipse 65% 55% at 15% 8%, rgba(139,92,246,0.2) 0%, transparent 65%), radial-gradient(ellipse 55% 50% at 90% 92%, rgba(34,211,238,0.12) 0%, transparent 65%)'
            : 'radial-gradient(ellipse 60% 42% at 50% -10%, rgba(99,102,241,0.13) 0%, transparent 68%), radial-gradient(ellipse 40% 35% at 95% 95%, rgba(34,211,238,0.07) 0%, transparent 70%)',
        }}
      />

      {/* Subtle architectural grid on hero & auth only */}
      {(isHero || isAuth) && (
        <div
          className={`absolute inset-0 bg-aurora-grid mask-radial-fade ${
            isHero ? 'opacity-65' : 'opacity-45'
          }`}
        />
      )}

      {/* Fine top specular horizon hairline */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#8B5CF6]/45 to-transparent" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  SpotlightCard / GlassCard: Midnight Aurora #151C32 elevated surface       */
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
      whileHover={hoverLift && !prefersReducedMotion ? { y: -2 } : undefined}
      transition={{ duration: 0.2, ease: MA_EASE }}
      className={`group relative rounded-2xl border border-white/[0.08] bg-[#151C32] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(4,6,16,0.38)] transition-colors hover:border-[#8B5CF6]/35 ${className}`}
    >
      {children}
    </motion.div>
  );
}

export const GlassCard = SpotlightCard;

/* -------------------------------------------------------------------------- */
/*  AnimatedProgressBar: Crisp Midnight Aurora gradient progress meter        */
/* -------------------------------------------------------------------------- */

const PROGRESS_TONES = {
  primary: {
    bar: 'bg-gradient-to-r from-[#8B5CF6] to-[#6366F1]',
    text: 'text-[#C4B5FD]',
  },
  emerald: {
    bar: 'bg-gradient-to-r from-[#22C55E] to-[#22D3EE]',
    text: 'text-[#22C55E]',
  },
  amber: {
    bar: 'bg-gradient-to-r from-[#F59E0B] to-amber-300',
    text: 'text-[#F59E0B]',
  },
  fuchsia: {
    bar: 'bg-gradient-to-r from-[#8B5CF6] via-[#6366F1] to-[#22D3EE]',
    text: 'text-[#22D3EE]',
  },
  cyan: {
    bar: 'bg-gradient-to-r from-[#6366F1] to-[#22D3EE]',
    text: 'text-[#22D3EE]',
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
  heightClass = 'h-2',
  label,
  sublabel,
  showPercent = false,
  delay = 0.05,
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
          <span className="font-medium text-[#94A3B8] truncate">{label}</span>
          <span className={`font-display font-semibold shrink-0 tabular-nums ${palette.text}`}>
            {sublabel ?? (showPercent ? `${Math.round(pct)}%` : '')}
          </span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`relative w-full ${heightClass} rounded-full bg-[#080B18]/70 border border-white/[0.06] overflow-hidden`}
      >
        <motion.div
          initial={prefersReducedMotion ? { width: `${pct}%` } : { width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={
            prefersReducedMotion ? { duration: 0 } : { duration: 0.65, delay, ease: MA_EASE }
          }
          className={`h-full rounded-full ${palette.bar}`}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  AnimatedCounter: Crisp Space Grotesk tabular count-up metric              */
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
  durationMs = 650,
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
    <span className={`font-display tabular-nums ${className}`}>
      {prefix}
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  RevealSection / SectionReveal / Stagger / PageTransition                  */
/* -------------------------------------------------------------------------- */

interface RevealSectionProps extends HTMLMotionProps<'div'> {
  children: ReactNode;
  delay?: number;
}

export function RevealSection({ children, delay = 0, className = '', ...props }: RevealSectionProps) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const [revealed, setRevealed] = useState(Boolean(prefersReducedMotion));

  useEffect(() => {
    if (prefersReducedMotion || revealed) return;
    const el = ref.current;
    if (!el) return;

    const checkIfPassedOrVisible = () => {
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight + 60) {
        setRevealed(true);
        return true;
      }
      return false;
    };

    const rafId = requestAnimationFrame(() => {
      checkIfPassedOrVisible();
    });

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight + 60)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.01, rootMargin: '0px 0px 80px 0px' },
    );

    observer.observe(el);
    window.addEventListener('scroll', checkIfPassedOrVisible, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('scroll', checkIfPassedOrVisible);
    };
  }, [prefersReducedMotion, revealed]);

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 14 }}
      animate={revealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 }}
      transition={{ duration: 0.34, delay, ease: MA_EASE }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export const SectionReveal = RevealSection;

export function StaggerContainer({
  children,
  className = '',
  delayChildren = 0.03,
  staggerChildren = 0.05,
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
              hidden: { opacity: 0, y: 12 },
              visible: {
                opacity: 1,
                y: 0,
                transition: { duration: 0.3, ease: MA_EASE },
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
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: MA_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
