const STORAGE_KEY = 'theme';
const root = document.documentElement;
const meta = document.getElementById('theme-color-meta');

function storedTheme() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch (error) {
    return null;
  }
}

function systemTheme() {
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme, persist = false) {
  const next = theme === 'dark' ? 'dark' : 'light';
  root.dataset.theme = next;

  if (meta) {
    meta.setAttribute('content', next === 'dark' ? '#1c1c1f' : '#f1f1f1');
  }

  document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
    const target = next === 'dark' ? 'light' : 'dark';
    button.setAttribute('aria-label', `Switch to ${target} theme`);
    button.setAttribute('aria-pressed', String(next === 'dark'));
  });

  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch (error) {
      /* Storage can be unavailable in private browsing; the theme still switches for this page. */
    }
  }
}

export function initTheme() {
  const initial = root.dataset.theme === 'light' || root.dataset.theme === 'dark'
    ? root.dataset.theme
    : storedTheme() || systemTheme();
  applyTheme(initial);

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-toggle]');
    if (!button) return;
    applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark', true);
  });

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && (event.newValue === 'light' || event.newValue === 'dark')) {
      applyTheme(event.newValue);
    }
  });
}
