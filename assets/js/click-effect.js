const AUDIO_URL = new URL('../audio/click.wav', import.meta.url).href;
const DRAG_THRESHOLD = 10;
const LONG_PRESS_MS = 600;
const POINTER_CLICK_MS = 1000;
const MAX_PARTICLES = 160;
const BURST_COUNT = 18;
const MAX_DPR = 2;
const AUDIO_POOL_SIZE = 4;
const AUDIO_VOLUME = 0.55;

export function initClickEffect() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Audio is independent from the canvas so it still plays when motion is reduced.
  const sounds = [];
  let soundIndex = 0;

  function play(audio) {
    try {
      audio.currentTime = 0;
      const playing = audio.play();
      if (playing && typeof playing.catch === 'function') playing.catch(() => {});
    } catch (error) {
      /* Playback can be blocked by autoplay policy or missing audio; never block the click. */
    }
  }

  function playClickSound() {
    try {
      if (typeof Audio !== 'function') return;
      if (!sounds.length) {
        const fallback = new Audio(AUDIO_URL);
        fallback.preload = 'none';
        fallback.volume = AUDIO_VOLUME;
        play(fallback);
        return;
      }
      const audio = sounds[soundIndex];
      soundIndex = (soundIndex + 1) % sounds.length;
      play(audio);
    } catch (error) {
      /* Audio is optional and must never block the click effect. */
    }
  }

  fetch(AUDIO_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`Click sound request failed: ${response.status}`);
      return response.blob();
    })
    .then((blob) => {
      const src = URL.createObjectURL(blob);
      let revoked = false;
      const revoke = () => {
        if (revoked) return;
        revoked = true;
        URL.revokeObjectURL(src);
      };
      const pool = [];
      try {
        for (let i = 0; i < AUDIO_POOL_SIZE; i += 1) {
          const audio = new Audio(src);
          audio.preload = 'auto';
          audio.volume = AUDIO_VOLUME;
          pool.push(audio);
        }
      } catch (error) {
        revoke();
        return;
      }
      sounds.push(...pool);
      window.addEventListener('pagehide', (event) => {
        if (!event.persisted) revoke();
      });
    })
    .catch(() => {
      /* A missing or blocked sound is non-essential; clicks keep working silently. */
    });

  const canvas = document.createElement('canvas');
  canvas.className = 'click-fx';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d', { alpha: true });
  let width = 0;
  let height = 0;
  let frame = 0;
  let lastTime = 0;
  const particles = [];

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function clearParticles() {
    particles.length = 0;
    if (frame) {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }
    lastTime = 0;
    if (ctx) ctx.clearRect(0, 0, width, height);
  }

  function draw(now) {
    frame = 0;
    if (!ctx) return;

    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.032) : 1 / 60;
    lastTime = now;
    ctx.clearRect(0, 0, width, height);

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }

      const damping = Math.exp(-p.drag * dt);
      p.vx *= damping;
      p.vy = p.vy * damping + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;

      const progress = p.age / p.life;
      const fade = progress > 0.55 ? 1 - (progress - 0.55) / 0.45 : 1;
      const grow = progress < 0.16 ? 0.55 + (progress / 0.16) * 0.45 : 1;
      const shrink = progress > 0.5 ? 1 - ((progress - 0.5) / 0.5) * 0.85 : 1;
      const size = p.size * grow * shrink;

      ctx.globalAlpha = Math.max(0, fade);
      ctx.fillStyle = p.color;

      if (p.shape === 'dot') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      }
    }

    ctx.globalAlpha = 1;

    if (particles.length) {
      frame = window.requestAnimationFrame(draw);
    } else {
      lastTime = 0;
    }
  }

  function burst(x, y) {
    if (reducedMotion.matches || !ctx) return;

    const styles = getComputedStyle(document.documentElement);
    const blue = styles.getPropertyValue('--blue').trim() || '#0a84ff';
    const ink = styles.getPropertyValue('--ink').trim() || '#1d1d1f';
    const colors = [blue, blue, ink];

    for (let i = 0; i < BURST_COUNT; i += 1) {
      const angle = (Math.PI * 2 * i) / BURST_COUNT + (Math.random() - 0.5) * 0.7;
      const speed = 90 + Math.random() * 190;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: 0.32 + Math.random() * 0.34,
        size: 2 + Math.random() * 3.2,
        color: colors[Math.floor(Math.random() * colors.length)],
        shape: Math.random() < 0.78 ? 'dot' : 'square',
        angle: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 7,
        drag: 2.4 + Math.random() * 1.4,
        gravity: 90 + Math.random() * 90,
      });
    }

    if (particles.length > MAX_PARTICLES) {
      particles.splice(0, particles.length - MAX_PARTICLES);
    }

    if (!frame) {
      lastTime = 0;
      frame = window.requestAnimationFrame(draw);
    }
  }

  if (ctx) {
    resize();
    window.addEventListener('resize', resize, { passive: true });
  }

  reducedMotion.addEventListener?.('change', () => {
    if (reducedMotion.matches) clearParticles();
  });

  // Modal dialogs sit in the top layer, so the canvas has to live inside the open one.
  const dialogs = new MutationObserver(() => {
    const host = document.querySelector('dialog[open]') || document.body;
    if (canvas.parentNode !== host) host.appendChild(canvas);
  });
  document.querySelectorAll('dialog').forEach((dialog) => dialogs.observe(dialog, { attributeFilter: ['open'] }));

  function emit(x, y) {
    burst(x, y);
    playClickSound();
  }

  const listen = { capture: true, passive: true };
  let press = null;
  let pointerClicks = [];
  let forwarded = null;
  let pending = null;

  function selectionIn(target) {
    if (target instanceof HTMLTextAreaElement) {
      return target.selectionStart === target.selectionEnd ? '' : `${target.selectionStart}:${target.selectionEnd}`;
    }
    return String(window.getSelection() || '');
  }

  function release(event, { suppressClick = true } = {}) {
    const start = press;
    press = null;
    if (!suppressClick || !start) return;
    const downTarget = start.target instanceof Node
      ? start.target
      : start.target?.parentElement ?? null;
    const upTarget = event.target instanceof Node ? event.target : downTarget;
    if (!downTarget || !upTarget) return;
    const now = event.timeStamp;
    pointerClicks = pointerClicks
      .filter((entry) => Math.abs(now - entry.time) < POINTER_CLICK_MS)
      .concat({
        time: now,
        pointerId: event.pointerId,
        downTarget,
        upTarget,
        startX: start.x,
        startY: start.y,
        endX: event.clientX,
        endY: event.clientY,
      })
      .slice(-8);
  }

  function track(event) {
    if (!press || event.pointerId !== press.id) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_THRESHOLD) press.cancelled = true;
  }

  function themeToggleFor(target) {
    const element = target instanceof Element
      ? target
      : target?.parentElement instanceof Element
        ? target.parentElement
        : null;
    return element?.closest('[data-theme-toggle]') ?? null;
  }

  function pointerTargetMatches(entry, target) {
    if (!(target instanceof Node)) return false;
    if (target === entry.downTarget || target === entry.upTarget) return true;
    return typeof target.contains === 'function'
      && target.contains(entry.downTarget)
      && target.contains(entry.upTarget);
  }

  function consumePointerClick(event) {
    // Keyboard and assistive activations report detail 0; never suppress them.
    if (event.detail === 0) return false;

    const target = event.target;
    if (!(target instanceof Node)) return false;

    const now = event.timeStamp;
    pointerClicks = pointerClicks.filter(
      (entry) => Math.abs(now - entry.time) < POINTER_CLICK_MS,
    );

    const clickPointerId = typeof event.pointerId === 'number' ? event.pointerId : null;
    const candidates = pointerClicks
      .map((entry, index) => ({
        entry,
        index,
        pointerMatch: clickPointerId !== null && clickPointerId === entry.pointerId,
        strictTarget: target === entry.downTarget || target === entry.upTarget,
        distance: Math.min(
          Math.hypot(event.clientX - entry.startX, event.clientY - entry.startY),
          Math.hypot(event.clientX - entry.endX, event.clientY - entry.endY),
        ),
      }))
      .filter(({ entry, distance }) =>
        pointerTargetMatches(entry, target) && distance <= DRAG_THRESHOLD,
      )
      .sort((a, b) =>
        Number(b.pointerMatch) - Number(a.pointerMatch)
        || Number(b.strictTarget) - Number(a.strictTarget)
        || a.distance - b.distance
        || a.entry.time - b.entry.time,
      );

    if (!candidates.length) return false;
    pointerClicks.splice(candidates[0].index, 1);
    return true;
  }

  // Pointer events decide physical interactions, so taps work even where no click follows.
  window.addEventListener('pointerdown', (event) => {
    if (!event.isTrusted) return;
    forwarded = null;
    if (!event.isPrimary) {
      if (press) press.cancelled = true;
      return;
    }
    press = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      target: event.target,
      selection: selectionIn(event.target),
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      cancelled: event.button !== 0,
    };
  }, listen);

  window.addEventListener('pointermove', track, listen);

  window.addEventListener('pointerup', (event) => {
    if (!event.isTrusted || !press || event.pointerId !== press.id) return;
    track(event);
    const selection = selectionIn(press.target);
    const scrolled = Math.hypot(window.scrollX - press.scrollX, window.scrollY - press.scrollY) > DRAG_THRESHOLD;
    const held = event.pointerType === 'touch' && event.timeStamp - press.time > LONG_PRESS_MS;
    const accepted = !press.cancelled && event.button === 0 && !scrolled && !held
      && !(selection && selection !== press.selection);
    const deferToClick = accepted && Boolean(themeToggleFor(press.target));
    release(event, { suppressClick: !deferToClick });
    if (accepted && !deferToClick) emit(event.clientX, event.clientY);
  }, listen);

  window.addEventListener('pointercancel', (event) => {
    // A cancelled gesture has no reliable paired click; drop it without arming suppression.
    if (event.isTrusted && press && event.pointerId === press.id) press = null;
  }, listen);

  for (const type of ['dragstart', 'contextmenu', 'scroll']) {
    window.addEventListener(type, (event) => {
      // Page scrolling is measured on release; this covers scrolling inside an element.
      if (press && event.target !== document) press.cancelled = true;
    }, listen);
  }

  window.addEventListener('keydown', () => {
    forwarded = null;
  }, listen);

  // Measure before page handlers can hide or move the activated control.
  window.addEventListener('click', (event) => {
    // Scripted clicks can nest inside a real one (the composer's mailto link), so leave state alone.
    if (!event.isTrusted) return;
    pending = null;
    if (!(event.target instanceof Element)) return;
    const { target } = event;

    const isForwarded = target === forwarded;
    forwarded = null;
    const label = target.closest('label');
    if (label && label.control && !label.control.contains(target)) {
      const control = label.control;
      forwarded = control;
      window.setTimeout(() => {
        if (forwarded === control) forwarded = null;
      }, 0);
    }
    if (isForwarded || event.button !== 0) return;
    if (consumePointerClick(event)) return;

    if (event.detail === 0 || (event.clientX === 0 && event.clientY === 0)) {
      const anchor = (target.matches('input[type="radio"]') && target.labels[0]) || target;
      const rect = anchor.getBoundingClientRect();
      pending = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    } else {
      pending = { x: event.clientX, y: event.clientY };
    }
  }, listen);

  document.addEventListener('click', (event) => {
    if (!event.isTrusted || !pending) return;
    const { x, y } = pending;
    pending = null;
    emit(x, y);
  }, { passive: true });
}
