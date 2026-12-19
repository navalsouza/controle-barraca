(() => {
  'use strict';
  const install = document.getElementById('installBarraca');
  let request = null;
  const hide = () => { request = null; if (install) install.hidden = true; };
  window.addEventListener('beforeinstallprompt', event => {
    if (!install) return;
    event.preventDefault();
    request = event;
    install.hidden = false;
  });
  window.addEventListener('appinstalled', hide);
  install?.addEventListener('click', async () => {
    const consent = request;
    hide();
    if (!consent) return;
    try { await consent.prompt(); } catch { /* The browser menu remains available. */ }
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/pilot/sw.js', { scope: '/pilot/' }).catch(() => {
      // An unavailable offline screen must never block the live application.
    });
  }
})();
