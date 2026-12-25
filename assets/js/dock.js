const DESKTOP_MIN = 768;
const FLIGHT_END = 400;
const EXPAND_START = 100;
const EXPAND_END = 350;
const MOBILE_SHOW_AFTER = 300;
const TILE = 50;
const EXPANDED_WIDTH = 563;
const COLLAPSED_WIDTH = 250;
const PROJECT_GAP = 10;
const DIVIDER_GAP = 22;
const HOVER_RADIUS = 162;
const HOVER_GROWTH = 35;
const ARCH_HOVER = 1.07;
const STIFFNESS = 800;
const DAMPING = 56;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const clamp01 = (value) => clamp(value, 0, 1);
const smoothstep = (value) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const bell = (distance) => {
  if (distance >= HOVER_RADIUS) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * distance) / HOVER_RADIUS));
};

export function initDock() {
  const root = document.documentElement;
  const dock = document.querySelector('[data-dock]');
  const groups = Array.from(document.querySelectorAll('.dock-group'));
  const utils = Array.from(document.querySelectorAll('.dock-util'));
  const spots = Array.from(document.querySelectorAll('.arch-spot'));
  const mobileDock = document.querySelector('[data-mobile-dock]');
  const hero = document.querySelector('.hero');
  const arch = document.querySelector('.arch');

  if (!dock || !groups.length || !utils.length || !spots.length || !hero || !arch) return;

  const items = [
    ...groups.map((el, index) => ({
      kind: 'group',
      el,
      tile: el.querySelector('.dock-tile'),
      tip: el.querySelector('.dock-tip'),
      control: el.querySelector('a, button') || el,
      slot: index,
      factor: 1,
      factorVel: 0,
      dx: 0,
      dxVel: 0,
      targetFactor: 1,
      targetDx: 0,
      tipped: false,
      rect: { cx: 0, bottom: 0, size: TILE },
    })),
    ...utils.map((el, index) => ({
      kind: 'util',
      el,
      tile: el.querySelector('.tile'),
      tip: el.querySelector('.dock-tip'),
      control: el.querySelector('a, button') || el,
      slot: index,
      factor: 1,
      factorVel: 0,
      dx: 0,
      dxVel: 0,
      targetFactor: 1,
      targetDx: 0,
      tipped: false,
      rect: { cx: 0, bottom: 0, size: TILE },
    })),
  ];

  const groupItems = items.filter((item) => item.kind === 'group');
  const utilItems = items.filter((item) => item.kind === 'util');
  const utilCount = utilItems.length;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let sources = [];
  let frame = 0;
  let lastTime = 0;
  let pointer = null;
  let focusIndex = -1;

  function measureSources() {
    let ax = 0;
    let ay = 0;
    let el = arch;
    while (el) {
      ax += el.offsetLeft;
      ay += el.offsetTop;
      el = el.offsetParent;
    }

    // Layout offsets keep the source stable while the hero entrance animates.
    sources = spots.map((spot) => {
      const width = spot.offsetWidth;
      const height = spot.offsetHeight;
      return {
        cx: ax + spot.offsetLeft,
        bottomY: ay + spot.offsetTop + height * 1.5,
        width,
        scale: width / TILE,
      };
    });
  }
  function updateMobile() {
    if (!mobileDock) return;
    mobileDock.classList.toggle('is-visible', window.scrollY > MOBILE_SHOW_AFTER);
  }

  function expandedCenters(centerX) {
    const result = [];
    for (let i = 0; i < groupItems.length; i += 1) {
      result.push(centerX - EXPANDED_WIDTH / 2 + 10.5 + i * (TILE + PROJECT_GAP) + TILE / 2);
    }
    for (let i = 0; i < utilCount; i += 1) {
      result.push(centerX + 41 + TILE / 2 + i * (TILE + PROJECT_GAP));
    }
    return result;
  }

  function archUtilCenters(centerX) {
    const result = [];
    for (let i = 0; i < utilCount; i += 1) {
      result.push(centerX - 115 + TILE / 2 + i * (TILE + PROJECT_GAP));
    }
    return result;
  }

  function hoverWidths(pointerX, baseCenters, from, count) {
    const widths = new Array(count);
    for (let i = 0; i < count; i += 1) {
      const distance = Math.abs(pointerX - baseCenters[from + i]);
      widths[i] = TILE + HOVER_GROWTH * bell(distance);
    }
    return widths;
  }

  function anchoredCenters(anchorX, widths, baseCenters, from, count, gapAfter) {
    const first = baseCenters[from];
    const last = baseCenters[from + count - 1];
    const rowLeft = first - TILE / 2;
    const rowRight = last + TILE / 2;
    const x = clamp(anchorX, rowLeft, rowRight);
    const lefts = new Array(count).fill(0);

    let anchorItem = -1;
    let anchorGap = -1;
    for (let i = 0; i < count; i += 1) {
      const baseLeft = baseCenters[from + i] - TILE / 2;
      const baseRight = baseLeft + TILE;
      if (x >= baseLeft && x <= baseRight) {
        anchorItem = i;
        break;
      }
      if (i < count - 1) {
        const gap = gapAfter(i);
        if (x > baseRight && x < baseRight + gap) {
          anchorGap = i;
          break;
        }
      }
    }

    if (anchorItem >= 0) {
      const baseLeft = baseCenters[from + anchorItem] - TILE / 2;
      const frac = (x - baseLeft) / TILE;
      lefts[anchorItem] = x - frac * widths[anchorItem];
    } else if (anchorGap >= 0) {
      const gap = gapAfter(anchorGap);
      const baseGapLeft = baseCenters[from + anchorGap] + TILE / 2;
      const frac = (x - baseGapLeft) / gap;
      const gapLeft = x - frac * gap;
      lefts[anchorGap] = gapLeft - widths[anchorGap];
      lefts[anchorGap + 1] = gapLeft + gap;
    } else {
      lefts[0] = rowLeft;
    }

    if (anchorGap >= 0) {
      for (let i = anchorGap - 1; i >= 0; i -= 1) {
        lefts[i] = lefts[i + 1] - gapAfter(i) - widths[i];
      }
      for (let i = anchorGap + 2; i < count; i += 1) {
        lefts[i] = lefts[i - 1] + widths[i - 1] + gapAfter(i - 1);
      }
    } else {
      for (let i = anchorItem - 1; i >= 0; i -= 1) {
        lefts[i] = lefts[i + 1] - gapAfter(i) - widths[i];
      }
      for (let i = anchorItem + 1; i < count; i += 1) {
        lefts[i] = lefts[i - 1] + widths[i - 1] + gapAfter(i - 1);
      }
    }

    return lefts.map((left, i) => left + widths[i] / 2);
  }

  function springStep(current, velocity, target, dt) {
    const sub = Math.max(1, Math.ceil(dt * 240));
    const h = dt / sub;
    let value = current;
    let vel = velocity;
    for (let i = 0; i < sub; i += 1) {
      const accel = -STIFFNESS * (value - target) - DAMPING * vel;
      vel += accel * h;
      value += vel * h;
    }
    return [value, vel];
  }

  function render(dt = 0) {
    const scrollY = window.scrollY;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const isDesktop = width >= DESKTOP_MIN;
    const reduce = reducedMotion.matches;

    if (!isDesktop) {
      root.classList.remove('dock-ready');
      root.style.setProperty('--dock-p', '0');
      updateMobile();
      items.forEach((item) => {
        item.factor = 1;
        item.dx = 0;
        item.factorVel = 0;
        item.dxVel = 0;
        if (item.tipped) {
          item.tipped = false;
          item.el.classList.remove('is-tipped');
        }
      });
      return false;
    }

    if (!sources.length) measureSources();

    root.classList.add('dock-ready');
    updateMobile();

    const flight = smoothstep(scrollY / FLIGHT_END);
    const expand = smoothstep((scrollY - EXPAND_START) / (EXPAND_END - EXPAND_START));
    const centerX = width / 2;
    const targetBottomY = height - 19;
    const utilBottomY = height - 19;
    const arcStrength = reduce ? 0 : 0.22;
    const archMode = flight <= 0.0001;
    const dockMode = flight >= 0.999;

    root.style.setProperty('--dock-p', expand.toFixed(4));

    const barWidth = COLLAPSED_WIDTH + expand * (EXPANDED_WIDTH - COLLAPSED_WIDTH);
    const barLeft = centerX - barWidth / 2;
    const barRight = centerX + barWidth / 2;
    const barTop = height - 8 - 72;
    const barBottom = height - 8;
    const pointerInBar = Boolean(
      pointer
      && pointer.x >= barLeft
      && pointer.x <= barRight
      && pointer.y >= barTop
      && pointer.y <= barBottom + 2,
    );

    let keyboardItem = -1;
    if (focusIndex >= 0 && items[focusIndex] && items[focusIndex].control.matches(':focus-visible')) {
      keyboardItem = focusIndex;
    } else {
      focusIndex = -1;
    }

    const expCenters = expandedCenters(centerX);
    const archCenters = archUtilCenters(centerX);

    items.forEach((item) => {
      item.targetFactor = 1;
      item.targetDx = 0;
    });

    if (archMode) {
      groupItems.forEach((item, i) => {
        const source = sources[i];
        if (!source) return;
        const size = TILE * source.scale * item.factor;
        const hovered = Boolean(
          pointer
          && pointer.x >= source.cx - size / 2 - 0.5
          && pointer.x <= source.cx + size / 2 + 0.5
          && pointer.y >= source.bottomY - size - 0.5
          && pointer.y <= source.bottomY + 0.5,
        );
        const focused = keyboardItem === i;
        if (hovered || focused) item.targetFactor = ARCH_HOVER;
      });

      if (pointerInBar && pointer) {
        const widths = hoverWidths(pointer.x, archCenters, 0, utilCount);
        const layout = anchoredCenters(pointer.x, widths, archCenters, 0, utilCount, () => PROJECT_GAP);
        utilItems.forEach((item, i) => {
          item.targetFactor = widths[i] / TILE;
          item.targetDx = layout[i] - archCenters[i];
        });
      } else if (keyboardItem >= groupItems.length) {
        const localIndex = keyboardItem - groupItems.length;
        const anchor = archCenters[localIndex];
        const widths = hoverWidths(anchor, archCenters, 0, utilCount);
        const layout = anchoredCenters(anchor, widths, archCenters, 0, utilCount, () => PROJECT_GAP);
        utilItems.forEach((item, i) => {
          item.targetFactor = widths[i] / TILE;
          item.targetDx = layout[i] - archCenters[i];
        });
      }
    } else if (dockMode) {
      const rowLeft = expCenters[0] - TILE / 2;
      const rowRight = expCenters[items.length - 1] + TILE / 2;
      const applyHover = (anchorX, measureX) => {
        const widths = hoverWidths(measureX, expCenters, 0, items.length);
        const layout = anchoredCenters(
          anchorX,
          widths,
          expCenters,
          0,
          items.length,
          (i) => (i === groupItems.length - 1 ? DIVIDER_GAP : PROJECT_GAP),
        );
        items.forEach((item, i) => {
          item.targetFactor = widths[i] / TILE;
          item.targetDx = layout[i] - expCenters[i];
        });
      };

      if (pointerInBar && pointer) {
        applyHover(clamp(pointer.x, rowLeft, rowRight), pointer.x);
      } else if (keyboardItem >= 0) {
        const anchor = expCenters[keyboardItem];
        applyHover(anchor, anchor);
      }
    }

    let animating = false;
    items.forEach((item) => {
      if (reduce) {
        item.factor = item.targetFactor;
        item.factorVel = 0;
        item.dx = item.targetDx;
        item.dxVel = 0;
      } else if (dt > 0) {
        [item.factor, item.factorVel] = springStep(item.factor, item.factorVel, item.targetFactor, dt);
        [item.dx, item.dxVel] = springStep(item.dx, item.dxVel, item.targetDx, dt);
        if (
          Math.abs(item.factor - item.targetFactor) > 0.0002
          || Math.abs(item.factorVel) > 0.001
          || Math.abs(item.dx - item.targetDx) > 0.02
          || Math.abs(item.dxVel) > 0.02
        ) {
          animating = true;
        }
      }
    });

    items.forEach((item, i) => {
      if (item.kind === 'group') {
        const source = sources[i];
        if (!source) return;
        const direction = centerX - source.cx;
        const arc = Math.sin(Math.PI * flight) * direction * arcStrength;
        const baseCx = source.cx + (expCenters[i] - source.cx) * flight + arc;
        const baseBottom = source.bottomY + (targetBottomY - source.bottomY) * flight;
        const baseScale = source.scale + (1 - source.scale) * flight;
        const scale = baseScale * item.factor;
        const cx = baseCx + item.dx;
        item.el.style.transform = `translate3d(${cx.toFixed(2)}px, ${baseBottom.toFixed(2)}px, 0)`;
        item.tile.style.transform = `scale(${scale.toFixed(4)})`;
        if (item.tip) item.tip.style.bottom = `${(TILE * scale + 13).toFixed(2)}px`;
        item.rect = { cx, bottom: baseBottom, size: TILE * scale };
      } else {
        const baseCx = archMode ? archCenters[i - groupItems.length] : expCenters[i];
        const cx = baseCx + item.dx;
        const scale = item.factor;
        item.el.style.transform = `translate3d(${item.dx.toFixed(2)}px, 0, 0)`;
        item.tile.style.transform = `scale(${scale.toFixed(4)})`;
        if (item.tip) item.tip.style.bottom = `${(TILE * scale + 13).toFixed(2)}px`;
        item.rect = { cx, bottom: utilBottomY, size: TILE * scale };
      }
    });

    let tipIndex = -1;
    if (archMode || dockMode) {
      if (keyboardItem >= 0 && !pointerInBar) {
        tipIndex = keyboardItem;
      } else if (pointer) {
        const inDockZone = pointerInBar;
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          const rect = item.rect;
          const inTile = pointer.x >= rect.cx - rect.size / 2 - 1
            && pointer.x <= rect.cx + rect.size / 2 + 1
            && pointer.y >= rect.bottom - rect.size
            && pointer.y < rect.bottom;
          if (!inTile) continue;
          if (item.kind === 'util') {
            if (inDockZone) {
              tipIndex = i;
              break;
            }
          } else if (archMode) {
            tipIndex = i;
            break;
          } else if (inDockZone) {
            tipIndex = i;
            break;
          }
        }
      }
    }

    items.forEach((item, i) => {
      const tipped = i === tipIndex;
      if (tipped !== item.tipped) {
        item.tipped = tipped;
        item.el.classList.toggle('is-tipped', tipped);
      }
    });

    return animating;
  }

  function tick(now) {
    frame = 0;
    const dt = lastTime ? Math.min(0.05, Math.max(1 / 240, (now - lastTime) / 1000)) : 1 / 60;
    lastTime = now;
    const keepGoing = render(dt);
    if (keepGoing) {
      schedule();
    } else {
      lastTime = 0;
    }
  }

  function schedule() {
    if (frame) return;
    frame = window.requestAnimationFrame(tick);
  }

  function refreshSources() {
    measureSources();
    schedule();
  }

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    pointer = { x: event.clientX, y: event.clientY };
    schedule();
  }, { passive: true });

  document.documentElement.addEventListener('pointerleave', () => {
    pointer = null;
    schedule();
  });

  window.addEventListener('blur', () => {
    pointer = null;
    schedule();
  });

  dock.addEventListener('focusin', (event) => {
    const item = items.find((candidate) => candidate.control === event.target || candidate.el.contains(event.target));
    if (!item) return;
    window.requestAnimationFrame(() => {
      if (item.control.matches(':focus-visible')) {
        focusIndex = items.indexOf(item);
        schedule();
      }
    });
  });

  dock.addEventListener('focusout', (event) => {
    if (event.relatedTarget && dock.contains(event.relatedTarget)) return;
    focusIndex = -1;
    schedule();
  });

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', refreshSources);
  window.addEventListener('orientationchange', refreshSources);
  reducedMotion.addEventListener?.('change', schedule);

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(refreshSources).catch(() => {});
  }

  render(0);
  window.addEventListener('load', refreshSources, { once: true });
}
