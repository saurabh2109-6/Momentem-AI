'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, X, type LucideIcon } from 'lucide-react';
import { MA_EASE } from './MotionPrimitives';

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
      className={`btn-shimmer inline-flex items-center justify-center gap-2 rounded-full bg-[#E8EEF1] hover:bg-[#75C9C1] px-5 h-10 text-sm font-bold text-[#101820] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${className}`}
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
      className={`inline-flex items-center justify-center gap-2 rounded-full border border-white/[0.12] bg-[#15212B] hover:border-[#75C9C1]/45 hover:bg-[#24343E] px-4 h-10 text-sm font-medium text-[#E8EEF1] transition-all active:scale-[0.985] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${className}`}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

interface StatCardProps {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  accent?: 'violet' | 'indigo' | 'cyan' | 'emerald' | 'amber';
  helper?: string;
  className?: string;
}

const STAT_LINES = {
  violet: 'text-[#75C9C1] bg-[#75C9C1]',
  indigo: 'text-[#A8D8E8] bg-[#A8D8E8]',
  cyan: 'text-[#75C9C1] bg-[#75C9C1]',
  emerald: 'text-[#8BCBB0] bg-emerald-400',
  amber: 'text-[#E6CFA8] bg-amber-300',
} as const;

export function StatCard({
  label,
  value,
  icon: Icon,
  accent = 'cyan',
  helper,
  className = '',
}: StatCardProps) {
  const [textTone, lineTone] = STAT_LINES[accent].split(' ');
  return (
    <div
      className={`relative border-t border-white/[0.12] bg-transparent pt-4 pb-2 px-1 transition-colors hover:border-white/30 ${className}`}
    >
      <span className={`absolute top-0 left-0 w-7 h-[2px] ${lineTone}`} />
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[11px] font-display uppercase tracking-[0.14em] text-[#91A4AE]">
          {label}
        </span>
        <Icon className={`w-3.5 h-3.5 shrink-0 ${textTone}`} />
      </div>
      <div className="font-display text-2xl sm:text-3xl font-bold text-[#E8EEF1] tabular-nums tracking-tight">
        {value}
      </div>
      {helper && <p className="mt-1 text-xs text-[#91A4AE]">{helper}</p>}
    </div>
  );
}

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
  const initial = (name || 'M').charAt(0).toUpperCase();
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
          className={`${AVATAR_SIZES[size]} rounded-full bg-[#24343E] border border-white/[0.14] flex items-center justify-center font-heading font-bold text-[#E8EEF1]`}
        >
          {initial}
        </div>
      )}
      {typeof isOnline === 'boolean' && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#101820] ${
            isOnline ? 'bg-emerald-400' : 'bg-slate-500'
          }`}
          aria-label={isOnline ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
}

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
      className={`inline-flex items-center gap-2 px-3 py-1.5 border text-xs font-medium ${
        unlocked
          ? 'bg-[#24343E] border-[#75C9C1]/35 text-[#E8EEF1]'
          : 'bg-[#101820] border-white/[0.08] text-[#91A4AE] opacity-60'
      }`}
    >
      <Icon className={`w-3.5 h-3.5 ${unlocked ? 'text-[#75C9C1]' : 'text-[#91A4AE]'}`} />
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
    <div className="border border-dashed border-white/[0.14] bg-[#15212B]/60 p-8 text-center space-y-3">
      <div className="w-11 h-11 bg-[#24343E] border border-white/[0.1] flex items-center justify-center text-[#75C9C1] mx-auto">
        <Icon className="w-5 h-5" />
      </div>
      <div className="space-y-1">
        <p className="font-heading text-sm font-semibold text-[#E8EEF1]">{title}</p>
        <p className="text-xs text-[#91A4AE] max-w-sm mx-auto">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton({ className = 'h-24 w-full' }: { className?: string }) {
  return <div className={`bg-[#15212B] border border-white/[0.06] animate-pulse ${className}`} />;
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
            className="fixed inset-0 bg-black/80"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2, ease: MA_EASE }}
            className="relative z-10 w-full max-w-md border border-white/[0.12] bg-[#15212B] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-heading text-base font-bold text-[#E8EEF1]">{title}</h3>
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-[#91A4AE] hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#91A4AE] leading-relaxed">{message}</p>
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
                className={`px-5 h-10 rounded-full text-sm font-bold cursor-pointer transition-colors ${
                  destructive
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : 'bg-[#E8EEF1] hover:bg-[#75C9C1] text-[#101820]'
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
