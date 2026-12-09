(() => {
  const root = document.documentElement;
  const select = document.querySelector('#theme-select');
  const themeColor = document.querySelector('#theme-color');
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  const modes = ['auto', 'light', 'dark'];

  const apply = mode => {
    const systemDark = media?.matches;
    const theme = mode === 'auto' ? (systemDark ? 'dark' : 'light') : mode;
    root.dataset.themeMode = mode;
    root.dataset.theme = theme;
    if (select) select.value = mode;
    if (themeColor) themeColor.content = theme === 'dark' ? '#0f141d' : '#273a69';
  };

  apply(modes.includes(root.dataset.themeMode) ? root.dataset.themeMode : 'auto');
  select?.addEventListener('change', () => {
    apply(select.value);
    try { localStorage.setItem('melzer-suite-theme', select.value); } catch {}
  });
  media?.addEventListener('change', () => {
    if (root.dataset.themeMode === 'auto') apply('auto');
  });
})();
