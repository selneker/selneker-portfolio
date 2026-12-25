import { initTheme } from './theme.js';
import { initNotch } from './notch.js';
import { initDock } from './dock.js';
import { initDialogs } from './dialog.js';
import { initCopyEmail } from './copy.js';
import { initContact } from './contact.js';
import { initGithub } from './github.js';

function boot() {
  initTheme();

  try {
    initNotch();
  } catch (error) {
    /* A decorative enhancement failing must not hide page content. */
  }

  try {
    initDock();
  } catch (error) {
    document.documentElement.classList.remove('dock-ready');
  }

  initDialogs();
  initCopyEmail();
  initContact();
  initGithub();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
