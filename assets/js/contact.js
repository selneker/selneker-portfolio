const EMAIL = 'selneker@fondeo.store';
const MAX_DESCRIPTION_LENGTH = 1200;
const MAX_MAILTO_LENGTH = 1900;
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

function toWellFormed(value) {
  if (typeof value.toWellFormed === 'function') return value.toWellFormed();
  let result = '';
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += value[index] + value[index + 1];
        index += 1;
      } else {
        result += '\ufffd';
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      result += '\ufffd';
    } else {
      result += value[index];
    }
  }
  return result;
}

function graphemes(value) {
  if (segmenter) return Array.from(segmenter.segment(value), ({ segment }) => segment);
  // Fallback keeps code points intact; modern browsers use Intl.Segmenter for full clusters.
  return [...value];
}

function buildBody(inquiry, topic, description) {
  const parts = [
    'Hello Selneker,',
    `I'm reaching out regarding: ${inquiry}.`,
    `Topic: ${topic}.`,
  ];

  if (description) parts.push(`Project description:\n${description}`);
  parts.push("I'd like to discuss this project with you.", 'Best regards.');

  return parts.join('\n\n');
}

function buildMailto(inquiry, topic, rawDescription) {
  const subject = `${inquiry} — ${topic}`;
  const prefix = `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=`;
  const wellFormed = toWellFormed(rawDescription);
  const malformed = wellFormed !== rawDescription;
  const allUnits = graphemes(wellFormed.replace(/\r\n?/g, '\n').trim());
  const clipped = allUnits.length > MAX_DESCRIPTION_LENGTH;
  const clean = allUnits.slice(0, MAX_DESCRIPTION_LENGTH).join('').trimEnd();
  const urlFor = (description) => `${prefix}${encodeURIComponent(buildBody(inquiry, topic, description))}`;

  const initial = urlFor(clean);
  if (!clipped && initial.length <= MAX_MAILTO_LENGTH) {
    return { url: initial, truncated: false, malformed };
  }

  const units = graphemes(clean);
  const urlForTruncated = (count) => urlFor(`${units.slice(0, count).join('').trimEnd()}…`);
  if (clipped) {
    const withEllipsis = urlForTruncated(units.length);
    if (withEllipsis.length <= MAX_MAILTO_LENGTH) {
      return { url: withEllipsis, truncated: true, malformed };
    }
  }
  let low = 0;
  let high = units.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = urlForTruncated(mid);
    if (candidate.length <= MAX_MAILTO_LENGTH) low = mid;
    else high = mid - 1;
  }

  return { url: urlForTruncated(low), truncated: true, malformed };
}

function openMailto(url) {
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function initContact() {
  const form = document.getElementById('compose-form');
  const cta = document.getElementById('compose-cta');
  const description = document.getElementById('compose-description');
  if (!form || !cta || !description) return;

  const status = form.querySelector('[data-compose-status]');
  const warning = document.getElementById('compose-warning');

  function showWarning(message) {
    if (!warning) return;
    warning.textContent = message;
    warning.hidden = !message;
  }

  function selected(name) {
    const input = form.querySelector(`input[name="${name}"]:checked`);
    return input ? input.value : '';
  }

  function sync(announce) {
    const inquiry = selected('inquiry') || 'Freelance work';
    const topic = selected('topic') || 'AI agents';

    if (announce && status) {
      status.textContent = `Email draft updated: ${inquiry} about ${topic}.`;
    }
  }

  cta.addEventListener('click', () => {
    const inquiry = selected('inquiry') || 'Freelance work';
    const topic = selected('topic') || 'AI agents';
    const { url, truncated, malformed } = buildMailto(inquiry, topic, description.value);
    cta.dataset.mailto = url;
    const messages = [];
    if (malformed) messages.push('Some invalid characters were replaced in the email draft.');
    if (truncated) messages.push('Project description shortened to fit the email link. Your full text is preserved above.');
    showWarning(messages.join(' '));
    openMailto(url);
  });

  description.addEventListener('input', () => showWarning(''));

  form.addEventListener('change', (event) => {
    if (event.target.matches('input[type="radio"]')) sync(true);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
  });

  sync(false);
}
