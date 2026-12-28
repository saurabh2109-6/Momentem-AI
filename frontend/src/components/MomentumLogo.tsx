'use client';

import { motion, useReducedMotion } from 'framer-motion';

interface MomentumLogoProps {
  /** Show "MOMENTUM" wordmark next to the mark. Defaults to false for top-left logo-only usage. */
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
 * Reusable Momentum brand mark — sculptural kinetic "M" built from three precision-beveled planes.
 * Identical geometry is used for the navbar, sidebar, auth screens, loading states, and favicon (icon.svg).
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
          <stop offset="0%" stopColor="#21123F" />
          <stop offset="45%" stopColor="#9146FF" />
          <stop offset="100%" stopColor="#C4B5FD" />
        </linearGradient>
        <linearGradient id={`${uid}-center`} x1="18" y1="12" x2="46" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#36D9FF" />
          <stop offset="55%" stopColor="#397BFF" />
          <stop offset="100%" stopColor="#9146FF" />
        </linearGradient>
        <linearGradient id={`${uid}-right`} x1="38" y1="54" x2="54" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1B3A8A" />
          <stop offset="55%" stopColor="#397BFF" />
          <stop offset="100%" stopColor="#36D9FF" />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(255,255,255,0.45)" />
          <stop offset="50%" stopColor="rgba(54,217,255,0.18)" />
          <stop offset="100%" stopColor="rgba(145,70,255,0.4)" />
        </linearGradient>
      </defs>

      {/* Subtle architectural squircle plate */}
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill="#0C1024"
        stroke={`url(#${uid}-rim)`}
        strokeWidth="1.25"
      />

      {/* Sculpted Momentum "M" left blade */}
      <path d="M13 48L20 16H28L21 48H13Z" fill={`url(#${uid}-left)`} />

      {/* Central kinetic chevron connecting the two angled pillars */}
      <path d="M20 16H28L34.5 34L44 16H51L36.5 43H31.5L20 16Z" fill={`url(#${uid}-center)`} />

      {/* Sculpted Momentum "M" right blade */}
      <path d="M43 48L46.5 29L51 16L54 48H43Z" fill={`url(#${uid}-right)`} opacity="0.96" />

      {/* Razor specular apex highlight */}
      <path d="M22.5 18L33.5 37.5L44.5 18" stroke="rgba(255,255,255,0.42)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );

  const wrappedMark =
    animated && !prefersReducedMotion ? (
      <motion.span
        className="inline-flex items-center justify-center"
        whileHover={{ scale: 1.06, rotateY: 12 }}
        transition={{ type: 'spring', stiffness: 360, damping: 22 }}
        style={{ transformPerspective: 400 }}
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
      <span className={`font-display font-bold uppercase text-[#F8FAFC] leading-none select-none ${WORD_CLS[size]}`}>
        Momentum
      </span>
    </span>
  );
}
