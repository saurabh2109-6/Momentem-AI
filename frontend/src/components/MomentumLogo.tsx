'use client';

import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';

interface MomentumLogoProps {
  showWordmark?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  animated?: boolean;
  className?: string;
}

const MARK_PX = {
  xs: 24,
  sm: 32,
  md: 38,
  lg: 46,
  xl: 60,
} as const;

const WORD_CLS = {
  xs: 'text-xs tracking-[0.18em]',
  sm: 'text-sm tracking-[0.2em]',
  md: 'text-[15px] tracking-[0.22em]',
  lg: 'text-lg tracking-[0.24em]',
  xl: 'text-2xl tracking-[0.24em]',
} as const;

/**
 * Reusable Momentum brand mark — Soft Midnight Indigo sculpted "M".
 */
export function MomentumLogo({
  showWordmark = false,
  size = 'md',
  animated = false,
  className = '',
}: MomentumLogoProps) {
  const prefersReducedMotion = useReducedMotion();
  const px = MARK_PX[size];
  const uid = `mm-${size}-${animated ? 'a' : 's'}`;
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 320, damping: 22 });
  const sry = useSpring(ry, { stiffness: 320, damping: 22 });

  const mark = (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Momentum"
      className="shrink-0 overflow-visible"
    >
      <defs>
        <linearGradient id={`${uid}-left`} x1="10" y1="54" x2="26" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#171E2E" />
          <stop offset="50%" stopColor="#5371D4" />
          <stop offset="100%" stopColor="#7C9BFF" />
        </linearGradient>
        <linearGradient id={`${uid}-center`} x1="18" y1="12" x2="46" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="55%" stopColor="#7C9BFF" />
          <stop offset="100%" stopColor="#4F6AC7" />
        </linearGradient>
        <linearGradient id={`${uid}-right`} x1="38" y1="54" x2="54" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#202A3D" />
          <stop offset="55%" stopColor="#6BA8E5" />
          <stop offset="100%" stopColor="#A8D8E8" />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(226,232,240,0.34)" />
          <stop offset="55%" stopColor="rgba(124,155,255,0.22)" />
          <stop offset="100%" stopColor="rgba(168,216,232,0.30)" />
        </linearGradient>
      </defs>

      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill="#131A27"
        stroke={`url(#${uid}-rim)`}
        strokeWidth="1.25"
      />

      <path d="M13 48L20 16H28L21 48H13Z" fill={`url(#${uid}-left)`} />
      <path d="M20 16H28L34.5 34L44 16H51L36.5 43H31.5L20 16Z" fill={`url(#${uid}-center)`} />
      <path d="M43 48L46.5 29L51 16L54 48H43Z" fill={`url(#${uid}-right)`} opacity="0.96" />
      <path d="M22.5 18L33.5 37.5L44.5 18" stroke="rgba(226,232,240,0.46)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );

  const wrappedMark =
    animated && !prefersReducedMotion ? (
      <motion.span
        className="inline-flex items-center justify-center drop-shadow-[0_8px_16px_rgba(2,6,14,0.65)]"
        style={{ rotateX: srx, rotateY: sry, transformPerspective: 420, transformStyle: 'preserve-3d' }}
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.94 }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
          const y = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
          ry.set(x * 26);
          rx.set(-y * 26);
        }}
        onPointerLeave={() => {
          rx.set(0);
          ry.set(0);
        }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
      >
        {mark}
      </motion.span>
    ) : (
      mark
    );

  if (!showWordmark) {
    return <span className={`inline-flex items-center shrink-0 ${className}`}>{wrappedMark}</span>;
  }

  return (
    <span className={`inline-flex items-center gap-3 shrink-0 ${className}`}>
      {wrappedMark}
      <span className={`font-display font-bold uppercase text-[#E2E8F0] leading-none select-none ${WORD_CLS[size]}`}>
        Momentum
      </span>
    </span>
  );
}
