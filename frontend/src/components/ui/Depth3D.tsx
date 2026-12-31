'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { MomentumLogo } from '@/components/MomentumLogo';
import { MA_EASE } from '@/components/ui/MotionPrimitives';

/* -------------------------------------------------------------------------- */
/*  DepthCard: Lightweight CSS 3D perspective card (fine-pointer only)        */
/*  Disabled cleanly on touch devices & prefers-reduced-motion for 60fps.     */
/* -------------------------------------------------------------------------- */

export function DepthCard({
  children,
  className = '',
  maxTilt = 3.5,
  elevated = false,
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  elevated?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [canTilt, setCanTilt] = useState(false);
  const [glare, setGlare] = useState({ x: 50, y: 20, active: false });
  const ref = useRef<HTMLDivElement | null>(null);

  const rotX = useMotionValue(0);
  const rotY = useMotionValue(0);
  const smoothX = useSpring(rotX, { stiffness: 280, damping: 26 });
  const smoothY = useSpring(rotY, { stiffness: 280, damping: 26 });

  useEffect(() => {
    if (prefersReducedMotion || typeof window === 'undefined') {
      setCanTilt(false);
      return;
    }
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setCanTilt(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, [prefersReducedMotion]);

  const surfaceCls = elevated ? 'surface-3d-elevated' : 'surface-3d';

  if (!canTilt) {
    return <div className={`relative rounded-2xl ${surfaceCls} ${className}`}>{children}</div>;
  }

  return (
    <div className="perspective-1200">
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
          const px = (e.clientX - rect.left) / Math.max(1, rect.width);
          const py = (e.clientY - rect.top) / Math.max(1, rect.height);
          rotY.set((px - 0.5) * maxTilt * 2);
          rotX.set((0.5 - py) * maxTilt * 2);
          setGlare({ x: px * 100, y: py * 100, active: true });
        }}
        onPointerLeave={() => {
          rotX.set(0);
          rotY.set(0);
          setGlare((g) => ({ ...g, active: false }));
        }}
        className={`relative rounded-2xl overflow-hidden transition-[border-color] duration-200 hover:border-[#7C9BFF]/32 ${surfaceCls} ${className}`}
      >
        {/* Subtle cursor-tracked specular reflection */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: glare.active ? 1 : 0,
            background: `radial-gradient(circle 200px at ${glare.x}% ${glare.y}%, rgba(168,216,232,0.10), transparent 72%)`,
          }}
        />
        <div className="relative z-10">{children}</div>
      </motion.div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  DepthRingChart: Sculpted 3D recessed donut gauge (0 external deps)        */
/* -------------------------------------------------------------------------- */

export function DepthRingChart({
  value,
  max = 100,
  size = 92,
  strokeWidth = 9,
  label,
  sublabel,
  tone = 'blue',
  className = '',
}: {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
  tone?: 'blue' | 'mint' | 'gold' | 'arctic';
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  const r = (size - strokeWidth) / 2 - 4;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - pct / 100);
  const gradId = `mm-ring-${tone}-${size}`;

  const STOPS = {
    blue: ['#7C9BFF', '#A8D8E8'],
    arctic: ['#A8D8E8', '#7C9BFF'],
    mint: ['#6EE7B7', '#A8D8E8'],
    gold: ['#E6CFA8', '#7C9BFF'],
  } as const;
  const [startCol, endCol] = STOPS[tone];

  return (
    <div className={`inline-flex items-center gap-3.5 ${className}`}>
      <div
        className="relative rounded-full surface-3d-well flex items-center justify-center shrink-0"
        style={{ width: size, height: size }}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90 drop-shadow-[0_4px_8px_rgba(2,6,14,0.6)]"
          aria-label={label ? `${label}: ${pct}%` : `${pct}%`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={startCol} />
              <stop offset="100%" stopColor={endCol} />
            </linearGradient>
          </defs>
          {/* Recessed groove track */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(226,232,240,0.06)"
            strokeWidth={strokeWidth}
          />
          {/* Beveled active arc */}
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={
              prefersReducedMotion
                ? { strokeDashoffset: offset }
                : { strokeDashoffset: circumference }
            }
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.85, ease: MA_EASE }}
          />
        </svg>
        {/* Raised inner dial disc */}
        <div
          className="absolute rounded-full surface-3d-elevated flex flex-col items-center justify-center leading-none"
          style={{ width: size - strokeWidth * 2 - 14, height: size - strokeWidth * 2 - 14 }}
        >
          <span className="font-display text-sm sm:text-base font-bold text-[#E2E8F0] tabular-nums">
            {pct}%
          </span>
        </div>
      </div>

      {(label || sublabel) && (
        <div className="min-w-0">
          {label && (
            <p className="font-display text-[11px] font-semibold uppercase tracking-[0.14em] text-[#94A3B8]">
              {label}
            </p>
          )}
          {sublabel && (
            <p className="text-xs font-medium text-[#E2E8F0] mt-0.5 tabular-nums">{sublabel}</p>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  StudyPrism3D: Pure CSS 3D isometric layered study emblem (0 WebGL cost)   */
/* -------------------------------------------------------------------------- */

export function StudyPrism3D({
  icon,
  className = '',
}: {
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`relative w-20 h-20 flex items-center justify-center perspective-1200 select-none ${className}`}
      aria-hidden="true"
    >
      {/* Back isometric slate base plate */}
      <div
        className="absolute w-14 h-14 rounded-2xl bg-[#131A27] border border-[#7C9BFF]/25 shadow-[0_14px_24px_rgba(2,6,14,0.75)] animate-iso-float"
        style={{ transform: 'rotateX(58deg) rotateZ(-36deg) translateZ(-12px)' }}
      />
      {/* Mid translucent arctic plate */}
      <div
        className="absolute w-12 h-12 rounded-2xl bg-gradient-to-br from-[#7C9BFF]/20 to-[#A8D8E8]/12 border border-[#A8D8E8]/35 backdrop-blur-sm"
        style={{ transform: 'rotateX(58deg) rotateZ(-36deg) translateY(-6px)' }}
      />
      {/* Floating front glass tile */}
      <div className="relative z-10 w-11 h-11 rounded-2xl surface-3d-elevated flex items-center justify-center text-[#7C9BFF] animate-float">
        {icon}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  MomentumLoader3D: Sculpted floating 3D emblem loader for route changes    */
/* -------------------------------------------------------------------------- */

export function MomentumLoader3D({ label = 'Loading Momentum...' }: { label?: string }) {
  return (
    <div className="w-full min-h-[260px] flex flex-col items-center justify-center gap-4 p-8 select-none">
      <div className="relative flex items-center justify-center perspective-1200">
        <div
          className="absolute w-24 h-24 rounded-full border border-[#7C9BFF]/28 animate-orbit-slow"
          aria-hidden="true"
        />
        <div
          className="absolute w-28 h-28 rounded-full border border-[#A8D8E8]/18"
          style={{ transform: 'rotateX(70deg) rotateY(-25deg)' }}
          aria-hidden="true"
        />
        <div className="relative p-3 rounded-2xl surface-3d-elevated animate-float">
          <MomentumLogo size="lg" showWordmark={false} animated />
        </div>
      </div>
      <p className="font-display text-xs font-medium tracking-[0.14em] uppercase text-[#94A3B8]">
        {label}
      </p>
    </div>
  );
}
