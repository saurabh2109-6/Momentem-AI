'use client';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/** Unlocks Web Audio cleanly on first user gesture so ringtones/chimes play reliably. */
export function unlockAudio(): void {
  getAudioContext();
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  volume = 0.08,
  type: OscillatorType = 'sine',
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.03);
}

/**
 * Outgoing call ringback loop (440Hz + 480Hz gentle dual-tone ring).
 * Returns a stop() cleanup function.
 */
export function startOutgoingRingtone(): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const burst = () => {
    if (stopped) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    playTone(ctx, 440, 0, 1.35, 0.045, 'sine');
    playTone(ctx, 480, 0, 1.35, 0.04, 'sine');
  };

  burst();
  timer = setInterval(burst, 3400);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
  };
}

/**
 * Incoming call pleasant harmonic bell loop (double chime).
 * Returns a stop() cleanup function.
 */
export function startIncomingBell(): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const ring = () => {
    if (stopped) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    // Double bell shimmer
    playTone(ctx, 880, 0, 0.55, 0.09, 'sine');
    playTone(ctx, 1320, 0, 0.45, 0.05, 'triangle');
    playTone(ctx, 1760, 0, 0.32, 0.025, 'sine');

    playTone(ctx, 988, 0.32, 0.65, 0.085, 'sine');
    playTone(ctx, 1480, 0.32, 0.52, 0.045, 'triangle');
    playTone(ctx, 1976, 0.32, 0.35, 0.02, 'sine');
  };

  ring();
  timer = setInterval(ring, 2100);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
  };
}

/** Crisp subtle chime for incoming chat messages. */
export function playMessageChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, 660, 0, 0.14, 0.055, 'sine');
  playTone(ctx, 990, 0.08, 0.22, 0.045, 'sine');
}

/** Energetic brief chime for incoming quiz battle invitations. */
export function playChallengeChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  playTone(ctx, 523.25, 0, 0.14, 0.05, 'triangle');
  playTone(ctx, 659.25, 0.1, 0.16, 0.05, 'triangle');
  playTone(ctx, 783.99, 0.2, 0.26, 0.055, 'sine');
}

/** Requests browser notification permission gracefully once on user interaction. */
export function requestNotificationPermission(): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
}

/** Fires an OS/browser notification (or native Android heads-up notification inside the APK). */
export function showBrowserNotification(
  title: string,
  body: string,
  onClick?: () => void,
): void {
  if (typeof window === 'undefined') return;
  const nativeBridge = (window as unknown as {
    MomentumAndroid?: { showNotification?: (t: string, b: string) => void };
  }).MomentumAndroid;
  if (nativeBridge?.showNotification) {
    try {
      nativeBridge.showNotification(title, body);
      return;
    } catch {
      // fallback to web Notification
    }
  }
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, {
      body,
      tag: title,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      onClick?.();
      n.close();
    };
  } catch {
    // ignore environments blocking Notification constructor
  }
}
