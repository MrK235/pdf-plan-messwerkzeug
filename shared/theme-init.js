(() => {
  let mode = 'auto';
  try {
    mode = localStorage.getItem('melzer-suite-theme') || 'auto';
  } catch {}
  if (!['auto', 'light', 'dark'].includes(mode)) mode = 'auto';
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.themeMode = mode;
  document.documentElement.dataset.theme = mode === 'auto' ? (systemDark ? 'dark' : 'light') : mode;
})();
