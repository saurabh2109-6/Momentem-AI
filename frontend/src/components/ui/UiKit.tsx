'use client';

import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Loader2, X, type LucideIcon } from 'lucide-react';
import { MA_EASE } from './MotionPrimitives';

/* -------------------------------------------------------------------------- */
/*  Formatting helper — consistent capitalization for greetings & names       */
/* -------------------------------------------------------------------------- */
export function formatDisplayName(raw?: string | null, fallback = 'Student'): string {
  const clean = (raw || '').trim();
  if (!clean) return fallback;
  return clean
    .split(/\s+/)
    .map((word) => (word.length > 0 ? word.charAt(0).toUpperCase() + word.slice(1) : ''))
    .join(' ');
}

export function formatFirstName(raw?: string | null, fallback = 'Student'): string {
  return formatDisplayName(raw, fallback).split(' ')[0] || fallback;
}

/* -------------------------------------------------------------------------- */
/*  Reusable Buttons                                                          */
/* -------------------------------------------------------------------------- */
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  children: ReactNode;
}

export function GradientButton({
  loading,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={`btn-shimmer inline-flex items-center justify-center gap-2 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] px-5 h-10 text-sm font-bold text-[#0F141E] transition-all duration-200 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${className}`}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

export function AnimatedButton({
  loading,
  disabled,
  className = '',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.10] bg-[#171E2E] hover:border-[#7C9BFF]/35 hover:bg-[#202A3D] px-4 h-10 text-sm font-medium text-[#E2E8F0] transition-all duration-200 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${className}`}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  Shared Uniform Option Pill Selector (Quiz Battle & Solo Practice)         */
/* -------------------------------------------------------------------------- */
export interface PillOption<T extends string | number> {
  value: T;
  label: string;
}

export function OptionPillGroup<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: ReadonlyArray<PillOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`flex flex-wrap items-center gap-2 ${className}`}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center justify-center h-9 min-w-[52px] px-3.5 rounded-xl border text-xs font-semibold tabular-nums transition-all duration-200 active:scale-95 cursor-pointer ${
              selected
                ? 'bg-[#7C9BFF] border-[#7C9BFF] text-[#0F141E] shadow-[0_6px_18px_rgba(124,155,255,0.22)]'
                : 'bg-[#0F141E] border-white/[0.08] text-[#94A3B8] hover:text-[#E2E8F0] hover:border-[#7C9BFF]/35 hover:bg-[#202A3D]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export const QUESTION_COUNT_OPTIONS: ReadonlyArray<PillOption<number>> = [
  { value: 3, label: '3Q' },
  { value: 5, label: '5Q' },
  { value: 7, label: '7Q' },
  { value: 10, label: '10Q' },
  { value: 15, label: '15Q' },
];

export const TIME_PER_QUESTION_OPTIONS: ReadonlyArray<PillOption<number>> = [
  { value: 15, label: '15s' },
  { value: 20, label: '20s' },
  { value: 30, label: '30s' },
  { value: 45, label: '45s' },
  { value: 60, label: '60s' },
];

/* -------------------------------------------------------------------------- */
/*  StatCard                                                                  */
/* -------------------------------------------------------------------------- */
interface StatCardProps {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  accent?: 'blue' | 'lavender' | 'mint' | 'amber' | 'violet' | 'indigo' | 'cyan' | 'emerald';
  helper?: string;
  className?: string;
}

const STAT_LINES = {
  blue: 'text-[#7C9BFF] bg-[#7C9BFF]',
  lavender: 'text-[#A78BFA] bg-[#A78BFA]',
  mint: 'text-[#6EE7B7] bg-[#6EE7B7]',
  amber: 'text-[#F6C87E] bg-[#F6C87E]',
  // Legacy aliases mapped cleanly onto Soft Midnight Indigo + Warm Slate
  violet: 'text-[#A78BFA] bg-[#A78BFA]',
  indigo: 'text-[#7C9BFF] bg-[#7C9BFF]',
  cyan: 'text-[#7C9BFF] bg-[#7C9BFF]',
  emerald: 'text-[#6EE7B7] bg-[#6EE7B7]',
} as const;

export function StatCard({
  label,
  value,
  icon: Icon,
  accent = 'blue',
  helper,
  className = '',
}: StatCardProps) {
  const [textTone, lineTone] = STAT_LINES[accent].split(' ');
  return (
    <div
      className={`relative border-t border-white/[0.10] bg-transparent pt-4 pb-2 px-1 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#7C9BFF]/35 ${className}`}
    >
      <span className={`absolute top-0 left-0 w-7 h-[2px] ${lineTone}`} />
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-display uppercase tracking-[0.14em] text-[#94A3B8]">
          {label}
        </span>
        <Icon className={`w-3.5 h-3.5 shrink-0 ${textTone}`} />
      </div>
      <div className="font-display text-2xl sm:text-3xl font-bold text-[#E2E8F0] tabular-nums tracking-tight">
        {value}
      </div>
      {helper && <p className="mt-1 text-xs text-[#718096]">{helper}</p>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Canonical UserAvatar — renders real uploaded image w/ safe fallback loop  */
/* -------------------------------------------------------------------------- */
interface UserAvatarProps {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  borderTone?: string;
  className?: string;
}

const AVATAR_SIZES = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-20 h-20 text-2xl',
} as const;

const AVATAR_DOT_SIZES = {
  xs: 'w-2 h-2',
  sm: 'w-2.5 h-2.5',
  md: 'w-3 h-3',
  lg: 'w-3 h-3',
  xl: 'w-4 h-4',
} as const;

export function UserAvatar({
  name,
  src,
  size = 'md',
  isOnline,
  borderTone = 'border-[#0F141E]',
  className = '',
}: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const showImage = Boolean(cleanSrc) && failedSrc !== cleanSrc;
  const displayName = formatDisplayName(name, 'M');
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className={`relative inline-flex shrink-0 ${AVATAR_SIZES[size]} ${className}`}>
      {showImage ? (
        <img
          src={cleanSrc}
          alt={displayName}
          onError={() => setFailedSrc(cleanSrc)}
          className="w-full h-full rounded-full object-cover border border-white/[0.12] bg-[#202A3D]"
        />
      ) : (
        <div
          aria-label={displayName}
          className="w-full h-full rounded-full bg-[#202A3D] border border-white/[0.12] flex items-center justify-center font-heading font-bold text-[#E2E8F0] select-none"
        >
          {initial}
        </div>
      )}
      {typeof isOnline === 'boolean' && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 ${AVATAR_DOT_SIZES[size]} rounded-full border-2 ${borderTone} ${
            isOnline ? 'bg-[#6EE7B7]' : 'bg-[#718096]'
          }`}
          aria-label={isOnline ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Shared 7-Day Sliding Window Date Strip (MON–SUN + floating Today pill)    */
/* -------------------------------------------------------------------------- */
export interface SlidingDateItem {
  dateStr: string;
  dayNum: number;
  monthShort: string;
  dayName: string; // Always MON, TUE, WED, THU, FRI, SAT, SUN
  isToday: boolean;
  goalCount: number;
  doneCount?: number;
}

export function SlidingDateStrip({
  dates,
  stripKey,
  direction,
  selectedDate,
  todayKey,
  onSelectDate,
  onShiftStrip,
  onJumpToday,
  headerLeft,
  headerRight,
  showDatePicker = true,
  className = '',
}: {
  dates: SlidingDateItem[];
  stripKey: string;
  direction: number;
  selectedDate: string;
  todayKey: string;
  onSelectDate: (dateStr: string) => void;
  onShiftStrip: (deltaDays: number) => void;
  onJumpToday: () => void;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  showDatePicker?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-white/[0.08] bg-[#171E2E] p-4 sm:p-5 space-y-4 shadow-[0_12px_32px_rgba(4,8,16,0.34)] ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">{headerLeft}</div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[#0F141E] border border-white/[0.08] rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => onShiftStrip(-7)}
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors active:scale-95 cursor-pointer"
              aria-label="Previous 7 days"
              title="Previous 7 days"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onJumpToday}
              className="px-3 py-1 rounded-lg text-xs font-semibold text-[#E2E8F0] hover:bg-[#202A3D] transition-colors active:scale-95 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => onShiftStrip(7)}
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors active:scale-95 cursor-pointer"
              aria-label="Next 7 days"
              title="Next 7 days"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {showDatePicker && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onSelectDate(e.target.value);
              }}
              className="h-9 px-3 rounded-xl bg-[#0F141E] border border-white/[0.08] text-xs font-medium text-[#E2E8F0] focus:outline-none focus:border-[#7C9BFF] hover:border-[#7C9BFF]/30 transition-colors"
              aria-label="Jump to date"
            />
          )}
          {headerRight}
        </div>
      </div>

      {/* Cohesive sliding 7-day window */}
      <div className="relative overflow-hidden pt-2.5 -mt-1.5">
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={stripKey}
            custom={direction}
            initial={{ opacity: 0, x: direction >= 0 ? 44 : -44 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction >= 0 ? -44 : 44 }}
            transition={{ duration: 0.24, ease: MA_EASE }}
            className="grid grid-cols-7 gap-1.5 sm:gap-2.5 w-full"
          >
            {dates.map((d) => {
              const isSelected = d.dateStr === selectedDate;
              const isPast = d.dateStr < todayKey;
              const allDone =
                typeof d.doneCount === 'number' &&
                d.goalCount > 0 &&
                d.doneCount === d.goalCount;

              return (
                <button
                  key={d.dateStr}
                  type="button"
                  onClick={() => onSelectDate(d.dateStr)}
                  className={`relative min-w-0 h-[90px] sm:h-[96px] rounded-xl sm:rounded-2xl border px-1 sm:px-2 pt-3 pb-2 flex flex-col items-center justify-between transition-all duration-200 active:scale-95 cursor-pointer ${
                    isSelected
                      ? 'bg-[#7C9BFF] border-[#7C9BFF] text-[#0F141E] shadow-[0_10px_24px_rgba(124,155,255,0.28)]'
                      : d.isToday
                      ? 'bg-[#202A3D] border-[#7C9BFF]/45 text-[#E2E8F0] hover:border-[#7C9BFF]/70'
                      : isPast
                      ? 'bg-[#131A27] border-white/[0.06] text-[#94A3B8] hover:bg-[#202A3D]/70 hover:text-[#E2E8F0]'
                      : 'bg-[#131A27] border-white/[0.08] text-[#E2E8F0] hover:border-[#7C9BFF]/30 hover:bg-[#202A3D]'
                  }`}
                >
                  {/* Floating Today Pill */}
                  {d.isToday && (
                    <span
                      className={`absolute -top-2.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider leading-none shadow-sm whitespace-nowrap ${
                        isSelected
                          ? 'bg-[#0F141E] text-[#7C9BFF] border border-[#7C9BFF]/40'
                          : 'bg-[#7C9BFF] text-[#0F141E]'
                      }`}
                    >
                      Today
                    </span>
                  )}

                  <div className="flex flex-col items-center leading-tight">
                    <span
                      className={`text-[9px] sm:text-[10px] font-display font-bold uppercase tracking-wider ${
                        isSelected
                          ? 'text-[#0F141E]/85'
                          : isPast
                          ? 'text-[#718096]'
                          : 'text-[#94A3B8]'
                      }`}
                    >
                      {d.dayName}
                    </span>
                    <span
                      className={`text-[8px] sm:text-[9px] font-semibold uppercase ${
                        isSelected ? 'text-[#0F141E]/65' : 'text-[#718096]'
                      }`}
                    >
                      {d.monthShort}
                    </span>
                  </div>

                  <span className="font-display text-lg sm:text-xl font-bold leading-none tabular-nums">
                    {d.dayNum}
                  </span>

                  <div className="flex items-center justify-center h-4">
                    {d.goalCount > 0 ? (
                      <span
                        className={`text-[9px] sm:text-[10px] font-display font-bold px-1.5 leading-4 rounded-full tabular-nums ${
                          isSelected
                            ? 'bg-[#0F141E]/18 text-[#0F141E]'
                            : allDone
                            ? 'bg-[#6EE7B7]/16 text-[#6EE7B7]'
                            : 'bg-[#7C9BFF]/14 text-[#7C9BFF]'
                        }`}
                      >
                        {typeof d.doneCount === 'number'
                          ? `${d.doneCount}/${d.goalCount}`
                          : d.goalCount}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Remaining Shared Components                                               */
/* -------------------------------------------------------------------------- */
export function AchievementBadge({
  title,
  unlocked,
  icon: Icon,
}: {
  title: string;
  unlocked: boolean;
  icon: LucideIcon;
}) {
  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium ${
        unlocked
          ? 'bg-[#202A3D] border-[#A78BFA]/30 text-[#E2E8F0]'
          : 'bg-[#0F141E] border-white/[0.08] text-[#94A3B8] opacity-60'
      }`}
    >
      <Icon className={`w-3.5 h-3.5 ${unlocked ? 'text-[#A78BFA]' : 'text-[#718096]'}`} />
      <span>{title}</span>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#131A27]/70 p-8 text-center space-y-3">
      <div className="w-11 h-11 rounded-xl bg-[#202A3D] border border-white/[0.08] flex items-center justify-center text-[#7C9BFF] mx-auto">
        <Icon className="w-5 h-5" />
      </div>
      <div className="space-y-1">
        <p className="font-heading text-sm font-semibold text-[#E2E8F0]">{title}</p>
        <p className="text-xs text-[#94A3B8] max-w-sm mx-auto">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ className = 'h-24 w-full' }: { className?: string }) {
  return <div className={`rounded-xl bg-[#171E2E] border border-white/[0.06] animate-pulse ${className}`} />;
}

export function ConfirmationModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/75"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2, ease: MA_EASE }}
            className="relative z-10 w-full max-w-md rounded-2xl border border-white/[0.10] bg-[#171E2E] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-heading text-base font-bold text-[#E2E8F0]">{title}</h3>
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#94A3B8] leading-relaxed">{message}</p>
            <div className="flex justify-end gap-2.5 pt-2">
              <AnimatedButton type="button" onClick={onClose}>
                {cancelLabel}
              </AnimatedButton>
              <button
                type="button"
                onClick={() => {
                  onConfirm();
                  onClose();
                }}
                className={`px-5 h-10 rounded-xl text-sm font-bold cursor-pointer transition-all active:scale-95 ${
                  destructive
                    ? 'bg-[#F29B9B] hover:bg-[#f5b0b0] text-[#0F141E]'
                    : 'bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E]'
                }`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
