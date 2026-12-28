'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, X, type LucideIcon } from 'lucide-react';
import { MA_EASE } from './MotionPrimitives';

/* -------------------------------------------------------------------------- */
/*  GradientButton & AnimatedButton                                           */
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
      className={`btn-shimmer inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] hover:from-[#9569FA] hover:to-[#7074F5] px-5 h-10 text-sm font-semibold text-[#F8FAFC] shadow-[0_6px_20px_rgba(139,92,246,0.28)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${className}`}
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
      className={`inline-flex items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#1C2540] hover:bg-[#243052] hover:border-white/[0.18] px-4 h-10 text-sm font-medium text-[#F8FAFC] transition-all active:scale-[0.985] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${className}`}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  StatCard                                                                  */
/* -------------------------------------------------------------------------- */

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  accent?: 'violet' | 'indigo' | 'cyan' | 'emerald' | 'amber';
  helper?: string;
  className?: string;
}

const STAT_ACCENTS = {
  violet: 'bg-[#8B5CF6]/15 border-[#8B5CF6]/30 text-[#C4B5FD]',
  indigo: 'bg-[#6366F1]/15 border-[#6366F1]/30 text-[#C4B5FD]',
  cyan: 'bg-[#22D3EE]/12 border-[#22D3EE]/30 text-[#22D3EE]',
  emerald: 'bg-[#22C55E]/12 border-[#22C55E]/30 text-[#22C55E]',
  amber: 'bg-[#F59E0B]/12 border-[#F59E0B]/30 text-[#F59E0B]',
} as const;

export function StatCard({
  label,
  value,
  icon: Icon,
  accent = 'violet',
  helper,
  className = '',
}: StatCardProps) {
  return (
    <div
      className={`rounded-2xl border border-white/[0.08] bg-[#151C32] p-5 transition-colors hover:border-[#8B5CF6]/30 ${className}`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="text-xs font-medium text-[#94A3B8]">{label}</span>
        <span className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${STAT_ACCENTS[accent]}`}>
          <Icon className="w-4 h-4" />
        </span>
      </div>
      <div className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFC] tabular-nums tracking-tight">
        {value}
      </div>
      {helper && <p className="mt-1.5 text-xs text-[#94A3B8]">{helper}</p>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  UserAvatar (with optional real online indicator)                          */
/* -------------------------------------------------------------------------- */

interface UserAvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  isOnline?: boolean;
  className?: string;
}

const AVATAR_SIZES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
} as const;

export function UserAvatar({
  name,
  src,
  size = 'md',
  isOnline,
  className = '',
}: UserAvatarProps) {
  const initial = (name || 'U').charAt(0).toUpperCase();
  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {src ? (
        <img
          src={src}
          alt={name}
          className={`${AVATAR_SIZES[size]} rounded-full object-cover border border-white/10`}
        />
      ) : (
        <div
          className={`${AVATAR_SIZES[size]} rounded-full bg-gradient-to-br from-[#8B5CF6]/80 to-[#6366F1]/80 border border-white/15 flex items-center justify-center font-heading font-bold text-white`}
        >
          {initial}
        </div>
      )}
      {typeof isOnline === 'boolean' && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#101528] ${
            isOnline ? 'bg-[#22C55E]' : 'bg-slate-500'
          }`}
          aria-label={isOnline ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  AchievementBadge                                                          */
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
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium ${
        unlocked
          ? 'bg-[#8B5CF6]/15 border-[#8B5CF6]/35 text-[#C4B5FD]'
          : 'bg-[#101528] border-white/[0.08] text-[#94A3B8] opacity-65'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      <span>{title}</span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  EmptyState & LoadingSkeleton                                              */
/* -------------------------------------------------------------------------- */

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
    <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#101528]/70 p-8 text-center space-y-3">
      <div className="w-12 h-12 rounded-2xl bg-[#1C2540] border border-white/[0.08] flex items-center justify-center text-[#C4B5FD] mx-auto">
        <Icon className="w-5 h-5" />
      </div>
      <div className="space-y-1">
        <p className="font-heading text-sm font-semibold text-[#F8FAFC]">{title}</p>
        <p className="text-xs text-[#94A3B8] max-w-sm mx-auto">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ className = 'h-24 w-full' }: { className?: string }) {
  return (
    <div
      className={`rounded-2xl bg-[#151C32] border border-white/[0.06] animate-pulse ${className}`}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  ConfirmationModal                                                         */
/* -------------------------------------------------------------------------- */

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
            className="relative z-10 w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#151C32] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-heading text-base font-bold text-[#F8FAFC]">{title}</h3>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg text-[#94A3B8] hover:text-white cursor-pointer"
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
                className={`px-4 h-10 rounded-xl text-sm font-semibold text-white cursor-pointer transition-colors ${
                  destructive
                    ? 'bg-[#EF4444] hover:bg-red-500'
                    : 'bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] hover:opacity-95'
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
