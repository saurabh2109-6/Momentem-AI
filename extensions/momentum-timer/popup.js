const fmt = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

const compute = (st) => {
  const delta =
    st.status === 'RUNNING' && st.lastResumedAt
      ? Math.max(0, Math.floor((Date.now() - st.lastResumedAt) / 1000))
      : 0;
  const elapsed = (st.baseSeconds || 0) + delta;
  return st.mode === 'STOPWATCH' ? elapsed : Math.max(0, (st.targetSeconds || 1500) - elapsed);
};

let current = null;
const paint = (st) => {
  current = st;
  document.getElementById('subj').textContent = st.subject || 'General';
  document.getElementById('time').textContent = fmt(compute(st));
  document.getElementById('toggle').textContent =
    st.status === 'RUNNING' ? 'Pause' : st.status === 'PAUSED' ? 'Resume' : 'Start';
  document.getElementById('overlayToggle').checked = Boolean(st.overlayEnabled);
};

chrome.runtime.sendMessage({ type: 'MOMENTUM_TIMER_GET' }, (st) => {
  if (st) paint(st);
});

setInterval(() => {
  if (current && current.status === 'RUNNING') {
    document.getElementById('time').textContent = fmt(compute(current));
  }
}, 1000);

document.getElementById('toggle').addEventListener('click', () => {
  if (!current) return;
  const action =
    current.status === 'RUNNING' ? 'pause' : current.status === 'PAUSED' ? 'resume' : 'start';
  chrome.runtime.sendMessage({ type: 'MOMENTUM_TIMER_ACTION', action }, (res) => {
    if (res?.state) paint(res.state);
  });
});

document.getElementById('reset').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'MOMENTUM_TIMER_ACTION', action: 'reset' }, (res) => {
    if (res?.state) paint(res.state);
  });
});

document.getElementById('overlayToggle').addEventListener('change', (e) => {
  chrome.runtime.sendMessage(
    { type: 'MOMENTUM_TIMER_TOGGLE_OVERLAY', enabled: e.target.checked },
    (res) => {
      if (res?.state) paint(res.state);
    },
  );
});
