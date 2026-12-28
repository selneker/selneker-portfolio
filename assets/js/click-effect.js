const AUDIO_URL = new URL('../audio/click.wav', import.meta.url).href;
const TARGETS = 'a[href], button:not([disabled]), label, summary, [role="button"]:not([aria-disabled="true"])';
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
      for (let i = 0; i < AUDIO_POOL_SIZE; i += 1) {
        const audio = new Audio(src);
        audio.preload = 'auto';
        audio.volume = AUDIO_VOLUME;
        sounds.push(audio);
      }
      window.addEventListener('pagehide', (event) => {
        if (!event.persisted) URL.revokeObjectURL(src);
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

  document.addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    const target = event.target instanceof Element ? event.target.closest(TARGETS) : null;
    if (!target) return;

    const keyboard = event.detail === 0 || (event.clientX === 0 && event.clientY === 0);
    let x = event.clientX;
    let y = event.clientY;
    if (keyboard) {
      const rect = target.getBoundingClientRect();
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }

    burst(x, y);
    playClickSound();
  }, { passive: true });
}
