export function initDialogs() {
  const dialogs = new Map(
    Array.from(document.querySelectorAll('dialog.demo')).map((dialog) => [dialog.id, dialog]),
  );
  if (!dialogs.size) return;

  const openers = new WeakMap();
  const root = document.documentElement;

  document.addEventListener('click', (event) => {
    const opener = event.target.closest('[data-dialog-open]');
    if (opener) {
      const dialog = dialogs.get(opener.dataset.dialogOpen);
      if (!dialog) return;
      openers.set(dialog, opener);
      opener.setAttribute('aria-expanded', 'true');
      root.classList.add('has-dialog');
      dialog.showModal();
      return;
    }

    const closer = event.target.closest('[data-dialog-close]');
    if (closer) {
      const dialog = closer.closest('dialog');
      if (dialog && dialog.open) dialog.close('dismiss');
    }
  });

  dialogs.forEach((dialog) => {
    // A dialog can contain a single control (the close button), in which case
    // the browser would let Tab escape to the chrome. Keep Tab inside the modal.
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab' || !dialog.open) return;

      const focusables = [...dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
        .filter((el) => !el.hidden && el.getClientRects().length > 0);
      if (!focusables.length) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables.at(-1);
      const active = document.activeElement;
      const inside = dialog.contains(active);

      if (event.shiftKey && (!inside || active === first || active === dialog)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    });

    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) {
        dialog.close('backdrop');
      }
    });

    dialog.addEventListener('close', () => {
      const opener = openers.get(dialog);
      if (opener) {
        opener.setAttribute('aria-expanded', 'false');
        opener.focus({ preventScroll: true });
      }

      if (!document.querySelector('dialog.demo[open]')) {
        root.classList.remove('has-dialog');
      }
    });
  });
}
