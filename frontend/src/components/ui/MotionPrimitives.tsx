'use client';

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  type HTMLMotionProps,
} from 'framer-motion';

/* -------------------------------------------------------------------------- */
/*  Momentum V2 motion language                                               */
/* -------------------------------------------------------------------------- */
export const MA_EASE = [0.22, 1, 0.36, 1] as const;

/* -------------------------------------------------------------------------- */
/*  ScrollProgressLine: Precision 2px blue→arctic filament at top edge        */
/* -------------------------------------------------------------------------- */

export function ScrollProgressLine() {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  if (prefersReducedMotion) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="fixed top-0 left-0 right-0 h-[2px] z-[60] origin-left bg-gradient-to-r from-[#7C9BFF] via-[#93AEFF] to-[#A8D8E8] pointer-events-none"
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  AuroraBackground: Restrained deep-space #0F141E atmospheric lighting      */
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
      } bg-[#0F141E] ${className}`}
    >
      <div
        className="absolute inset-0"
        style={{
          background: isHero
            ? 'radial-gradient(ellipse 68% 50% at 72% 28%, rgba(124,155,255,0.14) 0%, rgba(168,216,232,0.08) 38%, transparent 70%), radial-gradient(ellipse 52% 45% at 14% 12%, rgba(23,30,46,0.72) 0%, transparent 64%), radial-gradient(ellipse 60% 40% at 50% 100%, rgba(124,155,255,0.05) 0%, transparent 72%)'
            : isAuth
            ? 'radial-gradient(ellipse 65% 58% at 22% 45%, rgba(23,30,46,0.78) 0%, rgba(124,155,255,0.09) 46%, transparent 70%), radial-gradient(ellipse 45% 45% at 88% 18%, rgba(168,216,232,0.06) 0%, transparent 65%)'
            : 'radial-gradient(ellipse 58% 42% at 60% -12%, rgba(32,42,61,0.45) 0%, transparent 68%), radial-gradient(ellipse 42% 35% at 96% 96%, rgba(124,155,255,0.04) 0%, transparent 70%)',
        }}
      />

      {(isHero || isAuth) && (
        <div
          className={`absolute inset-0 bg-aurora-grid mask-radial-fade ${
            isHero ? 'opacity-50' : 'opacity-30'
          }`}
        />
      )}

      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#7C9BFF]/30 to-transparent" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  TiltSurface: Interactive 3D perspective card with moving specular light   */
/* -------------------------------------------------------------------------- */

export function TiltSurface({
  children,
  className = '',
  maxTilt = 6,
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const [glare, setGlare] = useState({ x: 50, y: 50, active: false });
  const rotX = useMotionValue(0);
  const rotY = useMotionValue(0);
  const smoothX = useSpring(rotX, { stiffness: 260, damping: 24 });
  const smoothY = useSpring(rotY, { stiffness: 260, damping: 24 });

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className="perspective-1200 h-full">
      <motion.div
        ref={ref}
        style={{
          rotateX: smoothX,
          rotateY: smoothY,
          transformStyle: 'preserve-3d',
        }}
        onPointerMove={(e) => {
          const el = ref.current;
          if (!el) return;
          const rect = el.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width;
          const py = (e.clientY - rect.top) / rect.height;
          rotY.set((px - 0.5) * maxTilt * 2);
          rotX.set((0.5 - py) * maxTilt * 2);
          setGlare({ x: px * 100, y: py * 100, active: true });
        }}
        onPointerLeave={() => {
          rotX.set(0);
          rotY.set(0);
          setGlare((g) => ({ ...g, active: false }));
        }}
        className={`relative h-full overflow-hidden ${className}`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: glare.active ? 1 : 0,
            background: `radial-gradient(circle 240px at ${glare.x}% ${glare.y}%, rgba(124,155,255,0.11), transparent 70%)`,
          }}
        />
        <div className="relative z-10 h-full">{children}</div>
      </motion.div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  MagneticButton: Subtle cursor-attracted spring wrapper                    */
/* -------------------------------------------------------------------------- */

export function MagneticButton({
  children,
  className = '',
  strength = 0.22,
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 300, damping: 22 });
  const sy = useSpring(my, { stiffness: 300, damping: 22 });

  if (prefersReducedMotion) return <div className={className}>{children}</div>;

  return (
    <motion.div
      ref={ref}
      style={{ x: sx, y: sy }}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        mx.set((e.clientX - (rect.left + rect.width / 2)) * strength);
        my.set((e.clientY - (rect.top + rect.height / 2)) * strength);
      }}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      className={`inline-flex ${className}`}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  SplitTextReveal: Character/word masked entrance for hero headlines        */
/* -------------------------------------------------------------------------- */

export function SplitTextReveal({
  text,
  className = '',
  delay = 0,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  const words = text.split(' ');

  if (prefersReducedMotion) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={`inline-block ${className}`} aria-label={text}>
      {words.map((word, wIdx) => (
        <span key={`${word}-${wIdx}`} className="inline-block overflow-hidden align-top mr-[0.26em] last:mr-0">
          <motion.span
            className="inline-block"
            initial={{ y: '105%', opacity: 0 }}
            animate={{ y: '0%', opacity: 1 }}
            transition={{
              duration: 0.58,
              delay: delay + wIdx * 0.075,
              ease: MA_EASE,
            }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  SpotlightCard / GlassCard: Architectural Momentum #131A27 surface         */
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
      whileHover={hoverLift && !prefersReducedMotion ? { y: -4 } : undefined}
      transition={{ duration: 0.28, ease: MA_EASE }}
      className={`group relative rounded-2xl border border-white/[0.08] bg-[#171E2E] shadow-[inset_0_1px_0_rgba(255,255,255,0.035),0_12px_32px_rgba(4,8,16,0.38)] transition-colors hover:border-[#7C9BFF]/30 ${className}`}
    >
      {children}
    </motion.div>
  );
}

export const GlassCard = SpotlightCard;

/* -------------------------------------------------------------------------- */
/*  AnimatedProgressBar                                                       */
/* -------------------------------------------------------------------------- */

const PROGRESS_TONES = {
  primary: {
    bar: 'bg-gradient-to-r from-[#7C9BFF] to-[#93AEFF]',
    text: 'text-[#7C9BFF]',
  },
  arctic: {
    bar: 'bg-gradient-to-r from-[#7C9BFF] to-[#A8D8E8]',
    text: 'text-[#A8D8E8]',
  },
  gold: {
    bar: 'bg-gradient-to-r from-[#E6CFA8] to-[#F6C87E]',
    text: 'text-[#E6CFA8]',
  },
  coral: {
    bar: 'bg-gradient-to-r from-[#F29B9B] to-[#E99A9A]',
    text: 'text-[#F29B9B]',
  },
  emerald: {
    bar: 'bg-gradient-to-r from-[#6EE7B7] to-[#7C9BFF]',
    text: 'text-[#6EE7B7]',
  },
  amber: {
    bar: 'bg-gradient-to-r from-[#E6CFA8] to-[#E9A96B]',
    text: 'text-[#E6CFA8]',
  },
  cyan: {
    bar: 'bg-gradient-to-r from-[#7C9BFF] to-[#A8D8E8]',
    text: 'text-[#A8D8E8]',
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
        className={`relative w-full ${heightClass} rounded-full bg-[#0F141E]/85 border border-white/[0.06] overflow-hidden`}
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
/*  AnimatedCounter                                                           */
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
/*  RevealSection (never stuck hidden on fast scroll jumps)                   */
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
      initial={{ opacity: 0, y: 16 }}
      animate={revealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
      transition={{ duration: 0.42, delay, ease: MA_EASE }}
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
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, ease: MA_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
