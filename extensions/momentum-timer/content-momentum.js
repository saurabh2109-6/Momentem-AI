// Bridges Momentum web app <-> Momentum Timer MV3 extension safely via window.postMessage.
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== 'momentum-app') return;

  if (data.type === 'MOMENTUM_TIMER_SYNC') {
    chrome.runtime.sendMessage({ type: 'MOMENTUM_TIMER_SYNC', state: data.state }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'MOMENTUM_TIMER_REMOTE_ACTION') {
    window.postMessage(
      { source: 'momentum-extension', type: 'TIMER_ACTION', action: msg.action },
      window.location.origin,
    );
  }
});

// Announce extension availability so Momentum UI can show "Extension connected" badge
window.postMessage({ source: 'momentum-extension', type: 'EXTENSION_READY' }, window.location.origin);
