const DEFAULT_STATE = {
  overlayEnabled: false,
  status: 'IDLE', // 'IDLE' | 'RUNNING' | 'PAUSED'
  mode: 'POMODORO',
  subject: 'General',
  title: 'Study Session',
  baseSeconds: 0,
  targetSeconds: 1500,
  lastResumedAt: null,
  updatedAt: Date.now(),
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['momentumTimerState'], (res) => {
    if (!res.momentumTimerState) {
      chrome.storage.local.set({ momentumTimerState: DEFAULT_STATE });
    }
  });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'MOMENTUM_TIMER_GET') {
    chrome.storage.local.get(['momentumTimerState'], (res) => {
      sendResponse(res.momentumTimerState || DEFAULT_STATE);
    });
    return true;
  }

  if (msg.type === 'MOMENTUM_TIMER_SYNC' && msg.state) {
    chrome.storage.local.get(['momentumTimerState'], (res) => {
      const prev = res.momentumTimerState || DEFAULT_STATE;
      const next = {
        ...prev,
        ...msg.state,
        overlayEnabled:
          typeof msg.state.overlayEnabled === 'boolean'
            ? msg.state.overlayEnabled
            : prev.overlayEnabled,
        updatedAt: Date.now(),
      };
      chrome.storage.local.set({ momentumTimerState: next }, () => {
        sendResponse({ ok: true, state: next });
      });
    });
    return true;
  }

  if (msg.type === 'MOMENTUM_TIMER_TOGGLE_OVERLAY') {
    chrome.storage.local.get(['momentumTimerState'], (res) => {
      const prev = res.momentumTimerState || DEFAULT_STATE;
      const next = { ...prev, overlayEnabled: Boolean(msg.enabled), updatedAt: Date.now() };
      chrome.storage.local.set({ momentumTimerState: next }, () => {
        sendResponse({ ok: true, state: next });
      });
    });
    return true;
  }

  if (msg.type === 'MOMENTUM_TIMER_ACTION') {
    chrome.storage.local.get(['momentumTimerState'], (res) => {
      const prev = res.momentumTimerState || DEFAULT_STATE;
      const now = Date.now();
      let next = { ...prev };
      if (msg.action === 'pause' && prev.status === 'RUNNING') {
        const delta = prev.lastResumedAt ? Math.max(0, Math.floor((now - prev.lastResumedAt) / 1000)) : 0;
        next.baseSeconds = (prev.baseSeconds || 0) + delta;
        next.lastResumedAt = null;
        next.status = 'PAUSED';
      } else if (msg.action === 'resume' && prev.status === 'PAUSED') {
        next.lastResumedAt = now;
        next.status = 'RUNNING';
      } else if (msg.action === 'start' && prev.status === 'IDLE') {
        next.baseSeconds = 0;
        next.lastResumedAt = now;
        next.status = 'RUNNING';
      } else if (msg.action === 'reset') {
        next.baseSeconds = 0;
        next.lastResumedAt = null;
        next.status = 'IDLE';
      }
      next.updatedAt = now;
      chrome.storage.local.set({ momentumTimerState: next }, () => {
        // Relay action back to open Momentum tabs so DB stays synchronized
        chrome.tabs.query(
          { url: ['https://momentem-ai-frontend.vercel.app/*', 'http://localhost:3000/*'] },
          (tabs) => {
            tabs.forEach((t) => {
              if (t.id) {
                chrome.tabs.sendMessage(t.id, { type: 'MOMENTUM_TIMER_REMOTE_ACTION', action: msg.action }).catch(() => {});
              }
            });
          },
        );
        sendResponse({ ok: true, state: next });
      });
    });
    return true;
  }
});
