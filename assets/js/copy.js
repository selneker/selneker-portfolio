const EMAIL = 'selneker@fondeo.store';

async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      /* Fall through to the selection-based fallback below. */
    }
  }

  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.top = '0';
  field.style.left = '-9999px';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.focus({ preventScroll: true });
  field.select();

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch (error) {
    copied = false;
  }

  field.remove();
  return copied;
}

export function initCopyEmail() {
  const status = document.getElementById('copy-status');
  let resetTimer = 0;
  let announceTimer = 0;
  let activeButton = null;

  function restore(button) {
    button.classList.remove('is-copied');
    const text = button.querySelector('[data-copy-text]');
    if (text) text.textContent = button.dataset.copyLabel || 'Copy email';
    const base = button.dataset.baseAriaLabel;
    if (base) button.setAttribute('aria-label', base);
  }

  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-copy-email]');
    if (!button) return;

    const copied = await copyToClipboard(EMAIL);

    if (!copied) {
      if (status) status.textContent = `Could not copy automatically. The email address is ${EMAIL}.`;
      return;
    }

    if (!button.dataset.baseAriaLabel) {
      button.dataset.baseAriaLabel = button.getAttribute('aria-label') || '';
    }

    if (activeButton && activeButton !== button) restore(activeButton);

    window.clearTimeout(resetTimer);
    activeButton = button;

    button.classList.add('is-copied');
    const text = button.querySelector('[data-copy-text]');
    if (text) text.textContent = button.dataset.copyDone || 'Copied';
    if (button.dataset.baseAriaLabel) {
      button.setAttribute('aria-label', 'Email address copied');
    }

    if (status) {
      window.clearTimeout(announceTimer);
      status.textContent = '';
      announceTimer = window.setTimeout(() => {
        status.textContent = `Email address copied: ${EMAIL}`;
      }, 20);
    }

    resetTimer = window.setTimeout(() => {
      restore(button);
      if (activeButton === button) activeButton = null;
      if (status) status.textContent = '';
    }, 2200);
  });
}
