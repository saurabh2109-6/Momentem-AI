'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ExternalLink,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Timer,
  X,
} from 'lucide-react';
import { api } from '@/utils/api';

type TimerMode = 'POMODORO' | 'COUNTDOWN' | 'STOPWATCH';
type TimerStatus = 'IDLE' | 'RUNNING' | 'PAUSED';

interface ActiveSession {
  id: string;
  title: string;
  subject: string;
  sessionType: TimerMode;
  targetDurationSec: number;
  breakDurationSec: number;
  focusedDurationSec: number;
  liveFocusedSec: number;
  status: 'RUNNING' | 'PAUSED';
  startedAt: string;
  lastResumedAt: string | null;
}

const PUBLIC_PATHS = new Set(['/', '/auth', '/login', '/signup', '/forgot-password']);

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function FloatingStudyTimer() {
  const pathname = usePathname();
  const isPublic = PUBLIC_PATHS.has(pathname);

  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [mode, setMode] = useState<TimerMode>('POMODORO');
  const [title, setTitle] = useState('Focused Study');
  const [subject, setSubject] = useState('General');
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<TimerStatus>('IDLE');
  const [baseFocusedSec, setBaseFocusedSec] = useState(0);
  const [lastResumedMs, setLastResumedMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [extensionConnected, setExtensionConnected] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const dragRef = useRef<{ active: boolean; ox: number; oy: number }>({
    active: false,
    ox: 0,
    oy: 0,
  });
  const pipWinRef = useRef<Window | null>(null);

  const targetSec = mode === 'STOPWATCH' ? 0 : Math.max(60, focusMinutes * 60);
  const elapsedSec =
    baseFocusedSec +
    (status === 'RUNNING' && lastResumedMs
      ? Math.max(0, Math.floor((nowMs - lastResumedMs) / 1000))
      : 0);
  const displaySec = mode === 'STOPWATCH' ? elapsedSec : Math.max(0, targetSec - elapsedSec);

  // Sync timer state out to Momentum MV3 Chrome extension AND native Android overlay service if present
  const broadcastExtension = useCallback(
    (nextStatus: TimerStatus, nextBase: number, nextResumed: number | null) => {
      if (typeof window === 'undefined') return;
      const statePayload = {
        status: nextStatus,
        mode,
        subject,
        title,
        baseSeconds: nextBase,
        targetSeconds: targetSec,
        lastResumedAt: nextResumed,
      };
      window.postMessage(
        {
          source: 'momentum-app',
          type: 'MOMENTUM_TIMER_SYNC',
          state: statePayload,
        },
        window.location.origin,
      );
      const nativeBridge = (window as unknown as { MomentumAndroid?: { syncTimer?: (json: string) => void } }).MomentumAndroid;
      if (nativeBridge?.syncTimer) {
        try {
          nativeBridge.syncTimer(JSON.stringify(statePayload));
        } catch {
          // ignore
        }
      }
    },
    [mode, subject, targetSec, title],
  );

  // Hydrate persisted position & active DB study session across refreshes/devices
  useEffect(() => {
    if (isPublic) return;
    const token = localStorage.getItem('momentum_token');
    const refreshToken = localStorage.getItem('momentum_refresh_token');
    if (!token && !refreshToken) return;

    try {
      const savedPos = localStorage.getItem('momentum_timer_pos');
      if (savedPos) setPos(JSON.parse(savedPos));
    } catch {
      // ignore
    }

    api
      .get('/study-sessions/active')
      .then((res) => {
        const s = res.data as ActiveSession | null;
        if (!s?.id) return;
        setSessionId(s.id);
        setTitle(s.title || 'Focused Study');
        setSubject(s.subject || 'General');
        setMode(s.sessionType || 'POMODORO');
        setFocusMinutes(Math.max(1, Math.round((s.targetDurationSec || 1500) / 60)));
        setBreakMinutes(Math.max(0, Math.round((s.breakDurationSec || 300) / 60)));
        setBaseFocusedSec(s.focusedDurationSec || 0);
        setStatus(s.status);
        setLastResumedMs(s.status === 'RUNNING' && s.lastResumedAt ? new Date(s.lastResumedAt).getTime() : null);
        setMinimized(true);
      })
      .catch(() => {});
  }, [isPublic]);

  // 1s live tick ONLY while running
  useEffect(() => {
    if (status !== 'RUNNING') return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [status]);

  // Update Document PiP timer display if open
  useEffect(() => {
    const pip = pipWinRef.current;
    if (!pip || pip.closed) return;
    const timeEl = pip.document.getElementById('mm-pip-time');
    const subjEl = pip.document.getElementById('mm-pip-subj');
    if (timeEl) timeEl.textContent = fmtClock(displaySec);
    if (subjEl) subjEl.textContent = `${subject} · ${status}`;
  }, [displaySec, status, subject]);

  const handleStart = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setSavedNotice(null);
    try {
      const res = await api.post('/study-sessions/start', {
        title: title.trim() || 'Focused Study',
        subject: subject.trim() || 'General',
        sessionType: mode,
        targetDurationSec: mode === 'STOPWATCH' ? 3600 : focusMinutes * 60,
        breakDurationSec: breakMinutes * 60,
      });
      const now = Date.now();
      setSessionId(res.data?.id || null);
      setBaseFocusedSec(0);
      setLastResumedMs(now);
      setNowMs(now);
      setStatus('RUNNING');
      broadcastExtension('RUNNING', 0, now);
    } catch {
      const now = Date.now();
      setBaseFocusedSec(0);
      setLastResumedMs(now);
      setNowMs(now);
      setStatus('RUNNING');
      broadcastExtension('RUNNING', 0, now);
    } finally {
      setBusy(false);
    }
  }, [breakMinutes, broadcastExtension, busy, focusMinutes, mode, subject, title]);

  const handlePause = useCallback(async () => {
    if (busy || status !== 'RUNNING') return;
    const delta = lastResumedMs ? Math.max(0, Math.floor((Date.now() - lastResumedMs) / 1000)) : 0;
    const nextBase = baseFocusedSec + delta;
    setBaseFocusedSec(nextBase);
    setLastResumedMs(null);
    setStatus('PAUSED');
    broadcastExtension('PAUSED', nextBase, null);
    if (sessionId) {
      await api.post(`/study-sessions/${sessionId}/pause`).catch(() => {});
    }
  }, [baseFocusedSec, broadcastExtension, busy, lastResumedMs, sessionId, status]);

  const handleResume = useCallback(async () => {
    if (busy || status !== 'PAUSED') return;
    const now = Date.now();
    setLastResumedMs(now);
    setNowMs(now);
    setStatus('RUNNING');
    broadcastExtension('RUNNING', baseFocusedSec, now);
    if (sessionId) {
      await api.post(`/study-sessions/${sessionId}/resume`).catch(() => {});
    }
  }, [baseFocusedSec, broadcastExtension, busy, sessionId, status]);

  const handleComplete = useCallback(async () => {
    if (busy || !sessionId) {
      setStatus('IDLE');
      setBaseFocusedSec(0);
      setLastResumedMs(null);
      broadcastExtension('IDLE', 0, null);
      return;
    }
    setBusy(true);
    try {
      const res = await api.post(`/study-sessions/${sessionId}/complete`);
      const mins = Math.max(1, Math.round((res.data?.focusedDurationSec || elapsedSec) / 60));
      setSavedNotice(`Saved ${mins} min to your study log.`);
      setTimeout(() => setSavedNotice(null), 3500);
      window.dispatchEvent(new CustomEvent('momentum:study-session-updated'));
    } catch {
      // ignore
    } finally {
      setSessionId(null);
      setStatus('IDLE');
      setBaseFocusedSec(0);
      setLastResumedMs(null);
      broadcastExtension('IDLE', 0, null);
      setBusy(false);
    }
  }, [broadcastExtension, busy, elapsedSec, sessionId]);

  const handleReset = useCallback(async () => {
    if (sessionId) {
      await api.post(`/study-sessions/${sessionId}/cancel`).catch(() => {});
    }
    setSessionId(null);
    setStatus('IDLE');
    setBaseFocusedSec(0);
    setLastResumedMs(null);
    broadcastExtension('IDLE', 0, null);
  }, [broadcastExtension, sessionId]);

  // Listen to MV3 Chrome extension ready/action messages + open-timer event
  useEffect(() => {
    const onMsg = (event: MessageEvent) => {
      if (event.source !== window || event.data?.source !== 'momentum-extension') return;
      if (event.data.type === 'EXTENSION_READY') {
        setExtensionConnected(true);
        broadcastExtension(status, baseFocusedSec, lastResumedMs);
      } else if (event.data.type === 'TIMER_ACTION') {
        if (event.data.action === 'pause') void handlePause();
        else if (event.data.action === 'resume') void handleResume();
        else if (event.data.action === 'start') void handleStart();
        else if (event.data.action === 'reset') void handleReset();
      }
    };
    const onNativeTimerAction = (ev: Event) => {
      const action = (ev as CustomEvent<{ action?: string }>).detail?.action;
      if (action === 'pause') void handlePause();
      else if (action === 'resume') void handleResume();
    };
    const onOpenTimer = () => {
      setOpen(true);
      setMinimized(false);
    };
    window.addEventListener('message', onMsg);
    window.addEventListener('momentum:native-timer-action', onNativeTimerAction);
    window.addEventListener('momentum:open-timer', onOpenTimer);
    return () => {
      window.removeEventListener('message', onMsg);
      window.removeEventListener('momentum:native-timer-action', onNativeTimerAction);
      window.removeEventListener('momentum:open-timer', onOpenTimer);
    };
  }, [baseFocusedSec, broadcastExtension, handlePause, handleReset, handleResume, handleStart, lastResumedMs, status]);

  // Auto-save completed countdown / Pomodoro session cleanly
  useEffect(() => {
    if (status === 'RUNNING' && mode !== 'STOPWATCH' && targetSec > 0 && elapsedSec >= targetSec) {
      void handleComplete();
    }
  }, [elapsedSec, handleComplete, mode, status, targetSec]);

  // Chromium Document Picture-in-Picture OR native Android floating overlay over other apps
  const openDocumentPiP = async () => {
    const nativeBridge = (window as unknown as {
      MomentumAndroid?: {
        isNativeApp?: () => boolean;
        canDrawOverlays?: () => boolean;
        requestOverlayPermission?: () => void;
      };
    }).MomentumAndroid;
    if (nativeBridge?.isNativeApp?.()) {
      if (!nativeBridge.canDrawOverlays?.()) {
        nativeBridge.requestOverlayPermission?.();
        setSavedNotice('Enable "Display over other apps" for Momentum, then start the timer.');
      } else {
        broadcastExtension(status, baseFocusedSec, lastResumedMs);
        setSavedNotice('Floating timer overlay enabled across all Android apps.');
      }
      setTimeout(() => setSavedNotice(null), 4500);
      return;
    }

    const dpi = (window as unknown as { documentPictureInPicture?: { requestWindow: (opts: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture;
    if (!dpi) {
      setSavedNotice('Use Chrome/Edge 116+ for Picture-in-Picture or install the Momentum Timer extension.');
      setTimeout(() => setSavedNotice(null), 4500);
      return;
    }
    try {
      const pipWin = await dpi.requestWindow({ width: 260, height: 130 });
      pipWinRef.current = pipWin;
      pipWin.document.body.style.cssText =
        'margin:0;background:#0F141E;color:#E2E8F0;font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:6px;';
      pipWin.document.body.innerHTML = `
        <div id="mm-pip-subj" style="font-size:11px;color:#A8D8E8;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;">${subject} · ${status}</div>
        <div id="mm-pip-time" style="font-size:32px;font-weight:800;font-variant-numeric:tabular-nums;">${fmtClock(displaySec)}</div>
      `;
    } catch {
      // user cancelled or blocked
    }
  };

  // Dragging handlers for minimized floating timer pill
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current.active) return;
      const x = Math.max(8, Math.min(window.innerWidth - 210, e.clientX - dragRef.current.ox));
      const y = Math.max(8, Math.min(window.innerHeight - 64, e.clientY - dragRef.current.oy));
      setPos({ x, y });
    };
    const onUp = () => {
      if (dragRef.current.active) {
        dragRef.current.active = false;
        setPos((p) => {
          if (p) {
            try { localStorage.setItem('momentum_timer_pos', JSON.stringify(p)); } catch { /* ignore */ }
          }
          return p;
        });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  if (isPublic) return null;

  const isMinimizedVisible = minimized || (status !== 'IDLE' && !open);

  return (
    <>
      {/* Subtle bottom-left launcher pill when timer is idle & closed */}
      {!open && !isMinimizedVisible && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setMinimized(false);
          }}
          title="Open Study Timer"
          aria-label="Open Study Timer"
          className="fixed bottom-5 left-5 z-40 h-10 px-3.5 rounded-full surface-3d-elevated text-xs font-semibold text-[#E2E8F0] hover:border-[#7C9BFF]/45 inline-flex items-center gap-2 transition-transform hover:-translate-y-0.5 active:scale-95 cursor-pointer"
        >
          <Timer className="w-3.5 h-3.5 text-[#7C9BFF]" />
          <span className="hidden sm:inline">Study Timer</span>
        </button>
      )}

      {/* Draggable Minimized Floating Timer Pill */}
      <AnimatePresence>
        {isMinimizedVisible && (
          <motion.div
            key="timer-mini"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            style={
              pos
                ? { left: pos.x, top: pos.y }
                : { bottom: 20, left: 20 }
            }
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              const rect = e.currentTarget.getBoundingClientRect();
              dragRef.current = {
                active: true,
                ox: e.clientX - rect.left,
                oy: e.clientY - rect.top,
              };
            }}
            className="fixed z-50 surface-3d-elevated rounded-2xl px-3.5 py-2 flex items-center gap-3 cursor-grab active:cursor-grabbing select-none"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                status === 'RUNNING'
                  ? 'bg-[#6EE7B7]'
                  : status === 'PAUSED'
                    ? 'bg-[#E6CFA8]'
                    : 'bg-[#718096]'
              }`}
            />
            <button
              type="button"
              onClick={() => {
                setMinimized(false);
                setOpen(true);
              }}
              className="text-left cursor-pointer"
              title="Expand timer"
            >
              <p className="text-[10px] font-medium text-[#94A3B8] max-w-[100px] truncate leading-none">
                {subject || 'Study'}
              </p>
              <p className="font-display text-sm font-bold text-[#E2E8F0] tabular-nums leading-tight mt-0.5">
                {fmtClock(displaySec)}
              </p>
            </button>

            <div className="flex items-center gap-1">
              {status === 'RUNNING' ? (
                <button
                  type="button"
                  onClick={() => void handlePause()}
                  className="p-1.5 rounded-lg bg-[#202A3D] hover:border-[#7C9BFF]/40 text-[#E6CFA8] cursor-pointer"
                  aria-label="Pause timer"
                >
                  <Pause className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void (status === 'PAUSED' ? handleResume() : handleStart())}
                  className="p-1.5 rounded-lg bg-[#7C9BFF] text-[#0F141E] cursor-pointer"
                  aria-label="Resume timer"
                >
                  <Play className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMinimized(false);
                  setOpen(true);
                }}
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                aria-label="Expand timer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full Expanded Floating Timer Panel */}
      <AnimatePresence>
        {open && !minimized && (
          <motion.div
            key="timer-full"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            className="fixed bottom-5 left-5 z-50 w-[calc(100vw-2.5rem)] max-w-xs surface-3d-elevated rounded-2xl p-4 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg surface-3d-well flex items-center justify-center text-[#7C9BFF] shrink-0">
                  <Timer className="w-3.5 h-3.5" />
                </div>
                <span className="font-heading text-sm font-bold text-[#E2E8F0] truncate">
                  Study Timer
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void openDocumentPiP()}
                  title="Pop out always-on-top Picture-in-Picture window"
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#A8D8E8] cursor-pointer"
                  aria-label="Pop out timer window"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMinimized(true);
                    setOpen(false);
                  }}
                  title="Minimize to floating pill"
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                  aria-label="Minimize timer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (status !== 'IDLE') setMinimized(true);
                    setOpen(false);
                  }}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                  aria-label="Close timer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl surface-3d-well">
              {(['POMODORO', 'COUNTDOWN', 'STOPWATCH'] as TimerMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={status !== 'IDLE'}
                  onClick={() => setMode(m)}
                  className={`h-7 rounded-lg text-[10px] font-bold tracking-wide transition-colors cursor-pointer disabled:opacity-60 ${
                    mode === m
                      ? 'bg-[#7C9BFF] text-[#0F141E]'
                      : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                  }`}
                >
                  {m === 'POMODORO' ? 'Pomodoro' : m === 'COUNTDOWN' ? 'Timer' : 'Stopwatch'}
                </button>
              ))}
            </div>

            {/* Readout */}
            <div className="rounded-xl surface-3d-well py-4 text-center">
              <p className="font-display text-4xl font-extrabold text-[#E2E8F0] tabular-nums tracking-tight">
                {fmtClock(displaySec)}
              </p>
              <p className="text-[11px] text-[#94A3B8] mt-1">
                {status === 'RUNNING'
                  ? 'Tracking focused time'
                  : status === 'PAUSED'
                    ? 'Paused (not counted)'
                    : mode === 'STOPWATCH'
                      ? 'Count up from zero'
                      : `${focusMinutes}m focus${mode === 'POMODORO' ? ` · ${breakMinutes}m break` : ''}`}
              </p>
            </div>

            {status === 'IDLE' && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject (e.g. Polity, DSA)"
                  className="w-full h-8 px-3 rounded-lg glass-input text-xs text-[#E2E8F0]"
                />
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Session title"
                  className="w-full h-8 px-3 rounded-lg glass-input text-xs text-[#E2E8F0]"
                />
                {mode !== 'STOPWATCH' && (
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-[#94A3B8]">
                    <label className="flex flex-col gap-1">
                      Focus (min)
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={focusMinutes}
                        onChange={(e) => setFocusMinutes(Math.max(1, Number(e.target.value) || 25))}
                        className="h-8 px-2.5 rounded-lg glass-input text-xs text-[#E2E8F0]"
                      />
                    </label>
                    {mode === 'POMODORO' && (
                      <label className="flex flex-col gap-1">
                        Break (min)
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={breakMinutes}
                          onChange={(e) => setBreakMinutes(Math.max(0, Number(e.target.value) || 5))}
                          className="h-8 px-2.5 rounded-lg glass-input text-xs text-[#E2E8F0]"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            {savedNotice && (
              <p className="text-[11px] text-[#6EE7B7] bg-[#6EE7B7]/10 border border-[#6EE7B7]/25 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{savedNotice}</span>
              </p>
            )}

            {/* Controls */}
            <div className="flex items-center gap-2">
              {status === 'IDLE' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStart()}
                  className="btn-3d-primary flex-1 h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Start
                </button>
              ) : status === 'RUNNING' ? (
                <button
                  type="button"
                  onClick={() => void handlePause()}
                  className="btn-3d-secondary flex-1 h-9 rounded-xl text-xs font-bold text-[#E6CFA8] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" /> Pause
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleResume()}
                  className="btn-3d-primary flex-1 h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Resume
                </button>
              )}

              {status !== 'IDLE' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleComplete()}
                  title="Stop & save session"
                  className="btn-3d-secondary h-9 px-3 rounded-xl text-xs font-semibold text-[#6EE7B7] flex items-center gap-1 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" /> Save
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleReset()}
                title="Reset timer"
                className="btn-3d-secondary h-9 w-9 rounded-xl flex items-center justify-center text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                aria-label="Reset timer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="text-[10px] text-[#718096] leading-snug">
              {extensionConnected
                ? 'Chrome extension synced — enable overlay in popup to float over other websites.'
                : 'Tip: Use Pop-out (↗) in Chrome/Edge, or load the Momentum Timer extension from extensions/momentum-timer for cross-tab overlays.'}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
