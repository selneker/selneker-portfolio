const PROJECT_ICON = {
  staoky: 'assets/img/icons/staoky.svg',
  fondeo: 'assets/img/icons/fondeo.svg',
  agents: 'assets/img/icons/orchestration.svg',
  automation: 'assets/img/icons/automation.svg',
  security: 'assets/img/icons/security.svg',
  github: 'assets/img/icons/github.svg',
  monogram: 'profile-photo.webp',
};

export function initNotch() {
  const nav = document.querySelector('[data-notch]');
  if (!nav) return;

  const toggle = nav.querySelector('[data-notch-toggle]');
  const menu = nav.querySelector('[data-notch-menu]');
  const defaultView = nav.querySelector('[data-notch-default]');
  const contextView = nav.querySelector('[data-notch-context]');
  const contextIcon = nav.querySelector('[data-notch-icon]');
  const contextLabel = nav.querySelector('[data-notch-label]');
  if (!toggle || !menu) return;

  const contexts = [
    { selector: '.project--flagship', label: 'Staoky · Flagship', icon: PROJECT_ICON.staoky },
    { selector: '#project-fondeo-title', label: 'Fondeo · B2B SaaS', icon: PROJECT_ICON.fondeo, closest: '.project' },
    { selector: '#card-agents', label: 'AI Agents', icon: PROJECT_ICON.agents },
    { selector: '#card-automation', label: 'Web Scraping', icon: PROJECT_ICON.automation },
    { selector: '#card-security', label: 'Security Review', icon: PROJECT_ICON.security },
    { selector: '.github-card', label: 'GitHub Activity', icon: PROJECT_ICON.github },
    { selector: '.hire', label: 'Open for work', icon: PROJECT_ICON.monogram },
    { selector: '.footer', label: 'Open for work', icon: PROJECT_ICON.monogram },
  ]
    .map((context) => {
      const found = document.querySelector(context.selector);
      const el = context.closest && found ? found.closest(context.closest) : found;
      return el ? { ...context, el } : null;
    })
    .filter(Boolean);

  let menuOpen = false;
  let currentContext = null;
  let frame = 0;

  function renderContext(context) {
    currentContext = context;

    if (menuOpen) return;

    if (!context) {
      nav.classList.remove('is-compact');
      if (defaultView) defaultView.hidden = false;
      if (contextView) contextView.hidden = true;
      toggle.setAttribute('aria-label', 'Open menu — Selneker Dino, open for work');
      return;
    }

    nav.classList.add('is-compact');
    if (defaultView) defaultView.hidden = true;
    if (contextView) contextView.hidden = false;
    if (contextIcon) contextIcon.setAttribute('src', context.icon);
    if (contextLabel) contextLabel.textContent = context.label;
    toggle.setAttribute('aria-label', `Open menu — ${context.label}`);
  }

  function updateContext() {
    frame = 0;
    const focusLine = window.innerHeight * 0.4;
    const spanning = contexts
      .map((context) => ({ context, rect: context.el.getBoundingClientRect() }))
      .filter(({ rect }) => rect.top <= focusLine && rect.bottom > focusLine);

    let active = null;
    if (spanning.length === 1) {
      active = spanning[0].context;
    } else if (spanning.length > 1) {
      // Cards that share a two-column row occupy the same vertical band. Split
      // that band in DOM order so every card gets its own context as the focus
      // line travels through the row.
      const top = Math.max(...spanning.map(({ rect }) => rect.top));
      const bottom = Math.min(...spanning.map(({ rect }) => rect.bottom));
      const progress = bottom > top
        ? Math.min(0.9999, Math.max(0, (focusLine - top) / (bottom - top)))
        : 0;
      active = spanning[Math.floor(progress * spanning.length)].context;
    }
    renderContext(active);
  }

  function onScroll() {
    if (frame) return;
    frame = window.requestAnimationFrame(updateContext);
  }

  function setMenu(open, returnFocus = true) {
    if (menuOpen === open) return;
    menuOpen = open;
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    menu.hidden = !open;
    toggle.tabIndex = open ? -1 : 0;

    if (open) {
      const first = menu.querySelector('a, button');
      if (first) first.focus({ preventScroll: true });
    } else {
      renderContext(currentContext);
      if (returnFocus) toggle.focus({ preventScroll: true });
    }
  }

  toggle.addEventListener('click', () => setMenu(!menuOpen));

  nav.addEventListener('focusout', (event) => {
    if (menuOpen && event.relatedTarget && !nav.contains(event.relatedTarget)) {
      setMenu(false, false);
    }
  });

  menu.addEventListener('click', (event) => {
    if (event.target.closest('[data-notch-close]')) {
      setMenu(false, false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menuOpen) {
      event.preventDefault();
      setMenu(false, true);
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (menuOpen && !nav.contains(event.target)) {
      setMenu(false, false);
    }
  });

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  updateContext();
}
