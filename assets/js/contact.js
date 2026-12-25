const EMAIL = 'selneker@fondeo.store';

export function initContact() {
  const form = document.getElementById('compose-form');
  const cta = document.getElementById('compose-cta');
  if (!form || !cta) return;

  const label = cta.querySelector('[data-compose-label]');
  const status = form.querySelector('[data-compose-status]');

  function selected(name) {
    const input = form.querySelector(`input[name="${name}"]:checked`);
    return input ? input.value : '';
  }

  function sync(announce) {
    const inquiry = selected('inquiry') || 'Freelance work';
    const topic = selected('topic') || 'AI agents';
    const subject = `${inquiry} — ${topic}`;

    cta.setAttribute('href', `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}`);
    cta.setAttribute('aria-label', `Email Selneker about ${topic} (${inquiry})`);
    if (label) label.textContent = `Email about ${topic}`;

    if (announce && status) {
      status.textContent = `Email draft updated: ${inquiry} about ${topic}.`;
    }
  }

  form.addEventListener('change', (event) => {
    if (event.target.matches('input[type="radio"]')) sync(true);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
  });

  sync(false);
}
