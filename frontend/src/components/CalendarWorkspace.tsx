'use client';

import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit2,
  History,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { MomentumLogo } from '@/components/MomentumLogo';
import { MA_EASE } from '@/components/ui/MotionPrimitives';
import { SlidingDateStrip, type SlidingDateItem } from '@/components/ui/UiKit';

export interface CalendarGoal {
  id: string;
  title: string;
  description?: string | null;
  status: 'TODO' | 'IN_PROGRESS' | 'COMPLETED' | 'MISSED' | 'ARCHIVED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  category: string;
  estimatedTime?: number;
  startAt: string;
  endAt: string;
}

interface CalendarWorkspaceProps<T extends CalendarGoal = CalendarGoal> {
  goals: T[];
  todayKey: string;
  selectedDate: string;
  isMounted: boolean;
  calendarScope: 'day' | 'week' | 'month' | 'past' | 'archived';
  pastFilter: 'all' | 'completed' | 'incomplete';
  onSetCalendarScope: (scope: 'day' | 'week' | 'month' | 'past' | 'archived') => void;
  onSetPastFilter: (f: 'all' | 'completed' | 'incomplete') => void;
  onSelectDate: (dateStr: string) => void;
  onShiftStrip: (days: number) => void;
  onJumpToday: () => void;
  stripKey: string;
  stripDirection: number;
  dateStrip: SlidingDateItem[];
  onToggleGoal: (goal: T) => void | Promise<void>;
  onEditGoal: (goal: T) => void;
  onArchiveGoal: (goal: T, e: React.MouseEvent) => void | Promise<void>;
  onDeleteGoal: (goalId: string, e: React.MouseEvent) => void | Promise<void>;
  // Composer props (bound to existing dashboard state & real POST /goals API)
  newGoalDate: string;
  newGoalTitle: string;
  newGoalDescription: string;
  newGoalTime: string;
  newGoalEstimated: number;
  newGoalPriority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  newGoalCategory: string;
  isSavingGoal: boolean;
  onChangeNewGoalDate: (v: string) => void;
  onChangeNewGoalTitle: (v: string) => void;
  onChangeNewGoalDescription: (v: string) => void;
  onChangeNewGoalTime: (v: string) => void;
  onChangeNewGoalEstimated: (v: number) => void;
  onChangeNewGoalPriority: (v: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT') => void;
  onChangeNewGoalCategory: (v: string) => void;
  onSubmitNewGoal: (e: React.FormEvent) => Promise<void>;
}

function toLocalKey(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseKeyLocal(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

const PRIORITY_STYLES = {
  LOW: {
    label: 'Low',
    bar: 'bg-[#6EE7B7]',
    badge: 'bg-[#6EE7B7]/12 text-[#6EE7B7] border-[#6EE7B7]/28',
  },
  MEDIUM: {
    label: 'Medium',
    bar: 'bg-[#7C9BFF]',
    badge: 'bg-[#7C9BFF]/12 text-[#7C9BFF] border-[#7C9BFF]/28',
  },
  HIGH: {
    label: 'High',
    bar: 'bg-[#F6C87E]',
    badge: 'bg-[#F6C87E]/12 text-[#F6C87E] border-[#F6C87E]/28',
  },
  URGENT: {
    label: 'Urgent',
    bar: 'bg-[#F29B9B]',
    badge: 'bg-[#F29B9B]/12 text-[#F29B9B] border-[#F29B9B]/30',
  },
} as const;

const DURATION_CHIPS = [15, 30, 45, 60, 90];
const CATEGORY_CHIPS = ['Study', 'Work', 'Health', 'Revision'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SCOPE_TABS: Array<{
  id: 'day' | 'week' | 'month' | 'past' | 'archived';
  label: string;
}> = [
  { id: 'day', label: 'Selected Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'past', label: 'Past History' },
  { id: 'archived', label: 'Archived' },
];

export function CalendarWorkspace<T extends CalendarGoal>(props: CalendarWorkspaceProps<T>) {
  const {
    goals,
    todayKey,
    selectedDate,
    isMounted,
    calendarScope,
    pastFilter,
    onSetCalendarScope,
    onSetPastFilter,
    onSelectDate,
    onShiftStrip,
    onJumpToday,
    stripKey,
    stripDirection,
    dateStrip,
    onToggleGoal,
    onEditGoal,
    onArchiveGoal,
    onDeleteGoal,
    newGoalDate,
    newGoalTitle,
    newGoalDescription,
    newGoalTime,
    newGoalEstimated,
    newGoalPriority,
    newGoalCategory,
    isSavingGoal,
    onChangeNewGoalDate,
    onChangeNewGoalTitle,
    onChangeNewGoalDescription,
    onChangeNewGoalTime,
    onChangeNewGoalEstimated,
    onChangeNewGoalPriority,
    onChangeNewGoalCategory,
    onSubmitNewGoal,
  } = props;

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [mobileComposerOpen, setMobileComposerOpen] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [validationMsg, setValidationMsg] = useState<string | null>(null);
  const [monthCursor, setMonthCursor] = useState<string>(() => selectedDate.slice(0, 7));

  const isPastSelectedDate = selectedDate < todayKey;

  const goalsByDate = useMemo(() => {
    const map = new Map<string, T[]>();
    for (const g of goals) {
      if (!g.startAt) continue;
      const dt = new Date(g.startAt);
      if (Number.isNaN(dt.getTime())) continue;
      const key = toLocalKey(dt);
      const list = map.get(key) || [];
      list.push(g);
      map.set(key, list);
    }
    for (const [k, list] of map.entries()) {
      list.sort((a, b) => String(a.startAt).localeCompare(String(b.startAt)));
      map.set(k, list);
    }
    return map;
  }, [goals]);

  const dayGoals = useMemo(() => {
    const raw = goalsByDate.get(selectedDate) || [];
    if (isPastSelectedDate) return raw;
    return raw.filter((g) => g.status !== 'ARCHIVED');
  }, [goalsByDate, isPastSelectedDate, selectedDate]);

  const dayCompletedCount = dayGoals.filter((g) => g.status === 'COMPLETED').length;
  const dayIncompleteCount = dayGoals.length - dayCompletedCount;
  const dayPct = dayGoals.length > 0 ? Math.round((dayCompletedCount / dayGoals.length) * 100) : 0;

  const allPastGoals = useMemo(
    () =>
      goals
        .filter((g) => {
          if (!g.startAt) return false;
          const dt = new Date(g.startAt);
          return !Number.isNaN(dt.getTime()) && toLocalKey(dt) < todayKey;
        })
        .sort((a, b) => String(b.startAt).localeCompare(String(a.startAt))),
    [goals, todayKey],
  );

  const pastCompletedCount = allPastGoals.filter((g) => g.status === 'COMPLETED').length;
  const pastIncompleteCount = allPastGoals.length - pastCompletedCount;
  const pastPct =
    allPastGoals.length > 0 ? Math.round((pastCompletedCount / allPastGoals.length) * 100) : 0;

  const filteredPastGroups = useMemo(() => {
    const filtered = allPastGoals.filter((g) => {
      if (pastFilter === 'completed') return g.status === 'COMPLETED';
      if (pastFilter === 'incomplete') return g.status !== 'COMPLETED';
      return true;
    });
    const grouped = new Map<string, T[]>();
    for (const g of filtered) {
      const k = toLocalKey(new Date(g.startAt));
      const list = grouped.get(k) || [];
      list.push(g);
      grouped.set(k, list);
    }
    return Array.from(grouped.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [allPastGoals, pastFilter]);

  const archivedGoals = useMemo(
    () =>
      goals
        .filter((g) => g.status === 'ARCHIVED')
        .sort((a, b) => String(b.startAt || '').localeCompare(String(a.startAt || ''))),
    [goals],
  );

  // Build 7-day Sunday-Saturday week around selectedDate
  const weekDays = useMemo(() => {
    const sel = parseKeyLocal(selectedDate);
    const start = new Date(sel.getFullYear(), sel.getMonth(), sel.getDate() - sel.getDay());
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = toLocalKey(d);
      const tasks = (goalsByDate.get(key) || []).filter((g) =>
        key < todayKey ? true : g.status !== 'ARCHIVED',
      );
      return {
        key,
        weekday: d.toLocaleDateString('en-US', { weekday: 'short' }),
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('en-US', { month: 'short' }),
        isToday: key === todayKey,
        isPast: key < todayKey,
        tasks,
      };
    });
  }, [goalsByDate, selectedDate, todayKey]);

  // Build proper Monthly Calendar grid
  const monthGrid = useMemo(() => {
    const [yStr, mStr] = monthCursor.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const month = (Number(mStr) || 1) - 1;
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startPad = first.getDay();

    const cells: Array<{
      key: string | null;
      dayNum?: number;
      total?: number;
      done?: number;
      isToday?: boolean;
      isPast?: boolean;
    }> = [];

    for (let i = 0; i < startPad; i++) cells.push({ key: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d);
      const key = toLocalKey(dt);
      const list = (goalsByDate.get(key) || []).filter((g) =>
        key < todayKey ? true : g.status !== 'ARCHIVED',
      );
      cells.push({
        key,
        dayNum: d,
        total: list.length,
        done: list.filter((g) => g.status === 'COMPLETED').length,
        isToday: key === todayKey,
        isPast: key < todayKey,
      });
    }
    return {
      label: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      year,
      month,
      cells,
    };
  }, [goalsByDate, monthCursor, todayKey]);

  const shiftMonth = (delta: number) => {
    const dt = new Date(monthGrid.year, monthGrid.month + delta, 1);
    setMonthCursor(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  };

  const focusComposer = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileComposerOpen(true);
    }
    setTimeout(() => titleInputRef.current?.focus(), 140);
  };

  const handleComposerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalTitle.trim()) {
      setValidationMsg('Enter a task title to add it to your day.');
      return;
    }
    if (newGoalDate < todayKey) {
      setValidationMsg('Past dates are view-only. Choose today or a future date.');
      onChangeNewGoalDate(todayKey);
      return;
    }
    setValidationMsg(null);
    await onSubmitNewGoal(e);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 2600);
    setMobileComposerOpen(false);
  };

  const renderTaskCard = (g: T, isReadOnly: boolean, showDate = false) => {
    const isCompleted = g.status === 'COMPLETED';
    const isArchived = g.status === 'ARCHIVED';
    const pStyle = PRIORITY_STYLES[g.priority] || PRIORITY_STYLES.MEDIUM;
    const isExpanded = expandedTaskId === g.id;
    const startDt = g.startAt ? new Date(g.startAt) : null;
    const timeLabel = startDt
      ? startDt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '--:--';
    const dateLabel = startDt
      ? startDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : '';

    return (
      <motion.div
        key={g.id}
        layout
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.24, ease: MA_EASE }}
        whileHover={{ y: -1.5 }}
        className="group grid grid-cols-[58px_1fr] sm:grid-cols-[72px_1fr] gap-3 sm:gap-4 items-stretch"
      >
        {/* Left Vertical Time Rail */}
        <div className="flex flex-col items-end pt-3 pr-2 border-r border-[#FFFFFF]/10 relative">
          <span className="font-display text-[11px] font-semibold text-[#93AEFF] tabular-nums whitespace-nowrap">
            {timeLabel}
          </span>
          {showDate && (
            <span className="text-[10px] text-[#94A3B8] mt-0.5 whitespace-nowrap">
              {dateLabel}
            </span>
          )}
          <span
            className={`absolute -right-[4px] top-[15px] w-[7px] h-[7px] rounded-full border border-[#0F141E] ${
              isCompleted ? 'bg-[#6EE7B7]' : isArchived ? 'bg-[#F6C87E]' : pStyle.bar
            }`}
          />
        </div>

        {/* Right Task Card */}
        <div
          className={`relative rounded-2xl border p-4 transition-all ${
            isCompleted
              ? 'bg-[#131A27]/80 border-[#6EE7B7]/25'
              : 'bg-[#171E2E] border-[#FFFFFF]/10 hover:border-[#7C9BFF]/35 hover:bg-[#1C2538]'
          }`}
        >
          <span
            className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full ${
              isCompleted ? 'bg-[#6EE7B7]' : isArchived ? 'bg-[#F6C87E]' : pStyle.bar
            }`}
          />

          <div className="flex items-start justify-between gap-3 pl-2">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              {/* Animated Completion Checkbox */}
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => {
                  if (!isReadOnly) onToggleGoal(g);
                }}
                aria-label={isCompleted ? 'Mark incomplete' : 'Mark completed'}
                className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${
                  isCompleted
                    ? 'bg-[#6EE7B7] border-[#6EE7B7] text-[#0F141E]'
                    : 'border-[#94A3B8]/50 hover:border-[#7C9BFF] bg-[#0F141E]/60'
                } ${isReadOnly ? 'cursor-default opacity-75' : 'cursor-pointer active:scale-90'}`}
              >
                <AnimatePresence>
                  {isCompleted && (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      transition={{ duration: 0.16 }}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>

              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setExpandedTaskId(isExpanded ? null : g.id)}
                  className="text-left w-full group/title cursor-pointer"
                >
                  <p
                    className={`text-sm font-semibold transition-colors break-words ${
                      isCompleted ? 'line-through text-[#94A3B8]' : 'text-[#E2E8F0]'
                    }`}
                  >
                    {g.title}
                  </p>
                </button>

                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                      isCompleted
                        ? 'bg-[#6EE7B7]/14 text-[#6EE7B7] border-[#6EE7B7]/28'
                        : pStyle.badge
                    }`}
                  >
                    {isCompleted ? 'Completed' : isArchived ? 'Archived' : pStyle.label}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
                    <Clock className="w-3 h-3" />
                    {g.estimatedTime || 30} min
                  </span>
                  <span className="text-[11px] text-[#94A3B8]/80">· {g.category || 'Study'}</span>
                  {g.description && (
                    <button
                      type="button"
                      onClick={() => setExpandedTaskId(isExpanded ? null : g.id)}
                      className="inline-flex items-center gap-0.5 text-[11px] text-[#7C9BFF] hover:underline cursor-pointer"
                    >
                      Details
                      <ChevronDown
                        className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>
                  )}
                </div>

                <AnimatePresence>
                  {isExpanded && g.description && (
                    <motion.p
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="text-xs text-[#94A3B8] leading-relaxed mt-2.5 pt-2.5 border-t border-[#FFFFFF]/10 overflow-hidden"
                    >
                      {g.description}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {!isReadOnly && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onEditGoal(g)}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-[#202A3D] transition-colors cursor-pointer"
                  title="Edit task"
                  aria-label="Edit task"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => onArchiveGoal(g, e)}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F6C87E] hover:bg-[#202A3D] transition-colors cursor-pointer"
                  title={isArchived ? 'Restore task' : 'Archive task'}
                  aria-label={isArchived ? 'Restore task' : 'Archive task'}
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => onDeleteGoal(g.id, e)}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F29B9B] hover:bg-[#F29B9B]/12 transition-colors cursor-pointer"
                  title="Delete task"
                  aria-label="Delete task"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    );
  };

  const renderComposerForm = (inDrawer = false) => (
    <form onSubmit={handleComposerSubmit} className="space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#FFFFFF]/10">
        <div>
          <h3 className="font-heading text-sm font-bold text-[#E2E8F0]">Create New Task</h3>
          <p className="text-[11px] text-[#94A3B8] mt-0.5">Schedule today or upcoming days</p>
        </div>
        {inDrawer && (
          <button
            type="button"
            onClick={() => setMobileComposerOpen(false)}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
            aria-label="Close composer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {validationMsg && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="px-3 py-2 rounded-xl bg-[#F29B9B]/12 border border-[#F29B9B]/30 text-[11px] text-[#F29B9B]"
          >
            {validationMsg}
          </motion.div>
        )}
        {addedFeedback && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="px-3 py-2 rounded-xl bg-[#6EE7B7]/14 border border-[#6EE7B7]/30 text-[11px] text-[#6EE7B7] font-medium flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" /> Added to your schedule
          </motion.div>
        )}
      </AnimatePresence>

      {/* Date */}
      <div className="space-y-1.5">
        <label className="text-[10px] uppercase font-display font-semibold tracking-[0.16em] text-[#94A3B8] block">
          Schedule Date
        </label>
        <input
          type="date"
          required
          min={todayKey}
          value={newGoalDate < todayKey ? todayKey : newGoalDate}
          onChange={(e) => {
            const picked = e.target.value;
            onChangeNewGoalDate(picked && picked >= todayKey ? picked : todayKey);
          }}
          className="w-full h-10 px-3 rounded-xl bg-[#0F141E] border border-[#FFFFFF]/12 text-xs text-[#E2E8F0] focus:outline-none focus:border-[#7C9BFF] transition-colors"
        />
      </div>

      {/* Title */}
      <div className="space-y-1.5">
        <label className="text-[10px] uppercase font-display font-semibold tracking-[0.16em] text-[#94A3B8] block">
          Task Title
        </label>
        <input
          ref={inDrawer ? undefined : titleInputRef}
          type="text"
          required
          value={newGoalTitle}
          onChange={(e) => {
            onChangeNewGoalTitle(e.target.value);
            if (validationMsg) setValidationMsg(null);
          }}
          placeholder="e.g. Revise Indian Polity notes"
          className="w-full h-10 px-3.5 rounded-xl bg-[#0F141E] border border-[#FFFFFF]/12 text-sm text-[#E2E8F0] placeholder-[#94A3B8]/60 focus:outline-none focus:border-[#7C9BFF] transition-colors"
        />
      </div>

      {/* Description */}
      <div className="space-y-1.5">
        <label className="text-[10px] uppercase font-display font-semibold tracking-[0.16em] text-[#94A3B8] block">
          Description
        </label>
        <textarea
          rows={2}
          value={newGoalDescription}
          onChange={(e) => onChangeNewGoalDescription(e.target.value)}
          placeholder="Key sub-topics or notes (optional)"
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F141E] border border-[#FFFFFF]/12 text-xs text-[#E2E8F0] placeholder-[#94A3B8]/60 focus:outline-none focus:border-[#7C9BFF] transition-colors resize-none"
        />
      </div>

      {/* Time & Duration */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label className="text-[10px] uppercase font-display font-semibold tracking-[0.16em] text-[#94A3B8] block">
            Start Time
          </label>
          <input
            type="time"
            value={newGoalTime}
            onChange={(e) => onChangeNewGoalTime(e.target.value)}
            className="w-full h-10 px-3 rounded-xl bg-[#0F141E] border border-[#FFFFFF]/12 text-xs text-[#E2E8F0] focus:outline-none focus:border-[#7C9BFF] transition-colors"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-[10px] uppercase font-display font-semibold tracking-[0.16em] text-[#94A3B8] block">
            Duration (min)
          </label>
          <input
            type="number"
            min={5}
            max={480}
            value={newGoalEstimated}
            onChange={(e) => onChangeNewGoalEstimated(Number(e.target.value))}
            className="w-full h-10 px-3 rounded-xl bg-[#0F141E] border border-[#FFFFFF]/12 text-xs text-[#E2E8F0] focus:outline-none focus:border-[#7C9BFF] transition-colors"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {DURATION_CHIPS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChangeNewGoalEstimated(m)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
              newGoalEstimated === m
                ? 'bg-[#7C9BFF]/18 border-[#7C9BFF]/40 text-[#7C9BFF]'
                : 'bg-[#0F141E]/70 border-[#FFFFFF]/10 text-[#94A3B8] hover:text-[#E2E8F0]'
            }`}
          >
            {m}m
          </button>
        ))}
      </div>

      {/* Animated Priority Selector */}
      <div className="space-y-1.5">
        <label className="text-[10px] uppercase font-display font-semibold tracking-[0.16em] text-[#94A3B8] block">
          Priority
        </label>
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0F141E] border border-[#FFFFFF]/10">
          {(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((lvl) => {
            const active = newGoalPriority === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onChangeNewGoalPriority(lvl)}
                className={`relative z-10 h-8 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  active ? 'text-[#0F141E]' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={inDrawer ? 'cal-prio-drawer' : 'cal-prio-desktop'}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className={`absolute inset-0 rounded-lg -z-10 ${PRIORITY_STYLES[lvl].bar}`}
                  />
                )}
                {lvl === 'URGENT' ? 'Urgent' : PRIORITY_STYLES[lvl].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Category */}
      <div className="space-y-1.5">
        <label className="text-[10px] uppercase font-display font-semibold tracking-[0.16em] text-[#94A3B8] block">
          Category
        </label>
        <input
          type="text"
          value={newGoalCategory}
          onChange={(e) => onChangeNewGoalCategory(e.target.value)}
          placeholder="Study, Work, Health"
          className="w-full h-9 px-3 rounded-xl bg-[#0F141E] border border-[#FFFFFF]/12 text-xs text-[#E2E8F0] placeholder-[#94A3B8]/60 focus:outline-none focus:border-[#7C9BFF] transition-colors"
        />
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {CATEGORY_CHIPS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => onChangeNewGoalCategory(cat)}
              className={`px-2 py-0.5 rounded-md text-[10px] border transition-colors cursor-pointer ${
                newGoalCategory === cat
                  ? 'border-[#93AEFF]/40 bg-[#93AEFF]/12 text-[#93AEFF]'
                  : 'border-[#FFFFFF]/10 text-[#94A3B8] hover:text-[#E2E8F0]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <motion.button
        type="submit"
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.985 }}
        disabled={isSavingGoal}
        className="w-full h-11 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold tracking-[0.12em] uppercase flex items-center justify-center gap-2 shadow-[0_8px_22px_rgba(124,155,255,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
      >
        {isSavingGoal ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Scheduling...
          </>
        ) : (
          <>
            <Plus className="w-4 h-4" />
            ADD TO MY DAY
          </>
        )}
      </motion.button>
    </form>
  );

  return (
    <motion.div
      key="calendar-serenity"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.28, ease: MA_EASE }}
      className="space-y-6"
    >
      {/* Clean Calendar Header (redundant top-level Quick Add removed; composer lives directly on page) */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#171E2E] via-[#131A27] to-[#0F141E] px-5 sm:px-7 py-5 shadow-[0_14px_34px_rgba(4,8,16,0.38)]">
        <div className="pointer-events-none select-none absolute -right-4 -bottom-6 opacity-[0.09] hidden sm:block">
          <MomentumLogo size="xl" showWordmark={false} />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-display font-semibold uppercase tracking-[0.18em] text-[#7C9BFF]">
              {isMounted
                ? parseKeyLocal(selectedDate).toLocaleDateString('en-US', {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : 'Planning Schedule'}
            </p>
            <h3 className="font-heading text-xl sm:text-2xl font-bold text-[#E2E8F0] tracking-tight">
              Your Time. Your Momentum.
            </h3>
            <p className="text-xs sm:text-sm text-[#94A3B8] max-w-xl">
              Plan your days, stay consistent, and turn your goals into progress.
            </p>
          </div>

          <button
            type="button"
            onClick={focusComposer}
            className="lg:hidden inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold transition-all active:scale-95 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            New Task
          </button>
        </div>
      </div>

      {/* Cohesive 7-Day Sliding Window Date Strip (MON–SUN + floating Today pill) */}
      <SlidingDateStrip
        dates={dateStrip}
        stripKey={stripKey}
        direction={stripDirection}
        selectedDate={selectedDate}
        todayKey={todayKey}
        onSelectDate={(dateStr) => {
          onSelectDate(dateStr);
          setMonthCursor(dateStr.slice(0, 7));
        }}
        onShiftStrip={onShiftStrip}
        onJumpToday={onJumpToday}
        headerLeft={
          <span className="text-xs font-display font-bold uppercase tracking-[0.14em] text-[#94A3B8]">
            Week Window
          </span>
        }
      />

      {/* Main 2-Column Layout: Timeline + Views (Left) & Composer (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Animated Segmented View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap gap-1 p-1 rounded-2xl bg-[#131A27] border border-[#FFFFFF]/10">
              {SCOPE_TABS.map((tab) => {
                const active = calendarScope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSetCalendarScope(tab.id)}
                    className={`relative z-10 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      active ? 'text-[#0F141E]' : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="serenity-cal-tab"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-xl bg-[#7C9BFF] -z-10"
                      />
                    )}
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {calendarScope === 'day' && dayGoals.length > 0 && (
              <span className="text-xs font-display font-medium text-[#6EE7B7] tabular-nums">
                {dayCompletedCount}/{dayGoals.length} done · {dayPct}%
              </span>
            )}
          </div>

          {/* Animated Content Panel */}
          <div className="rounded-3xl border border-[#FFFFFF]/10 bg-[#131A27] p-5 sm:p-6 min-h-[340px] shadow-[0_14px_34px_rgba(4,8,16,0.3)]">
            <AnimatePresence mode="wait">
              {/* SELECTED DAY */}
              {calendarScope === 'day' && (
                <motion.div
                  key={`day-${selectedDate}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-5"
                >
                  {isPastSelectedDate && (
                    <div className="p-4 rounded-2xl bg-[#0F141E]/70 border border-[#FFFFFF]/10 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-display uppercase tracking-[0.16em] text-[#F6C87E]">
                            Past Day · Read-Only
                          </span>
                          <p className="text-sm font-semibold text-[#E2E8F0] mt-0.5">
                            {dayCompletedCount} completed · {dayIncompleteCount} not completed
                          </p>
                        </div>
                        <span className="font-display text-2xl font-bold text-[#6EE7B7] tabular-nums">
                          {dayPct}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#171E2E] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#7C9BFF] to-[#6EE7B7] transition-all duration-500"
                          style={{ width: `${dayPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {dayGoals.length === 0 ? (
                    <div className="py-12 px-4 text-center flex flex-col items-center justify-center space-y-4">
                      {/* Calm Animated Minimal Calendar/Clock Illustration */}
                      <motion.div
                        animate={{ y: [0, -5, 0] }}
                        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
                        className="w-20 h-20 rounded-3xl bg-[#171E2E] border border-[#FFFFFF]/12 flex items-center justify-center shadow-[0_14px_30px_rgba(4,8,16,0.4)]"
                      >
                        <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
                          <rect x="6" y="10" width="30" height="26" rx="6" stroke="#7C9BFF" strokeWidth="1.8" />
                          <line x1="6" y1="17" x2="36" y2="17" stroke="#93AEFF" strokeOpacity="0.45" strokeWidth="1.5" />
                          <line x1="14" y1="6" x2="14" y2="13" stroke="#7C9BFF" strokeWidth="1.8" strokeLinecap="round" />
                          <line x1="28" y1="6" x2="28" y2="13" stroke="#7C9BFF" strokeWidth="1.8" strokeLinecap="round" />
                          <circle cx="21" cy="26.5" r="5" stroke="#6EE7B7" strokeWidth="1.6" />
                          <path d="M21 24V26.7L23 28" stroke="#E2E8F0" strokeWidth="1.4" strokeLinecap="round" />
                        </svg>
                      </motion.div>

                      <div className="space-y-1.5">
                        <h4 className="font-heading text-lg font-semibold text-[#E2E8F0]">
                          {isPastSelectedDate
                            ? 'No tasks logged on this past date.'
                            : 'Your day is yours to shape.'}
                        </h4>
                        <p className="text-xs text-[#94A3B8] max-w-xs mx-auto">
                          {isPastSelectedDate
                            ? 'Completed and missed plans stay archived permanently as read-only history.'
                            : 'Add a task and start building momentum.'}
                        </p>
                      </div>

                      {!isPastSelectedDate && (
                        <button
                          type="button"
                          onClick={focusComposer}
                          className="inline-flex items-center gap-1.5 px-5 h-10 rounded-xl bg-[#7C9BFF] hover:bg-[#93AEFF] text-[#0F141E] text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          Create your first task
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <AnimatePresence>
                        {dayGoals.map((g) => renderTaskCard(g, isPastSelectedDate))}
                      </AnimatePresence>
                    </div>
                  )}
                </motion.div>
              )}

              {/* WEEK VIEW */}
              {calendarScope === 'week' && (
                <motion.div
                  key={`week-${selectedDate}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-2.5">
                    {weekDays.map((day) => (
                      <div
                        key={day.key}
                        className={`rounded-2xl border p-3 flex flex-col gap-2 min-h-[120px] ${
                          day.key === selectedDate
                            ? 'bg-[#171E2E] border-[#7C9BFF]/45'
                            : 'bg-[#0F141E]/60 border-[#FFFFFF]/08'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectDate(day.key);
                            onSetCalendarScope('day');
                          }}
                          className="flex items-center justify-between text-left border-b border-[#FFFFFF]/08 pb-1.5 cursor-pointer"
                        >
                          <span className="text-[10px] font-display uppercase text-[#94A3B8]">
                            {day.weekday}
                          </span>
                          <span
                            className={`text-xs font-display font-bold tabular-nums ${
                              day.isToday ? 'text-[#7C9BFF]' : 'text-[#E2E8F0]'
                            }`}
                          >
                            {day.dayNum}
                          </span>
                        </button>

                        {day.tasks.length === 0 ? (
                          <span className="text-[10px] text-[#94A3B8]/55 py-2">Free</span>
                        ) : (
                          <div className="space-y-1.5">
                            {day.tasks.map((t) => {
                              const done = t.status === 'COMPLETED';
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => {
                                    onSelectDate(day.key);
                                    onSetCalendarScope('day');
                                  }}
                                  className={`w-full text-left p-2 rounded-lg border text-[11px] leading-snug cursor-pointer transition-colors ${
                                    done
                                      ? 'bg-[#6EE7B7]/12 border-[#6EE7B7]/25 text-[#6EE7B7] line-through'
                                      : 'bg-[#171E2E] border-[#FFFFFF]/10 text-[#E2E8F0] hover:border-[#7C9BFF]/40'
                                  }`}
                                >
                                  <span className="block truncate font-medium">{t.title}</span>
                                  <span className="block text-[9px] text-[#94A3B8] mt-0.5">
                                    {new Date(t.startAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* MONTH VIEW */}
              {calendarScope === 'month' && (
                <motion.div
                  key={`month-${monthCursor}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-heading text-base font-bold text-[#E2E8F0]">
                      {monthGrid.label}
                    </h4>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => shiftMonth(-1)}
                        className="p-2 rounded-xl bg-[#171E2E] border border-[#FFFFFF]/10 text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                        aria-label="Previous month"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => shiftMonth(1)}
                        className="p-2 rounded-xl bg-[#171E2E] border border-[#FFFFFF]/10 text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                        aria-label="Next month"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-display uppercase tracking-wider text-[#94A3B8]">
                    {WEEKDAYS.map((w) => (
                      <div key={w} className="py-1">
                        {w}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1.5">
                    {monthGrid.cells.map((cell, idx) => {
                      if (!cell.key) return <div key={`pad-${idx}`} className="h-14 sm:h-16" />;
                      const selected = cell.key === selectedDate;
                      return (
                        <button
                          key={cell.key}
                          type="button"
                          onClick={() => {
                            onSelectDate(cell.key!);
                            onSetCalendarScope('day');
                          }}
                          className={`h-14 sm:h-16 rounded-xl border p-1.5 sm:p-2 flex flex-col items-center justify-between transition-all cursor-pointer ${
                            selected
                              ? 'bg-[#7C9BFF] border-[#7C9BFF] text-[#0F141E]'
                              : cell.isToday
                              ? 'bg-[#171E2E] border-[#93AEFF]/55 text-[#E2E8F0]'
                              : cell.isPast
                              ? 'bg-[#0F141E]/55 border-[#FFFFFF]/06 text-[#94A3B8] hover:bg-[#171E2E]/70'
                              : 'bg-[#171E2E]/60 border-[#FFFFFF]/08 text-[#E2E8F0] hover:border-[#7C9BFF]/40'
                          }`}
                        >
                          <span className="font-display text-xs font-semibold tabular-nums">
                            {cell.dayNum}
                          </span>
                          {(cell.total ?? 0) > 0 && (
                            <span
                              className={`text-[9px] font-display font-bold px-1.5 rounded-full ${
                                selected
                                  ? 'bg-[#0F141E]/15 text-[#0F141E]'
                                  : cell.done === cell.total
                                  ? 'bg-[#6EE7B7]/18 text-[#6EE7B7]'
                                  : 'bg-[#93AEFF]/15 text-[#93AEFF]'
                              }`}
                            >
                              {cell.done}/{cell.total}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {/* PAST HISTORY */}
              {calendarScope === 'past' && (
                <motion.div
                  key="past"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-5"
                >
                  <div className="p-5 rounded-2xl bg-[#0F141E]/70 border border-[#FFFFFF]/10 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-display uppercase tracking-[0.18em] text-[#7C9BFF]">
                          Past Activity · Read-Only
                        </span>
                        <h4 className="font-heading text-base font-bold text-[#E2E8F0] mt-0.5">
                          {allPastGoals.length} Stored Planning Record{allPastGoals.length === 1 ? '' : 's'}
                        </h4>
                      </div>
                      <span className="font-display text-3xl font-bold text-[#6EE7B7] tabular-nums">
                        {pastPct}%
                      </span>
                    </div>

                    <div className="h-2 rounded-full bg-[#171E2E] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#7C9BFF] to-[#6EE7B7] transition-all duration-500"
                        style={{ width: `${pastPct}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                      <div className="p-2.5 rounded-xl bg-[#131A27] border border-[#FFFFFF]/08">
                        <p className="font-display text-lg font-bold text-[#E2E8F0] tabular-nums">
                          {allPastGoals.length}
                        </p>
                        <p className="text-[10px] text-[#94A3B8] uppercase">Planned</p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#6EE7B7]/10 border border-[#6EE7B7]/22">
                        <p className="font-display text-lg font-bold text-[#6EE7B7] tabular-nums">
                          {pastCompletedCount}
                        </p>
                        <p className="text-[10px] text-[#6EE7B7] uppercase">Done</p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[#F29B9B]/10 border border-[#F29B9B]/22">
                        <p className="font-display text-lg font-bold text-[#F29B9B] tabular-nums">
                          {pastIncompleteCount}
                        </p>
                        <p className="text-[10px] text-[#F29B9B] uppercase">Missed</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'all', label: `All (${allPastGoals.length})` },
                          { id: 'completed', label: `Completed (${pastCompletedCount})` },
                          { id: 'incomplete', label: `Incomplete (${pastIncompleteCount})` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onSetPastFilter(f.id)}
                          className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                            pastFilter === f.id
                              ? 'bg-[#7C9BFF] border-[#7C9BFF] text-[#0F141E]'
                              : 'bg-[#131A27] border-[#FFFFFF]/10 text-[#94A3B8] hover:text-[#E2E8F0]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredPastGroups.length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#94A3B8]">
                      No past plannings match this filter yet.
                    </p>
                  ) : (
                    <div className="space-y-6">
                      {filteredPastGroups.map(([dateKey, items]) => (
                        <div key={dateKey} className="space-y-2.5">
                          <div className="flex items-center justify-between text-xs border-b border-[#FFFFFF]/08 pb-1.5">
                            <span className="font-heading font-semibold text-[#E2E8F0]">
                              {parseKeyLocal(dateKey).toLocaleDateString('en-US', {
                                weekday: 'short',
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </span>
                            <span className="text-[11px] text-[#6EE7B7]">
                              {items.filter((x) => x.status === 'COMPLETED').length}/{items.length} done
                            </span>
                          </div>
                          <div className="space-y-2.5">
                            {items.map((g) => renderTaskCard(g, true, false))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {/* ARCHIVED */}
              {calendarScope === 'archived' && (
                <motion.div
                  key="archived"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-3"
                >
                  {archivedGoals.length === 0 ? (
                    <p className="py-12 text-center text-xs text-[#94A3B8]">
                      No archived tasks yet. Archived tasks stay safely stored in your database.
                    </p>
                  ) : (
                    archivedGoals.map((g) => renderTaskCard(g, false, true))
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Desktop Sticky Composer Panel */}
        <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24">
          <div className="rounded-3xl border border-[#FFFFFF]/10 bg-[#171E2E] p-5 shadow-[0_18px_40px_rgba(4,8,16,0.38)]">
            {renderComposerForm(false)}
          </div>
        </aside>
      </div>

      {/* Mobile Floating Slide-in Composer Sheet */}
      <AnimatePresence>
        {mobileComposerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex items-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/75"
              onClick={() => setMobileComposerOpen(false)}
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.26, ease: MA_EASE }}
              className="relative z-10 w-full max-h-[88vh] overflow-y-auto rounded-t-3xl border-t border-[#FFFFFF]/15 bg-[#171E2E] p-5 shadow-2xl"
            >
              {renderComposerForm(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
