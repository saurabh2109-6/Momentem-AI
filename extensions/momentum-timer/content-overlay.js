// Renders a compact, draggable Shadow-DOM floating study timer on non-Momentum websites
// ONLY when the user explicitly turns on "Show floating overlay" in the extension popup.
(() => {
  if (
    location.hostname === 'momentem-ai-frontend.vercel.app' ||
    (location.hostname === 'localhost' && location.port === '3000')
  ) {
    return;
  }

  let host = null;
  let root = null;
  let tickTimer = null;
  let currentState = null;

  const fmt = (sec) => {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0
      ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };

  const computeDisplaySec = (st) => {
    const delta =
      st.status === 'RUNNING' && st.lastResumedAt
        ? Math.max(0, Math.floor((Date.now() - st.lastResumedAt) / 1000))
        : 0;
    const elapsed = (st.baseSeconds || 0) + delta;
    if (st.mode === 'STOPWATCH') return elapsed;
    return Math.max(0, (st.targetSeconds || 1500) - elapsed);
  };

  const mountOverlay = () => {
    if (host) return;
    host = document.createElement('div');
    host.id = 'momentum-timer-overlay-host';
    host.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483646;';
    root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <style>
        .pill {
          display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:14px;
          background:linear-gradient(165deg,rgba(27,35,53,0.96),rgba(15,20,30,0.98));
          border:1px solid rgba(168,216,232,0.22);
          box-shadow:inset 0 1px 0 rgba(226,232,240,0.14),0 14px 28px rgba(2,6,14,0.65);
          color:#E2E8F0;font-family:Inter,system-ui,sans-serif;cursor:grab;user-select:none;
        }
        .dot { width:8px;height:8px;border-radius:999px;background:#6EE7B7;flex-shrink:0; }
        .dot.paused { background:#E6CFA8; }
        .dot.idle { background:#718096; }
        .meta { display:flex;flex-direction:column;line-height:1.15;min-width:68px; }
        .subj { font-size:10px;color:#94A3B8;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
        .time { font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;color:#E2E8F0; }
        button {
          border:1px solid rgba(255,255,255,0.12);background:#202A3D;color:#E2E8F0;
          border-radius:8px;padding:4px 8px;font-size:11px;font-weight:600;cursor:pointer;
        }
        button:hover { border-color:#7C9BFF;color:#7C9BFF; }
      </style>
      <div class="pill" id="pill">
        <span class="dot" id="dot"></span>
        <div class="meta">
          <span class="subj" id="subj">Study</span>
          <span class="time" id="time">25:00</span>
        </div>
        <button id="toggle">Pause</button>
        <button id="hide" title="Hide overlay">×</button>
      </div>
    `;
    document.documentElement.appendChild(host);

    const pill = root.getElementById('pill');
    let dragging = false;
    let ox = 0;
    let oy = 0;
    pill.addEventListener('pointerdown', (e) => {
      if (e.target.tagName === 'BUTTON') return;
      dragging = true;
      const rect = host.getBoundingClientRect();
      ox = e.clientX - rect.left;
      oy = e.clientY - rect.top;
      pill.style.cursor = 'grabbing';
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const x = Math.max(8, Math.min(window.innerWidth - 180, e.clientX - ox));
      const y = Math.max(8, Math.min(window.innerHeight - 56, e.clientY - oy));
      host.style.left = `${x}px`;
      host.style.top = `${y}px`;
      host.style.right = 'auto';
      host.style.bottom = 'auto';
    });
    window.addEventListener('pointerup', () => {
      dragging = false;
      if (pill) pill.style.cursor = 'grab';
    });

    root.getElementById('toggle').addEventListener('click', () => {
      if (!currentState) return;
      const action =
        currentState.status === 'RUNNING'
          ? 'pause'
          : currentState.status === 'PAUSED'
            ? 'resume'
            : 'start';
      chrome.runtime.sendMessage({ type: 'MOMENTUM_TIMER_ACTION', action }).catch(() => {});
    });
    root.getElementById('hide').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'MOMENTUM_TIMER_TOGGLE_OVERLAY', enabled: false }).catch(() => {});
    });
  };

  const unmountOverlay = () => {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (host) {
      host.remove();
      host = null;
      root = null;
    }
  };

  const render = (st) => {
    currentState = st;
    if (!st || !st.overlayEnabled) {
      unmountOverlay();
      return;
    }
    mountOverlay();
    const dot = root.getElementById('dot');
    const subj = root.getElementById('subj');
    const time = root.getElementById('time');
    const toggle = root.getElementById('toggle');
    dot.className = `dot ${st.status === 'RUNNING' ? '' : st.status === 'PAUSED' ? 'paused' : 'idle'}`;
    subj.textContent = st.subject || 'Study';
    time.textContent = fmt(computeDisplaySec(st));
    toggle.textContent =
      st.status === 'RUNNING' ? 'Pause' : st.status === 'PAUSED' ? 'Resume' : 'Start';

    if (!tickTimer) {
      tickTimer = setInterval(() => {
        if (currentState && root && currentState.status === 'RUNNING') {
          root.getElementById('time').textContent = fmt(computeDisplaySec(currentState));
        }
      }, 1000);
    }
  };

  chrome.storage.local.get(['momentumTimerState'], (res) => {
    if (res.momentumTimerState) render(res.momentumTimerState);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.momentumTimerState) {
      render(changes.momentumTimerState.newValue);
    }
  });
})();
