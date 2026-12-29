'use client';

import { motion, useReducedMotion } from 'framer-motion';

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
 * Reusable Momentum brand mark — Midnight Serenity slate, teal & ice blue sculpted "M".
 */
export function MomentumLogo({
  showWordmark = false,
  size = 'md',
  animated = false,
  className = '',
}: MomentumLogoProps) {
  const prefersReducedMotion = useReducedMotion();
  const px = MARK_PX[size];
  const uid = `ms-${size}-${animated ? 'a' : 's'}`;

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
          <stop offset="0%" stopColor="#1B2933" />
          <stop offset="50%" stopColor="#539895" />
          <stop offset="100%" stopColor="#75C9C1" />
        </linearGradient>
        <linearGradient id={`${uid}-center`} x1="18" y1="12" x2="46" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A8D8E8" />
          <stop offset="55%" stopColor="#75C9C1" />
          <stop offset="100%" stopColor="#4A8A94" />
        </linearGradient>
        <linearGradient id={`${uid}-right`} x1="38" y1="54" x2="54" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#24343E" />
          <stop offset="55%" stopColor="#6DAAB9" />
          <stop offset="100%" stopColor="#A8D8E8" />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(232,238,241,0.35)" />
          <stop offset="55%" stopColor="rgba(168,216,232,0.18)" />
          <stop offset="100%" stopColor="rgba(117,201,193,0.32)" />
        </linearGradient>
      </defs>

      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill="#15212B"
        stroke={`url(#${uid}-rim)`}
        strokeWidth="1.25"
      />

      <path d="M13 48L20 16H28L21 48H13Z" fill={`url(#${uid}-left)`} />
      <path d="M20 16H28L34.5 34L44 16H51L36.5 43H31.5L20 16Z" fill={`url(#${uid}-center)`} />
      <path d="M43 48L46.5 29L51 16L54 48H43Z" fill={`url(#${uid}-right)`} opacity="0.96" />
      <path d="M22.5 18L33.5 37.5L44.5 18" stroke="rgba(232,238,241,0.42)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );

  const wrappedMark =
    animated && !prefersReducedMotion ? (
      <motion.span
        className="inline-flex items-center justify-center"
        whileHover={{ scale: 1.05, rotateY: 10 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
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
      <span className={`font-display font-bold uppercase text-[#E8EEF1] leading-none select-none ${WORD_CLS[size]}`}>
        Momentum
      </span>
    </span>
  );
}
