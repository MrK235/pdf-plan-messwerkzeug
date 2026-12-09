(() => {
  const root = document.documentElement;
  const button = document.querySelector('#theme-toggle');
  const label = document.querySelector('#theme-label');
  const themeColor = document.querySelector('#theme-color');
  const modes = ['auto', 'light', 'dark'];
  const labels = { auto: 'Auto', light: 'Hell', dark: 'Dunkel' };

  const apply = mode => {
    const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const theme = mode === 'auto' ? (systemDark ? 'dark' : 'light') : mode;
    root.dataset.themeMode = mode;
    root.dataset.theme = theme;
    if (label) label.textContent = labels[mode];
    if (button) {
      button.setAttribute('aria-label', `Darstellung: ${labels[mode]}`);
      button.title = `Darstellung: ${labels[mode]} (Auto → Hell → Dunkel)`;
    }
    if (themeColor) themeColor.content = theme === 'dark' ? '#0f141d' : '#273a69';
  };

  let mode = root.dataset.themeMode || 'auto';
  apply(mode);
  button?.addEventListener('click', () => {
    mode = modes[(modes.indexOf(mode) + 1) % modes.length];
    try { localStorage.setItem('melzer-suite-theme', mode); } catch {}
    apply(mode);
  });
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (mode === 'auto') apply(mode);
  });
})();
