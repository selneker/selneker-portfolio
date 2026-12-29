#!/usr/bin/env node
/*
 * Browser verification for the portfolio.
 *
 * Usage:
 *   node tests/verify.mjs
 *   BASE_URL=http://127.0.0.1:4173/ node tests/verify.mjs
 *
 * Playwright is resolved from the local project first and then from the
 * globally installed CLI package. Set PLAYWRIGHT_PATH to override the path.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const require = createRequire(import.meta.url);
let chromium;
const playwrightCandidates = [
  'playwright',
  process.env.PLAYWRIGHT_PATH,
  '/home/selnker/.npm-global/lib/node_modules/@playwright/cli/node_modules/playwright',
].filter(Boolean);
let loaded = false;
let loadErrors = [];
for (const candidate of playwrightCandidates) {
  try {
    ({ chromium } = require(candidate));
    loaded = true;
    break;
  } catch (error) {
    loadErrors.push(`${candidate}: ${error.code || error.message}`);
  }
}
if (!loaded) {
  console.error(`Could not load Playwright:\n${loadErrors.join('\n')}`);
  process.exit(2);
}

const snapshot = JSON.parse(readFileSync(resolve(ROOT, 'assets/data/contributions.json'), 'utf8'));
const results = [];
let currentGroup = 'general';

function group(name) {
  currentGroup = name;
}

function check(name, condition, detail = '') {
  const ok = Boolean(condition);
  results.push({ group: currentGroup, name, ok, detail: ok ? '' : String(detail) });
  return ok;
}

function approx(actual, expected, tolerance = 1.5) {
  return Math.abs(actual - expected) <= tolerance;
}

const browser = await chromium.launch();

async function openPage(viewport, options = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, ...options });
  const page = await context.newPage();
  const logs = { consoleErrors: [], warnings: [], pageErrors: [], badResponses: [], failedRequests: [] };
  page.on('console', (message) => {
    if (message.type() === 'error') logs.consoleErrors.push(message.text());
    if (message.type() === 'warning') logs.warnings.push(message.text());
  });
  page.on('pageerror', (error) => logs.pageErrors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) logs.badResponses.push(`${response.status()} ${response.url()}`);
  });
  page.on('requestfailed', (request) => logs.failedRequests.push(`${request.url()} ${request.failure()?.errorText || ''}`));
  return { context, page, logs };
}

async function loadReady(page) {
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
}

async function scrollInstant(page, top) {
  await page.evaluate((value) => window.scrollTo({ top: value, behavior: 'instant' }), top);
  await page.waitForTimeout(140);
}

async function bringIntoFocusLine(page, selector, ratio = 0.5) {
  await page.evaluate(([sel, position]) => {
    const el = document.querySelector(sel);
    const rect = el.getBoundingClientRect();
    const target = window.scrollY + rect.top + rect.height * position - window.innerHeight * 0.4;
    window.scrollTo({ top: Math.max(0, target), behavior: 'instant' });
  }, [selector, ratio]);
  await page.waitForTimeout(160);
}

async function centerElement(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }, selector);
  await page.waitForTimeout(160);
}

async function rectOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      x: Math.round(rect.x * 100) / 100,
      y: Math.round(rect.y * 100) / 100,
      width: Math.round(rect.width * 100) / 100,
      height: Math.round(rect.height * 100) / 100,
      right: Math.round(rect.right * 100) / 100,
      bottom: Math.round(rect.bottom * 100) / 100,
    };
  }, selector);
}

function logsClean(logs) {
  return logs.consoleErrors.length === 0 && logs.pageErrors.length === 0 && logs.badResponses.length === 0 && logs.failedRequests.length === 0;
}

function describeLogs(logs) {
  return JSON.stringify(logs);
}

/* ================================================================== */
/* 1. Desktop content, layout and data rendering                       */
/* ================================================================== */
group('desktop content and layout');
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light' });
  await loadReady(page);

  const initial = await page.evaluate(() => {
    const text = (sel) => (document.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim();
    return {
      theme: document.documentElement.dataset.theme,
      title: document.title,
      h1: text('h1'),
      sub: text('.hero-sub'),
      heroLinks: [...document.querySelectorAll('.hero-links a')].map((a) => {
        const clone = a.cloneNode(true);
        clone.querySelectorAll('.sr-only').forEach((el) => el.remove());
        return clone.textContent.replace(/\s+/g, ' ').trim();
      }),
      badgeDisplay: getComputedStyle(document.querySelector('.hero-badge')).display,
      notchDisplay: getComputedStyle(document.querySelector('.notch')).display,
      mobileDockVisible: document.querySelector('[data-mobile-dock]').classList.contains('is-visible'),
      projectTitles: [...document.querySelectorAll('.project-title')].map((el) => el.textContent.trim()),
      projectOrder: [...document.querySelectorAll('.project')].map((el) => el.id || el.getAttribute('aria-labelledby')),
      externalHosts: [...new Set([...document.querySelectorAll('a[href^="http"]')].map((a) => new URL(a.href).host))],
      firstMainSection: document.querySelector('main')?.firstElementChild?.id,
      skillsTitle: text('#skills-title'),
      skillCategories: [...document.querySelectorAll('.skill-category')].map((el) => el.textContent.trim()),
      skillColumns: getComputedStyle(document.querySelector('.skills-grid')).gridTemplateColumns.split(' ').length,
      skillItems: [...document.querySelectorAll('.skill-list li')].map((el) => el.textContent.trim()),
      agentsCard: {
        name: text('#card-agents .project-name'),
        title: text('#project-agents-title'),
        chip: text('#card-agents .chip'),
        desc: text('#card-agents .project-desc'),
        icon: document.querySelector('#card-agents .project-icon')?.getAttribute('src'),
        media: document.querySelector('#card-agents .project-media img')?.getAttribute('src'),
        mediaAlt: document.querySelector('#card-agents .project-media img')?.getAttribute('alt') || '',
        button: text('#card-agents .project-link'),
      },
      footerToolkit: document.querySelector('.footer-toolkit') !== null || document.querySelector('.footer')?.textContent.includes('Toolkit'),
    };
  });

  check('document title', initial.title === 'Selneker Dino — AI Agent Orchestration & AI-Assisted Development', initial.title);
  check('h1 text matches approved copy', initial.h1 === 'I’m Selneker. I build with AI agents.', initial.h1);
  check('hero subtitle matches approved copy', initial.sub === 'Web development, automation & technical research.', initial.sub);
  check('hero link row is GitHub, Staoky, Fondeo only', JSON.stringify(initial.heroLinks) === JSON.stringify(['GitHub', 'Staoky', 'Fondeo']), JSON.stringify(initial.heroLinks));
  check('desktop hides mobile badge', initial.badgeDisplay === 'none', initial.badgeDisplay);
  check('desktop shows notch', initial.notchDisplay !== 'none', initial.notchDisplay);
  check('mobile dock hidden on desktop load', initial.mobileDockVisible === false);
  check('five project cards in approved order', JSON.stringify(initial.projectTitles) === JSON.stringify([
    'Staoky',
    'Fondeo',
    'Multi-platform Microtask Automation',
    'Web Scraping & Automation',
    'AI-Assisted Security Review',
  ]), JSON.stringify(initial.projectTitles));
  check('external hosts are only verified sites', initial.externalHosts.every((host) => ['github.com', 'staoky.fondeo.store', 'fondeo.store'].includes(host)), JSON.stringify(initial.externalHosts));
  check('Engineering & Technical Skills is the first main section after the hero', initial.firstMainSection === 'skills' && initial.skillsTitle === 'Engineering & Technical Skills', JSON.stringify({ first: initial.firstMainSection, title: initial.skillsTitle }));
  check('six skill categories use a three-column desktop grid', JSON.stringify(initial.skillCategories) === JSON.stringify(['Frontend', 'Backend & APIs', 'Databases', 'AI & Orchestration', 'Automation', 'Infrastructure & DevOps']) && initial.skillColumns === 3, JSON.stringify({ categories: initial.skillCategories, columns: initial.skillColumns }));
  check('skill labels match verified technologies', JSON.stringify(initial.skillItems) === JSON.stringify(['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Rust', 'Python', 'Hono', 'REST APIs', 'PostgreSQL', 'Neon', 'SQL', 'AI Agents', 'LLM Integration', 'Context Engineering', 'Playwright', 'Firecrawl', 'Linux', 'Fedora', 'Git', 'GitHub', 'Cloudflare', 'Render']), JSON.stringify(initial.skillItems));
  check('old footer toolkit block is gone', initial.footerToolkit === false);
  check('Microtask Automation card presents omniFlow-cli truthfully', initial.agentsCard.title === 'Multi-platform Microtask Automation' && initial.agentsCard.name === 'omniFlow-cli' && initial.agentsCard.chip === 'Project' && initial.agentsCard.desc === 'Multi-platform microtask automation system in architecture and design development. Initial repository setup.' && initial.agentsCard.icon === 'assets/img/icons/orchestration.svg' && initial.agentsCard.media === 'assets/img/omniflow-architecture.svg' && initial.agentsCard.mediaAlt.includes('Phase 1 architecture design only') && initial.agentsCard.button === 'See the architecture', JSON.stringify(initial.agentsCard));

  const geometry = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const shell = document.querySelector('.hero');
    return {
      docWidth: document.documentElement.scrollWidth,
      innerWidth,
      hero: rect('.hero'),
      shellWidth: Math.round(shell.getBoundingClientRect().width),
      notch: rect('.notch'),
      dockBar: rect('.dock-bar'),
      dockUtils: rect('.dock-utils'),
      arch: rect('.arch'),
      archSpotRects: [...document.querySelectorAll('.arch-spot')].map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
      groupRects: [...document.querySelectorAll('.dock-group .dock-tile')].map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
      archSpotVisibility: getComputedStyle(document.querySelector('.arch-spot')).visibility,
      dockReady: document.documentElement.classList.contains('dock-ready'),
    };
  });

  check('no horizontal overflow at 1440', geometry.docWidth === geometry.innerWidth, `${geometry.docWidth} vs ${geometry.innerWidth}`);
  check('shell width is 1120px', geometry.shellWidth === 1120, geometry.shellWidth);
  check('hero height matches 836px reference rhythm', geometry.hero.h === 836, geometry.hero.h);
  check('notch centred and 285x40', geometry.notch.w === 285 && geometry.notch.h === 40 && approx(geometry.notch.x, 577.5), JSON.stringify(geometry.notch));
  check('collapsed dock bar is centred 250x72', geometry.dockBar.w === 250 && geometry.dockBar.h === 72 && geomClose(geometry.dockBar.x, 595), JSON.stringify(geometry.dockBar));
  check('collapsed dock utilities are 230px wide and centred', geometry.dockUtils.w === 230 && approx(geometry.dockUtils.x, 605), JSON.stringify(geometry.dockUtils));
  check('dock is in desktop-ready state', geometry.dockReady);
  check('arch spots are hidden once dock tiles take over', geometry.archSpotVisibility === 'hidden');
  check('dock tiles start exactly at the arch spots', geometry.groupRects.length === 5 && geometry.groupRects.every((groupRect, index) => {
    const spot = geometry.archSpotRects[index];
    return approx(groupRect.x, spot.x, 1.5) && approx(groupRect.y, spot.y, 1.5) && approx(groupRect.w, spot.w, 1.5);
  }), JSON.stringify({ groups: geometry.groupRects, spots: geometry.archSpotRects }));

  const github = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.gh-day')];
    const monthEls = [...document.querySelectorAll('.month')];
    return {
      cellCount: cells.length,
      weekCount: document.querySelectorAll('.week').length,
      levels: cells.map((cell) => Number(cell.dataset.level)),
      dates: cells.map((cell) => cell.dataset.date),
      titles: cells.map((cell) => cell.title),
      months: monthEls.map((el) => ({ text: el.textContent, x: el.getBoundingClientRect().x, right: el.getBoundingClientRect().right })),
      total: document.querySelector('[data-gh-total]').textContent.trim(),
      active: document.querySelector('[data-gh-active]').textContent.trim(),
      longest: document.querySelector('[data-gh-longest]').textContent.trim(),
      note: document.querySelector('[data-gh-note]').textContent.trim(),
      label: document.querySelector('[data-gh-weeks]').getAttribute('aria-label'),
      legendLevels: document.querySelectorAll('.github-legend i').length,
    };
  });
  check('370 heatmap cells across 53 weeks', github.cellCount === 370 && github.weekCount === 53, `${github.cellCount}/${github.weekCount}`);
  check('every cell date, level and title matches the committed snapshot', github.dates.join(',') === snapshot.days.map((day) => day.date).join(',') && github.levels.join(',') === snapshot.days.map((day) => day.level).join(',') && github.titles.every((title, index) => title.includes(String(snapshot.days[index].count))), 'cell data mismatch');
  check('13 month labels rendered', github.months.length === 13, github.months.length);
  const sortedMonths = [...github.months].sort((a, b) => a.x - b.x);
  check('month labels never overlap', sortedMonths.every((month, index) => index === 0 || month.x > sortedMonths[index - 1].right + 2), JSON.stringify(sortedMonths));
  check('GitHub totals match snapshot', github.total === '349 contributions in the last year' && github.active === '42' && github.longest === '7' && github.note === 'Data updated 25 Dec 2026', JSON.stringify(github));
  check('heatmap has a full text summary for assistive tech', github.label.includes('370') || (github.label.includes('21 Dec 2025') && github.label.includes('25 Dec 2026') && github.label.includes('349 contributions across 42 active days')), github.label);
  check('legend has five swatches', github.legendLevels === 5, github.legendLevels);

  const images = await page.evaluate(async () => {
    const imgs = [...document.images];
    return imgs.map((img) => ({ src: img.getAttribute('src'), width: img.getAttribute('width'), height: img.getAttribute('height'), alt: img.getAttribute('alt'), loading: img.getAttribute('loading'), complete: img.complete, natural: img.naturalWidth }));
  });
  check('hero images loaded with explicit dimensions', images.filter((img) => img.src.includes('profile-photo') || img.src.includes('icons/')).every((img) => img.complete && img.natural > 0 && img.width && img.height && img.alt !== null));
  check('below-fold images are lazy-loaded', images.filter((img) => /staoky-flagship|fondeo-card|capability-/.test(img.src)).every((img) => img.loading === 'lazy'), JSON.stringify(images.filter((img) => /staoky-flagship|fondeo-card|capability-/.test(img.src)).map((img) => [img.src, img.loading])));
  check('no console errors, page errors, failed requests or 4xx/5xx responses', logsClean(logs), describeLogs(logs));
  await context.close();
}

function geomClose(actual, expected, tolerance = 1.5) {
  return Math.abs(actual - expected) <= tolerance;
}

/* ================================================================== */
/* 2. Desktop interactions                                             */
/* ================================================================== */
group('desktop interactions');
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, {
    colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await loadReady(page);

  /* Copy buttons ---------------------------------------------------- */
  await page.locator('.hero-actions [data-copy-email]').click();
  await page.waitForTimeout(90);
  let copied = await page.evaluate(async () => ({
    label: document.querySelector('.hero-actions [data-copy-email] [data-copy-text]')?.textContent,
    copiedClass: document.querySelector('.hero-actions [data-copy-email]')?.classList.contains('is-copied'),
    clipboard: await navigator.clipboard.readText().catch((error) => `ERR:${error.message}`),
    status: document.getElementById('copy-status')?.textContent,
    iconCheck: getComputedStyle(document.querySelector('.hero-actions [data-copy-email] .icon-check')).display,
    iconCopy: getComputedStyle(document.querySelector('.hero-actions [data-copy-email] .icon-copy')).display,
  }));
  check('hero Copy email puts the address on the clipboard', copied.clipboard === 'selneker@fondeo.store', copied.clipboard);
  check('hero Copy email swaps label and icon', copied.label === 'Copied' && copied.copiedClass && copied.iconCheck !== 'none' && copied.iconCopy === 'none', JSON.stringify(copied));
  check('copy status is announced in the live region', copied.status === 'Email address copied: selneker@fondeo.store', copied.status);
  await page.waitForTimeout(2350);
  copied = await page.evaluate(() => ({
    label: document.querySelector('.hero-actions [data-copy-email] [data-copy-text]')?.textContent,
    copiedClass: document.querySelector('.hero-actions [data-copy-email]')?.classList.contains('is-copied'),
    status: document.getElementById('copy-status')?.textContent,
  }));
  check('copy feedback resets after 2.2s', copied.label === 'Copy email' && !copied.copiedClass && copied.status === '', JSON.stringify(copied));

  await page.locator('#contact [data-copy-email]').scrollIntoViewIfNeeded();
  await page.locator('#contact [data-copy-email]').click();
  await page.waitForTimeout(90);
  const contactCopy = await page.evaluate(async () => ({
    label: document.querySelector('#contact [data-copy-email] [data-copy-text]')?.textContent,
    clipboard: await navigator.clipboard.readText().catch((error) => `ERR:${error.message}`),
  }));
  check('contact Copy button copies and shows Copied', contactCopy.label === 'Copied' && contactCopy.clipboard === 'selneker@fondeo.store', JSON.stringify(contactCopy));

  await page.locator('.dock-utils [data-copy-email]').click();
  await page.waitForTimeout(90);
  const dockCopy = await page.evaluate(() => ({
    dockLabel: document.querySelector('.dock-utils [data-copy-email]')?.getAttribute('aria-label'),
    dockClass: document.querySelector('.dock-utils [data-copy-email]')?.classList.contains('is-copied'),
    contactLabel: document.querySelector('#contact [data-copy-email] [data-copy-text]')?.textContent,
    contactClass: document.querySelector('#contact [data-copy-email]')?.classList.contains('is-copied'),
    status: document.getElementById('copy-status')?.textContent,
  }));
  check('dock copy marks only one button copied and restores the previous one', dockCopy.dockLabel === 'Email address copied' && dockCopy.dockClass && dockCopy.contactLabel === 'Copy' && !dockCopy.contactClass, JSON.stringify(dockCopy));
  await page.waitForTimeout(2350);
  const dockRestored = await page.evaluate(() => ({
    dockLabel: document.querySelector('.dock-utils [data-copy-email]')?.getAttribute('aria-label'),
    dockClass: document.querySelector('.dock-utils [data-copy-email]')?.classList.contains('is-copied'),
  }));
  check('dock copy restores its aria-label', dockRestored.dockLabel === 'Copy email address' && !dockRestored.dockClass, JSON.stringify(dockRestored));

  /* Theme persistence ------------------------------------------------- */
  await scrollInstant(page, 0);
  const themeBefore = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('theme'),
    bg: getComputedStyle(document.body).backgroundColor,
    meta: document.getElementById('theme-color-meta').content,
  }));
  check('initial light theme is applied', themeBefore.theme === 'light' && themeBefore.bg === 'rgb(241, 241, 241)' && themeBefore.meta === '#f1f1f1', JSON.stringify(themeBefore));

  await page.locator('.dock-utils [data-theme-toggle]').click();
  await page.waitForTimeout(420);
  const darkState = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('theme'),
    bg: getComputedStyle(document.body).backgroundColor,
    meta: document.getElementById('theme-color-meta').content,
    aria: document.querySelector('.dock-utils [data-theme-toggle]').getAttribute('aria-label'),
    pressed: document.querySelector('.dock-utils [data-theme-toggle]').getAttribute('aria-pressed'),
    sunDisplay: getComputedStyle(document.querySelector('.dock-utils .icon-sun')).display,
    moonDisplay: getComputedStyle(document.querySelector('.dock-utils .icon-moon')).display,
  }));
  check('theme toggle switches to dark and persists', darkState.theme === 'dark' && darkState.stored === 'dark' && darkState.bg === 'rgb(28, 28, 31)' && darkState.meta === '#1c1c1f' && darkState.aria === 'Switch to light theme' && darkState.pressed === 'true', JSON.stringify(darkState));
  check('theme icon swaps sun for moon', darkState.sunDisplay === 'none' && darkState.moonDisplay !== 'none', JSON.stringify(darkState));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const darkReloaded = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('theme'),
    bg: getComputedStyle(document.body).backgroundColor,
    meta: document.getElementById('theme-color-meta').content,
  }));
  check('dark theme survives reload', darkReloaded.theme === 'dark' && darkReloaded.stored === 'dark' && darkReloaded.bg === 'rgb(28, 28, 31)' && darkReloaded.meta === '#1c1c1f', JSON.stringify(darkReloaded));
  await page.locator('.dock-utils [data-theme-toggle]').click();
  await page.waitForTimeout(420);
  const lightAgain = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('theme'),
    bg: getComputedStyle(document.body).backgroundColor,
  }));
  check('theme toggle returns to light and persists', lightAgain.theme === 'light' && lightAgain.stored === 'light' && lightAgain.bg === 'rgb(241, 241, 241)', JSON.stringify(lightAgain));

  /* Notch contexts ---------------------------------------------------- */
  await scrollInstant(page, 0);
  let notch = await page.evaluate(() => {
    const nav = document.querySelector('.notch');
    const toggle = nav.querySelector('[data-notch-toggle]');
    return {
      width: Math.round(nav.getBoundingClientRect().width),
      compact: nav.classList.contains('is-compact'),
      defaultHidden: nav.querySelector('[data-notch-default]').hidden,
      contextHidden: nav.querySelector('[data-notch-context]').hidden,
      defaultText: nav.querySelector('[data-notch-default]').innerText.replace(/\s+/g, ' ').trim(),
      ariaLabel: toggle.getAttribute('aria-label'),
      expanded: toggle.getAttribute('aria-expanded'),
    };
  });
  check('notch default state at top', notch.width === 285 && !notch.compact && !notch.defaultHidden && notch.contextHidden && notch.defaultText.includes('Selneker Dino') && notch.defaultText.includes('Open for work') && notch.expanded === 'false', JSON.stringify(notch));

  const contextChecks = [
    // Ratio positions the focus line inside the context band. Side-by-side
    // grid cards share a band and are split in DOM order (first card upper
    // half, second card lower half).
    ['.project--flagship', 0.5, 'Staoky · Flagship', 'staoky.svg'],
    ['.project:has(#project-fondeo-title)', 0.25, 'Fondeo · B2B SaaS', 'fondeo.svg'],
    ['#card-agents', 0.75, 'AI Agents', 'orchestration.svg'],
    ['#card-automation', 0.25, 'Web Scraping', 'automation.svg'],
    ['#card-security', 0.75, 'Security Review', 'security.svg'],
    ['.github-card', 0.5, 'GitHub Activity', 'github.svg'],
    ['#contact', 0.5, 'Open for work', 'profile-photo.webp'],
  ];
  for (const [selector, ratio, expectedLabel, expectedIcon] of contextChecks) {
    await bringIntoFocusLine(page, selector, ratio);
    await page.waitForTimeout(470);
    notch = await page.evaluate(() => {
      const nav = document.querySelector('.notch');
      const toggle = nav.querySelector('[data-notch-toggle]');
      return {
        width: Math.round(nav.getBoundingClientRect().width),
        compact: nav.classList.contains('is-compact'),
        defaultHidden: nav.querySelector('[data-notch-default]').hidden,
        contextHidden: nav.querySelector('[data-notch-context]').hidden,
        label: nav.querySelector('[data-notch-label]').textContent.trim(),
        icon: nav.querySelector('[data-notch-icon]').getAttribute('src'),
        ariaLabel: toggle.getAttribute('aria-label'),
      };
    });
    check(`notch context: ${expectedLabel}`, notch.width === 224 && notch.compact && notch.defaultHidden && !notch.contextHidden && notch.label === expectedLabel && (notch.icon === expectedIcon || notch.icon.endsWith(`/${expectedIcon}`)) && notch.ariaLabel === `Open menu — ${expectedLabel}`, JSON.stringify(notch));
  }
  await scrollInstant(page, 400);
  await page.waitForTimeout(520);
  notch = await page.evaluate(() => ({
    width: Math.round(document.querySelector('.notch').getBoundingClientRect().width),
    compact: document.querySelector('.notch').classList.contains('is-compact'),
    defaultHidden: document.querySelector('[data-notch-default]').hidden,
  }));
  check('notch returns to default between sections', notch.width === 285 && !notch.compact && !notch.defaultHidden, JSON.stringify(notch));

  /* Dock flight and expansion ---------------------------------------- */
  await scrollInstant(page, 0);
  const dockTop = await page.evaluate(() => {
    const bar = document.querySelector('.dock-bar').getBoundingClientRect();
    const utils = document.querySelector('.dock-utils').getBoundingClientRect();
    return { bar: [Math.round(bar.x), Math.round(bar.width)], utils: [Math.round(utils.x), Math.round(utils.width)], p: getComputedStyle(document.documentElement).getPropertyValue('--dock-p').trim() };
  });
  check('dock starts collapsed in the middle', dockTop.bar[1] === 250 && dockTop.utils[1] === 230 && Number(dockTop.p) === 0, JSON.stringify(dockTop));

  await scrollInstant(page, 200);
  const dockMid = await page.evaluate(() => {
    const bar = document.querySelector('.dock-bar').getBoundingClientRect();
    const groups = [...document.querySelectorAll('.dock-group .dock-tile')].map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; });
    return { barWidth: bar.width, barX: bar.x, p: Number(getComputedStyle(document.documentElement).getPropertyValue('--dock-p')), groups };
  });
  check('dock partially expands during scroll', dockMid.barWidth > 250 && dockMid.barWidth < 563 && dockMid.p > 0 && dockMid.p < 1, JSON.stringify(dockMid));
  check('dock tiles are mid-flight between arch and bar', dockMid.groups.every((tile) => tile.w > 50 && tile.w < 84), JSON.stringify(dockMid.groups));

  await page.mouse.move(20, 100);
  await scrollInstant(page, 450);
  await page.waitForTimeout(550);
  const dockExpanded = await page.evaluate(() => {
    const bar = document.querySelector('.dock-bar').getBoundingClientRect();
    const utils = document.querySelector('.dock-utils').getBoundingClientRect();
    const groups = [...document.querySelectorAll('.dock-group .dock-tile')].map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; });
    return {
      bar: [Math.round(bar.x), Math.round(bar.y), Math.round(bar.width), Math.round(bar.height)],
      utils: [Math.round(utils.x), Math.round(utils.y), Math.round(utils.width), Math.round(utils.height)],
      groups,
      p: Number(getComputedStyle(document.documentElement).getPropertyValue('--dock-p')),
    };
  });
  check('expanded dock bar is 563px wide and centred', dockExpanded.bar[2] === 563 && approx(dockExpanded.bar[0], 438.5) && dockExpanded.bar[1] === 820 && dockExpanded.p === 1, JSON.stringify(dockExpanded.bar));
  const expectedGroupX = [449, 509, 569, 629, 689];
  check('project tiles land in their expanded slots', dockExpanded.groups.every((tile, index) => tile[0] === expectedGroupX[index] && tile[1] === 831 && tile[2] === 50 && tile[3] === 50), JSON.stringify(dockExpanded.groups));
  check('utilities sit on the right side inside the expanded bar', dockExpanded.utils[0] === 761 && dockExpanded.utils[1] === 831 && dockExpanded.utils[2] === 230 && dockExpanded.groups.at(-1)[0] + 50 < dockExpanded.utils[0], JSON.stringify(dockExpanded.utils));

  await page.mouse.move(20, 100);
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(550);
  const bottomLayout = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
    const bar = document.querySelector('.dock-bar').getBoundingClientRect();
    return {
      footerRow: r('.footer-row'),
      dockBar: r('.dock-bar'),
      dockCenter: Math.round(bar.x + bar.width / 2),
      groups: [...document.querySelectorAll('.dock-group .dock-tile')].map((el) => { const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width)]; }),
      docWidth: document.documentElement.scrollWidth,
    };
  });
  check('footer clears the expanded dock at the bottom', bottomLayout.footerRow[1] + bottomLayout.footerRow[3] < bottomLayout.dockBar[1], JSON.stringify(bottomLayout));
  check('dock tiles stay aligned at the bottom of a long page', JSON.stringify(bottomLayout.groups.map((g) => g[0])) === JSON.stringify(expectedGroupX), JSON.stringify(bottomLayout.groups));
  check('dock remains centred at the bottom', bottomLayout.dockCenter === 720, bottomLayout.dockCenter);

  /* Notch menu -------------------------------------------------------- */
  await scrollInstant(page, 0);
  const toggle = page.locator('[data-notch-toggle]');
  await toggle.click();
  await page.waitForTimeout(150);
  let menu = await page.evaluate(() => {
    const nav = document.querySelector('.notch');
    const toggleEl = nav.querySelector('[data-notch-toggle]');
    const menuEl = nav.querySelector('[data-notch-menu]');
    return {
      expanded: toggleEl.getAttribute('aria-expanded'),
      menuHidden: menuEl.hidden,
      openClass: nav.classList.contains('is-open'),
      width: Math.round(nav.getBoundingClientRect().width),
      focused: document.activeElement?.textContent?.replace(/\s+/g, ' ').trim(),
      toggleTabIndex: toggleEl.tabIndex,
    };
  });
  check('notch menu opens with focus on Projects', menu.expanded === 'true' && menu.menuHidden === false && menu.openClass && menu.width === 285 && menu.focused === 'Projects' && menu.toggleTabIndex === -1, JSON.stringify(menu));

  await page.keyboard.press('Tab');
  let focusText = await page.evaluate(() => document.activeElement?.textContent?.replace(/\s+/g, ' ').trim());
  check('Tab moves through notch menu to Email me', focusText === 'Email me', focusText);
  await page.keyboard.press('Tab');
  focusText = await page.evaluate(() => document.activeElement?.dataset?.themeToggle !== undefined && document.activeElement.classList.contains('notch-theme'));
  check('second Tab reaches the menu theme button', focusText === true, String(focusText));
  await page.keyboard.press('Tab');
  await page.waitForTimeout(120);
  menu = await page.evaluate(() => ({
    expanded: document.querySelector('[data-notch-toggle]').getAttribute('aria-expanded'),
    menuHidden: document.querySelector('[data-notch-menu]').hidden,
    focusedOutside: !document.querySelector('.notch').contains(document.activeElement),
  }));
  check('tabbing out of the menu closes it', menu.expanded === 'false' && menu.menuHidden === true && menu.focusedOutside, JSON.stringify(menu));

  await toggle.click();
  await page.waitForTimeout(120);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  menu = await page.evaluate(() => ({
    expanded: document.querySelector('[data-notch-toggle]').getAttribute('aria-expanded'),
    menuHidden: document.querySelector('[data-notch-menu]').hidden,
    focusReturned: document.activeElement === document.querySelector('[data-notch-toggle]'),
    width: Math.round(document.querySelector('.notch').getBoundingClientRect().width),
  }));
  check('Escape closes the notch menu and returns focus', menu.expanded === 'false' && menu.menuHidden === true && menu.focusReturned && menu.width === 285, JSON.stringify(menu));

  await toggle.click();
  await page.waitForTimeout(120);
  await page.locator('.notch-theme').click();
  await page.waitForTimeout(150);
  menu = await page.evaluate(() => ({
    expanded: document.querySelector('[data-notch-toggle]').getAttribute('aria-expanded'),
    menuHidden: document.querySelector('[data-notch-menu]').hidden,
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('theme'),
    focusOnTheme: document.activeElement === document.querySelector('.notch-theme'),
    pressed: document.querySelector('.notch-theme').getAttribute('aria-pressed'),
    label: document.querySelector('.notch-theme').getAttribute('aria-label'),
  }));
  check('menu theme button switches and persists the theme without dropping focus', menu.expanded === 'true' && menu.menuHidden === false && menu.theme === 'dark' && menu.stored === 'dark' && menu.focusOnTheme && menu.pressed === 'true' && menu.label === 'Switch to light theme', JSON.stringify(menu));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  menu = await page.evaluate(() => ({
    expanded: document.querySelector('[data-notch-toggle]').getAttribute('aria-expanded'),
    menuHidden: document.querySelector('[data-notch-menu]').hidden,
    focusReturned: document.activeElement === document.querySelector('[data-notch-toggle]'),
  }));
  check('Escape after theme toggle closes the menu and returns focus', menu.expanded === 'false' && menu.menuHidden === true && menu.focusReturned, JSON.stringify(menu));
  await page.locator('.dock-utils [data-theme-toggle]').click();
  await page.waitForTimeout(350);

  await toggle.click();
  await page.waitForTimeout(120);
  await page.mouse.click(60, 500);
  await page.waitForTimeout(150);
  menu = await page.evaluate(() => ({
    expanded: document.querySelector('[data-notch-toggle]').getAttribute('aria-expanded'),
    menuHidden: document.querySelector('[data-notch-menu]').hidden,
  }));
  check('clicking outside closes the notch menu', menu.expanded === 'false' && menu.menuHidden === true, JSON.stringify(menu));

  await toggle.click();
  await page.waitForTimeout(120);
  await page.locator('.notch-link').click();
  await page.waitForTimeout(600);
  menu = await page.evaluate(() => ({
    expanded: document.querySelector('[data-notch-toggle]').getAttribute('aria-expanded'),
    menuHidden: document.querySelector('[data-notch-menu]').hidden,
    hash: location.hash,
    scrollY: Math.round(scrollY),
  }));
  check('notch Projects link closes menu and navigates', menu.expanded === 'false' && menu.menuHidden === true && menu.hash === '#projects' && menu.scrollY > 300, JSON.stringify(menu));

  /* Contact composer -------------------------------------------------- */
  await centerElement(page, '#compose-form');
  const composeInitial = await page.evaluate(() => {
    const cta = document.getElementById('compose-cta');
    const textarea = document.getElementById('compose-description');
    return {
      tag: cta.tagName,
      type: cta.getAttribute('type'),
      href: cta.getAttribute('href'),
      label: cta.textContent.replace(/\s+/g, ' ').trim(),
      textareaLabel: document.querySelector('label[for="compose-description"]')?.textContent.trim(),
      placeholder: textarea?.getAttribute('placeholder'),
      value: textarea?.value,
      checkedInquiry: document.querySelector('input[name="inquiry"]:checked')?.value,
      checkedTopic: document.querySelector('input[name="topic"]:checked')?.value,
    };
  });
  check('composer starts with Freelance work + AI agents and a non-submitting compose button', composeInitial.tag === 'BUTTON' && composeInitial.type === 'button' && composeInitial.href === null && composeInitial.label === 'Compose your email' && composeInitial.checkedInquiry === 'Freelance work' && composeInitial.checkedTopic === 'AI agents', JSON.stringify(composeInitial));
  check('project description field starts empty with accessible label and placeholder', composeInitial.textareaLabel === 'Tell me about your project' && composeInitial.placeholder === 'Briefly describe what you have in mind...' && composeInitial.value === '', JSON.stringify(composeInitial));

  await page.evaluate(() => {
    window.__mailtos = [];
    window.__originalAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function captureMailto() {
      window.__mailtos.push(this.getAttribute('href'));
    };
  });

  await page.locator('label[for="inquiry-collaboration"]').click();
  await page.locator('label[for="topic-web"]').click();
  const composeUpdated = await page.evaluate(() => ({
    checkedInquiry: document.querySelector('input[name="inquiry"]:checked')?.value,
    checkedTopic: document.querySelector('input[name="topic"]:checked')?.value,
    label: document.getElementById('compose-cta').textContent.replace(/\s+/g, ' ').trim(),
    status: document.querySelector('[data-compose-status]').textContent,
  }));
  check('selecting inquiry and topic keeps the button label and announces draft updates', composeUpdated.checkedInquiry === 'Collaboration' && composeUpdated.checkedTopic === 'Web development' && composeUpdated.label === 'Compose your email' && composeUpdated.status === 'Email draft updated: Collaboration about Web development.', JSON.stringify(composeUpdated));

  await page.locator('#compose-description').fill('A small dashboard for project requests.');
  await page.locator('#compose-cta').click();
  const composed = await page.evaluate(() => {
    const url = window.__mailtos.at(-1) || '';
    const [head, query = ''] = url.split('?');
    const params = new URLSearchParams(query);
    return {
      url,
      head,
      subject: params.get('subject'),
      body: params.get('body'),
      dataMailto: document.getElementById('compose-cta').dataset.mailto,
      length: url.length,
    };
  });
  check('Compose your email generates an encoded mailto for the selected inquiry and topic', composed.head === 'mailto:selneker@fondeo.store' && composed.subject === 'Collaboration — Web development' && composed.url === composed.dataMailto && composed.length <= 1900, JSON.stringify({ head: composed.head, subject: composed.subject, length: composed.length }));
  check('generated email body contains inquiry, topic, description and professional closing', composed.body === "Hello Selneker,\n\nI'm reaching out regarding: Collaboration.\n\nTopic: Web development.\n\nProject description:\nA small dashboard for project requests.\n\nI'd like to discuss this project with you.\n\nBest regards.", JSON.stringify(composed.body));

  await page.locator('#topic-web').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(80);
  const arrowTopic = await page.evaluate(() => ({
    checked: document.querySelector('input[name="topic"]:checked')?.value,
    status: document.querySelector('[data-compose-status]').textContent,
  }));
  check('arrow keys move within the topic radio group', arrowTopic.checked === 'APIs & backend' && arrowTopic.status === 'Email draft updated: Collaboration about APIs & backend.', JSON.stringify(arrowTopic));

  await page.locator('#inquiry-collaboration').focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(80);
  const arrowInquiry = await page.evaluate(() => ({
    checked: document.querySelector('input[name="inquiry"]:checked')?.value,
    status: document.querySelector('[data-compose-status]').textContent,
  }));
  check('arrow keys move within the inquiry radio group', arrowInquiry.checked === 'Opportunity' && arrowInquiry.status === 'Email draft updated: Opportunity about APIs & backend.', JSON.stringify(arrowInquiry));

  await page.locator('#compose-description').fill('');
  await page.locator('#compose-cta').click();
  const emptyDescription = await page.evaluate(() => {
    const url = window.__mailtos.at(-1) || '';
    const params = new URLSearchParams(url.split('?')[1] || '');
    return { subject: params.get('subject'), body: params.get('body'), head: url.split('?')[0], length: url.length };
  });
  check('empty description still composes a clean mailto without an empty description block', emptyDescription.head === 'mailto:selneker@fondeo.store' && emptyDescription.subject === 'Opportunity — APIs & backend' && !emptyDescription.body.includes('Project description:') && emptyDescription.body.includes("I'd like to discuss this project with you.") && emptyDescription.body.endsWith('Best regards.'), JSON.stringify(emptyDescription));

  await page.locator('#compose-description').evaluate((el) => {
    el.value = 'Long project brief '.repeat(400);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.locator('#compose-cta').click();
  const longDescription = await page.evaluate(() => {
    const url = window.__mailtos.at(-1) || '';
    const params = new URLSearchParams(url.split('?')[1] || '');
    const body = params.get('body') || '';
    const warning = document.getElementById('compose-warning');
    const input = document.getElementById('compose-description');
    return {
      length: url.length,
      subject: params.get('subject'),
      body,
      warning: warning.textContent,
      warningHidden: warning.hidden,
      inputLength: input.value.length,
      hasDescription: body.includes('Project description:'),
      ends: body.endsWith('Best regards.'),
      decoded: body.length,
    };
  });
  check('long descriptions are bounded to keep the mailto URL valid', longDescription.length > 0 && longDescription.length <= 1900 && longDescription.subject === 'Opportunity — APIs & backend' && longDescription.hasDescription && longDescription.ends && longDescription.decoded > 0, JSON.stringify(longDescription));
  check('truncated long descriptions show an accessible warning and preserve the textarea', longDescription.length <= 1900 && longDescription.warningHidden === false && longDescription.warning.includes('Project description shortened to fit the email link') && longDescription.warning.includes('full text is preserved above') && longDescription.inputLength === 'Long project brief '.repeat(400).length && longDescription.body.includes('…\n\nI\'d like to discuss'), JSON.stringify({ warning: longDescription.warning, warningHidden: longDescription.warningHidden, inputLength: longDescription.inputLength }));

  await page.locator('#compose-description').evaluate((el, value) => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, '漢'.repeat(600));
  await page.locator('#compose-cta').click();
  const cjkDescription = await page.evaluate(() => {
    const url = window.__mailtos.at(-1) || '';
    const params = new URLSearchParams(url.split('?')[1] || '');
    const body = params.get('body') || '';
    const description = body.split('Project description:\n')[1]?.split('\n\nI\'d like')[0] || '';
    const warning = document.getElementById('compose-warning');
    const input = document.getElementById('compose-description');
    const kept = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(description.replace(/…$/, ''))].map(({ segment }) => segment);
    return {
      length: url.length,
      description,
      keptCount: kept.length,
      allKept: kept.every((unit) => unit === '漢'),
      endsWithEllipsis: description.endsWith('…'),
      warning: warning.textContent,
      warningHidden: warning.hidden,
      inputLength: input.value.length,
    };
  });
  check('CJK descriptions truncate at grapheme boundaries with a warning and bounded URL', cjkDescription.length <= 1900 && cjkDescription.keptCount > 0 && cjkDescription.keptCount < 600 && cjkDescription.allKept && cjkDescription.endsWithEllipsis && cjkDescription.warningHidden === false && cjkDescription.warning.includes('Project description shortened') && cjkDescription.inputLength === 600, JSON.stringify({ length: cjkDescription.length, keptCount: cjkDescription.keptCount, allKept: cjkDescription.allKept, warningHidden: cjkDescription.warningHidden }));

  await page.locator('#compose-description').evaluate((el, value) => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, '👨‍👩‍👧‍👦'.repeat(100));
  await page.locator('#compose-cta').click();
  const zwjDescription = await page.evaluate(() => {
    const url = window.__mailtos.at(-1) || '';
    const params = new URLSearchParams(url.split('?')[1] || '');
    const body = params.get('body') || '';
    const description = body.split('Project description:\n')[1]?.split('\n\nI\'d like')[0] || '';
    const warning = document.getElementById('compose-warning');
    const input = document.getElementById('compose-description');
    const kept = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(description.replace(/…$/, ''))].map(({ segment }) => segment);
    return {
      length: url.length,
      description,
      keptCount: kept.length,
      allComplete: kept.every((unit) => unit === '👨‍👩‍👧‍👦'),
      wellFormed: description.isWellFormed(),
      endsWithEllipsis: description.endsWith('…'),
      warningHidden: warning.hidden,
      warning: warning.textContent,
      inputLength: input.value.length,
    };
  });
  check('ZWJ emoji descriptions keep complete grapheme clusters and stay within the URL limit', zwjDescription.length <= 1900 && zwjDescription.keptCount > 0 && zwjDescription.keptCount < 100 && zwjDescription.allComplete && zwjDescription.wellFormed && zwjDescription.endsWithEllipsis && zwjDescription.warningHidden === false && zwjDescription.inputLength === '👨‍👩‍👧‍👦'.repeat(100).length, JSON.stringify({ length: zwjDescription.length, keptCount: zwjDescription.keptCount, allComplete: zwjDescription.allComplete, wellFormed: zwjDescription.wellFormed }));

  const malformedDescription = await page.evaluate(() => {
    const input = document.getElementById('compose-description');
    input.value = '\ud800';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('compose-cta').click();
    const url = window.__mailtos.at(-1) || '';
    const params = new URLSearchParams(url.split('?')[1] || '');
    const warning = document.getElementById('compose-warning');
    return {
      url,
      length: url.length,
      body: params.get('body') || '',
      warning: warning.textContent,
      warningHidden: warning.hidden,
      inputLength: input.value.length,
    };
  });
  check('malformed surrogate input is sanitized with feedback instead of crashing', malformedDescription.url.startsWith('mailto:selneker@fondeo.store?') && malformedDescription.length <= 1900 && malformedDescription.body.includes('\ufffd') && malformedDescription.warningHidden === false && malformedDescription.warning.includes('invalid characters were replaced') && malformedDescription.inputLength === 1, JSON.stringify({ length: malformedDescription.length, warning: malformedDescription.warning, warningHidden: malformedDescription.warningHidden }));

  await page.locator('#compose-description').fill('');
  const clearedWarning = await page.evaluate(() => {
    const warning = document.getElementById('compose-warning');
    return { hidden: warning.hidden, text: warning.textContent };
  });
  check('editing the description clears the warning', clearedWarning.hidden === true && clearedWarning.text === '', JSON.stringify(clearedWarning));

  await page.evaluate(() => {
    HTMLAnchorElement.prototype.click = window.__originalAnchorClick;
  });

  /* Dialogs ------------------------------------------------------------ */
  for (const dialogId of ['dialog-agents', 'dialog-automation', 'dialog-security']) {
    const openerSelector = `[data-dialog-open="${dialogId}"]`;
    await centerElement(page, openerSelector);
    const opener = page.locator(openerSelector);
    await opener.click();
    await page.waitForTimeout(450);
    let dialog = await page.evaluate((id) => {
      const el = document.getElementById(id);
      const stage = el.querySelector('.demo-stage').getBoundingClientRect();
      return {
        open: el.open,
        modal: el.matches(':modal'),
        countOpen: document.querySelectorAll('dialog[open]').length,
        expanded: document.querySelector(`[data-dialog-open="${id}"]`).getAttribute('aria-expanded'),
        activeInside: el.contains(document.activeElement),
        activeClass: document.activeElement?.className,
        overflow: getComputedStyle(document.documentElement).overflow,
        hasClass: document.documentElement.classList.contains('has-dialog'),
        stageInside: stage.left >= 0 && stage.right <= innerWidth && stage.top >= 0 && stage.bottom <= innerHeight,
        imageLoaded: el.querySelector('img').complete && el.querySelector('img').naturalWidth > 0,
      };
    }, dialogId);
    check(`${dialogId} opens modally with focus inside`, dialog.open && dialog.modal && dialog.countOpen === 1 && dialog.expanded === 'true' && dialog.activeInside && dialog.activeClass.includes('demo-close') && dialog.overflow === 'hidden' && dialog.hasClass, JSON.stringify(dialog));
    check(`${dialogId} stage fits viewport and image loads`, dialog.stageInside && dialog.imageLoaded, JSON.stringify(dialog));

    await page.keyboard.press('Tab');
    dialog = await page.evaluate((id) => ({ inside: document.getElementById(id).contains(document.activeElement), countOpen: document.querySelectorAll('dialog[open]').length }), dialogId);
    check(`${dialogId} keeps keyboard focus trapped`, dialog.inside && dialog.countOpen === 1, JSON.stringify(dialog));

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    dialog = await page.evaluate((id) => {
      const el = document.getElementById(id);
      return {
        open: el.open,
        expanded: document.querySelector(`[data-dialog-open="${id}"]`).getAttribute('aria-expanded'),
        focusReturned: document.activeElement === document.querySelector(`[data-dialog-open="${id}"]`),
        overflow: getComputedStyle(document.documentElement).overflow,
        hasClass: document.documentElement.classList.contains('has-dialog'),
      };
    }, dialogId);
    check(`${dialogId} closes on Escape and returns focus`, !dialog.open && dialog.expanded === 'false' && dialog.focusReturned && dialog.overflow !== 'hidden' && !dialog.hasClass, JSON.stringify(dialog));
  }

  // Backdrop click and close button for one dialog.
  const agentsOpener = page.locator('[data-dialog-open="dialog-agents"]');
  await centerElement(page, '[data-dialog-open="dialog-agents"]');
  await agentsOpener.click();
  await page.waitForTimeout(450);
  const agentsVisual = await page.evaluate(() => {
    const dialog = document.getElementById('dialog-agents');
    const image = dialog.querySelector('.demo-image');
    const rect = image.getBoundingClientRect();
    const style = getComputedStyle(image);
    return {
      src: image.getAttribute('src'),
      alt: image.getAttribute('alt') || '',
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      width: rect.width,
      height: rect.height,
      display: style.display,
      visibility: style.visibility,
      opacity: style.opacity,
      title: dialog.querySelector('h2')?.textContent.trim(),
      description: dialog.querySelector('p')?.textContent.trim(),
    };
  });
  check('omniFlow dialog visibly presents the architecture design diagram', agentsVisual.src === 'assets/img/omniflow-architecture.svg' && agentsVisual.alt.includes('Phase 1 architecture design only') && agentsVisual.naturalWidth === 1024 && agentsVisual.naturalHeight === 658 && agentsVisual.width > 400 && agentsVisual.height > 200 && agentsVisual.display !== 'none' && agentsVisual.visibility === 'visible' && agentsVisual.opacity !== '0' && agentsVisual.title === 'Multi-platform Microtask Automation' && agentsVisual.description.includes('architecture and design development'), JSON.stringify(agentsVisual));
  await page.mouse.click(24, 24);
  await page.waitForTimeout(300);
  let agentDialog = await page.evaluate(() => ({
    open: document.getElementById('dialog-agents').open,
    expanded: document.querySelector('[data-dialog-open="dialog-agents"]').getAttribute('aria-expanded'),
    focusReturned: document.activeElement === document.querySelector('[data-dialog-open="dialog-agents"]'),
  }));
  check('dialog closes when the backdrop is clicked', !agentDialog.open && agentDialog.expanded === 'false' && agentDialog.focusReturned, JSON.stringify(agentDialog));
  await agentsOpener.click();
  await page.waitForTimeout(400);
  await page.locator('#dialog-agents [data-dialog-close]').click();
  await page.waitForTimeout(300);
  agentDialog = await page.evaluate(() => ({
    open: document.getElementById('dialog-agents').open,
    expanded: document.querySelector('[data-dialog-open="dialog-agents"]').getAttribute('aria-expanded'),
    focusReturned: document.activeElement === document.querySelector('[data-dialog-open="dialog-agents"]'),
  }));
  check('dialog closes with the close button and returns focus', !agentDialog.open && agentDialog.expanded === 'false' && agentDialog.focusReturned, JSON.stringify(agentDialog));

  /* Keyboard focus and skip link ------------------------------------- */
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(350);
  const skip = await page.evaluate(() => {
    const el = document.activeElement;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return { cls: el.className, top: rect.top, visible: rect.top >= 0 && rect.bottom <= innerHeight, transform: style.transform, outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
  });
  check('first Tab reveals the skip link with a focus ring', skip.cls === 'skip-link' && skip.visible && (skip.transform === 'none' || skip.transform === 'matrix(1, 0, 0, 1, 0, 0)') && skip.outlineStyle !== 'none', JSON.stringify(skip));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('skip link jumps to #main', await page.evaluate(() => location.hash === '#main'));

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const focusRing = await page.evaluate(() => {
    const el = document.activeElement;
    const style = getComputedStyle(el);
    return { text: el.textContent.replace(/\s+/g, ' ').trim(), outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor };
  });
  check('keyboard focus reaches hero Email me with a visible ring', focusRing.text === 'Email me' && focusRing.outlineStyle !== 'none' && focusRing.outlineWidth === '2px', JSON.stringify(focusRing));

  check('no console errors during desktop interactions', logs.pageErrors.length === 0 && logs.consoleErrors.length === 0 && logs.badResponses.length === 0 && logs.failedRequests.length === 0, describeLogs(logs));
  await context.close();
}

/* ================================================================== */
/* 3. System dark preference initial paint                             */
/* ================================================================== */
group('system dark preference');
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'dark' });
  await loadReady(page);
  const state = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('theme'),
    bg: getComputedStyle(document.body).backgroundColor,
    meta: document.getElementById('theme-color-meta').content,
    cardBg: getComputedStyle(document.querySelector('.project')).backgroundColor,
    ink: getComputedStyle(document.body).color,
  }));
  check('system dark preference selects dark theme without storing it', state.theme === 'dark' && state.stored === null && state.bg === 'rgb(28, 28, 31)' && state.cardBg === 'rgb(41, 41, 44)' && state.meta === '#1c1c1f' && state.ink === 'rgb(245, 245, 247)', JSON.stringify(state));
  check('no errors in dark context', logsClean(logs), describeLogs(logs));
  await context.close();
}

/* ================================================================== */
/* 4. Tablet 768 x 1024                                                */
/* ================================================================== */
group('tablet 768');
{
  const { context, page, logs } = await openPage({ width: 768, height: 1024 }, { colorScheme: 'light' });
  await loadReady(page);
  const layout = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    const cards = [...document.querySelectorAll('.project')].map((el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
    return {
      docW: document.documentElement.scrollWidth, innerW: innerWidth, docH: document.documentElement.scrollHeight,
      shellW: Math.round(document.querySelector('.hero').getBoundingClientRect().width),
      notch: r('.notch'),
      flagship: cards[0], fondeo: cards[1], agents: cards[2], automation: cards[3], security: cards[4],
      dock: r('.dock-bar'), dockDisplay: getComputedStyle(document.querySelector('.dock-bar')).display,
      mobileDockDisplay: getComputedStyle(document.querySelector('.mobile-dock')).display,
      h1Size: getComputedStyle(document.querySelector('.hero-title')).fontSize,
      skillColumns: getComputedStyle(document.querySelector('.skills-grid')).gridTemplateColumns.split(' ').length,
      skillRows: [...document.querySelectorAll('.skill-group')].map((el) => Math.round(el.getBoundingClientRect().top)),
    };
  });
  check('tablet has no horizontal overflow', layout.docW === layout.innerW, `${layout.docW}/${layout.innerW}`);
  check('tablet shell is 736px wide', layout.shellW === 736, layout.shellW);
  check('tablet shows notch and desktop dock, hides mobile dock', layout.notch.w === 285 && layout.notch.h === 40 && layout.dockDisplay !== 'none' && layout.mobileDockDisplay === 'none', JSON.stringify({ notch: layout.notch, dock: layout.dockDisplay, mobile: layout.mobileDockDisplay }));
  check('flagship spans both columns', layout.flagship.w > 700 && layout.flagship.w > layout.fondeo.w * 1.9, JSON.stringify(layout.flagship));
  check('secondary cards form a 2x2 grid', approx(layout.fondeo.w, layout.agents.w, 1) && approx(layout.fondeo.w, layout.security.w, 1) && approx(layout.fondeo.y, layout.agents.y, 1) && approx(layout.automation.y, layout.security.y, 1) && layout.security.y > layout.fondeo.y + 100 && layout.fondeo.x < layout.agents.x, JSON.stringify(layout));
  check('tablet h1 scales between mobile and desktop', parseFloat(layout.h1Size) > 34 && parseFloat(layout.h1Size) < 60, layout.h1Size);
  check('tablet skills grid uses two columns', layout.skillColumns === 2 && layout.skillRows.every((top, index) => index === 0 || Math.abs(top - layout.skillRows[Math.floor(index / 2) * 2]) < 2), JSON.stringify({ columns: layout.skillColumns, rows: layout.skillRows }));

  await centerElement(page, '#contact');
  const contact = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    return {
      compose: r('.compose-card'), links: r('.contact-links'),
      topicLabels: [...document.querySelectorAll('.topic label')].map((el) => ({ text: el.textContent, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height, sw: el.scrollWidth, sh: el.scrollHeight })),
      segmented: [...document.querySelectorAll('.segmented label')].map((el) => ({ w: Math.round(el.getBoundingClientRect().width), sw: el.scrollWidth, cw: el.clientWidth })),
    };
  });
  check('tablet contact uses two columns (compose left, cards right)', contact.compose.x < contact.links.x && approx(contact.compose.y, contact.links.y, 2) && contact.compose.w > contact.links.w, JSON.stringify(contact));
  check('tablet topic labels fit without clipping or mid-word breaks', contact.topicLabels.every((label) => label.sw <= label.w + 1 && label.sh <= label.h + 1), JSON.stringify(contact.topicLabels));
  check('tablet inquiry labels fit inside segmented control', contact.segmented.every((label) => label.sw <= label.cw + 1), JSON.stringify(contact.segmented));

  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(300);
  const bottom = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    return { footerRow: r('.footer-row'), dock: r('.dock-bar'), groups: [...document.querySelectorAll('.dock-group .dock-tile')].map((el) => Math.round(el.getBoundingClientRect().x)), docW: document.documentElement.scrollWidth };
  });
  check('tablet footer clears the expanded dock', bottom.footerRow.y + bottom.footerRow.h < bottom.dock.y, JSON.stringify(bottom));
  check('tablet dock expands to 563px and centres', bottom.dock.w === 563 && approx(bottom.dock.x, 102.5, 0.6) && bottom.dock.y === 944, JSON.stringify(bottom.dock));
  check('tablet dock tiles align at expanded positions', JSON.stringify(bottom.groups) === JSON.stringify([113, 173, 233, 293, 353]), JSON.stringify(bottom.groups));
  check('no tablet horizontal overflow after scrolling', bottom.docW === 768, bottom.docW);
  check('no errors on tablet', logsClean(logs), describeLogs(logs));
  await context.close();
}

/* ================================================================== */
/* 5. Mobile 390 x 844                                                 */
/* ================================================================== */
group('mobile 390');
{
  const { context, page, logs } = await openPage({ width: 390, height: 844 }, {
    colorScheme: 'light',
    isMobile: true,
    hasTouch: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await loadReady(page);

  const top = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    return {
      docW: document.documentElement.scrollWidth,
      badge: r('.hero-badge'), badgeDisplay: getComputedStyle(document.querySelector('.hero-badge')).display,
      notchDisplay: getComputedStyle(document.querySelector('.notch')).display,
      mobileDockClass: document.querySelector('[data-mobile-dock]').className,
      mobileDockVisibility: getComputedStyle(document.querySelector('[data-mobile-dock]')).visibility,
      dockDisplay: getComputedStyle(document.querySelector('.dock-bar')).display,
      hero: r('.hero'), arch: r('.arch'), h1: r('.hero-title'), h1Size: getComputedStyle(document.querySelector('.hero-title')).fontSize,
      projectsTitle: r('#projects-title'),
      skillsTitle: r('#skills-title'),
      skillColumns: getComputedStyle(document.querySelector('.skills-grid')).gridTemplateColumns.split(' ').length,
      cards: [...document.querySelectorAll('.project')].map((el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width) }; }),
    };
  });
  check('mobile has no horizontal overflow at top', top.docW === 390, top.docW);
  check('mobile shows badge and hides notch', top.badgeDisplay !== 'none' && top.badge.w > 100 && top.notchDisplay === 'none', JSON.stringify({ badge: top.badgeDisplay, notch: top.notchDisplay }));
  check('mobile hero badge sits centred at the top', approx(top.badge.x + top.badge.w / 2, 195, 1) && top.badge.y === 16, JSON.stringify(top.badge));
  check('mobile arch geometry is 358x192', top.arch.w === 358 && top.arch.h === 192, JSON.stringify(top.arch));
  check('mobile projects stack in one column', top.cards.every((card) => card.w > 330) && top.cards.every((card, index) => index === 0 || card.y > top.cards[index - 1].y + 100), JSON.stringify(top.cards));
  check('mobile skills section stacks in one column before projects', top.skillColumns === 1 && top.skillsTitle.y < top.projectsTitle.y && top.skillsTitle.w > 250, JSON.stringify({ skills: top.skillsTitle, projects: top.projectsTitle, columns: top.skillColumns }));
  check('mobile dock starts hidden and desktop dock is off', !top.mobileDockClass.includes('is-visible') && top.mobileDockVisibility === 'hidden' && top.dockDisplay === 'none', JSON.stringify(top));

  await scrollInstant(page, 700);
  await page.waitForTimeout(360);
  const scrolled = await page.evaluate(() => {
    const el = document.querySelector('[data-mobile-dock]');
    const b = document.querySelector('.mobile-dock-bar').getBoundingClientRect();
    const bar = { x: b.x, y: b.y, w: b.width, h: b.height };
    return {
      cls: el.className, visibility: getComputedStyle(el).visibility, opacity: getComputedStyle(el).opacity,
      bar,
      links: [...el.querySelectorAll('a')].map((a) => a.getAttribute('aria-label')),
      themeLabel: el.querySelector('[data-theme-toggle]').getAttribute('aria-label'),
      tileSize: Math.round(el.querySelector('.mobile-tile').getBoundingClientRect().width),
    };
  });
  check('mobile dock appears after scrolling past 300px', scrolled.cls.includes('is-visible') && scrolled.visibility === 'visible' && scrolled.opacity === '1', JSON.stringify(scrolled));
  check('mobile dock is centred inside the viewport', approx(scrolled.bar.x + scrolled.bar.w / 2, 195, 0.6) && scrolled.bar.x >= 12 && scrolled.bar.x + scrolled.bar.w <= 378 && scrolled.tileSize === 43, JSON.stringify(scrolled.bar));
  check('mobile dock exposes labelled quick links', scrolled.links.length === 6 && scrolled.links.some((label) => label.includes('Staoky')) && scrolled.links.some((label) => label.includes('GitHub')) && scrolled.themeLabel === 'Switch to dark theme', JSON.stringify(scrolled.links));

  // Jump back to top so the sticky mobile dock is out of the way of lower content interactions.
  await scrollInstant(page, 0);
  await scrollInstant(page, 700);

  // Theme toggle from mobile dock.
  await page.locator('[data-mobile-dock] [data-theme-toggle]').click();
  await page.waitForTimeout(420);
  const mobileDark = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('theme'),
    bg: getComputedStyle(document.body).backgroundColor,
    aria: document.querySelector('[data-mobile-dock] [data-theme-toggle]').getAttribute('aria-label'),
  }));
  check('mobile dock theme toggle works', mobileDark.theme === 'dark' && mobileDark.stored === 'dark' && mobileDark.bg === 'rgb(28, 28, 31)' && mobileDark.aria === 'Switch to light theme', JSON.stringify(mobileDark));
  await page.screenshot({ path: '/tmp/opencode/out/m-dark-scrolled.png' });
  await page.locator('[data-mobile-dock] [data-theme-toggle]').click();
  await page.waitForTimeout(420);

  await centerElement(page, '#contact');
  const contact = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const topics = [...document.querySelectorAll('.topic-grid')].map((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    const topicLabels = [...document.querySelectorAll('.topic label')].map((el) => ({ text: el.textContent, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height, sw: el.scrollWidth, sh: el.scrollHeight }));
    const seg = [...document.querySelectorAll('.segmented label')].map((el) => ({ text: el.textContent, sw: el.scrollWidth, cw: el.clientWidth }));
    return {
      compose: r('.compose-card'), topicGridCols: topics[0], topicLabels, seg,
      cards: [...document.querySelectorAll('.contact-link')].map((el) => ({ w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) })),
      textarea: r('.compose-input'),
      email: r('.email-card'), docW: document.documentElement.scrollWidth,
    };
  });
  check('mobile composer fits viewport', contact.compose.w === 358 && contact.docW === 390, JSON.stringify(contact.compose));
  check('mobile topic grid switches to two columns', contact.topicGridCols === 2, contact.topicGridCols);
  check('mobile topic labels fit without clipping', contact.topicLabels.every((label) => label.sw <= label.w + 1 && label.sh <= label.h + 1), JSON.stringify(contact.topicLabels));
  check('mobile segmented inquiry control has no clipped labels', contact.seg.every((label) => label.sw <= label.cw + 1), JSON.stringify(contact.seg));
  check('mobile contact cards keep a compact two-row height', contact.cards.every((card) => card.h >= 80 && card.h <= 120), JSON.stringify(contact.cards));
  check('mobile project description textarea is comfortable and full width', contact.textarea.w === 318 && contact.textarea.h >= 120, JSON.stringify(contact.textarea));

  await page.locator('#contact [data-copy-email]').scrollIntoViewIfNeeded();
  await page.locator('#contact [data-copy-email]').click();
  await page.waitForTimeout(90);
  const mobileCopy = await page.evaluate(async () => ({
    label: document.querySelector('#contact [data-copy-email] [data-copy-text]')?.textContent,
    clipboard: await navigator.clipboard.readText().catch((error) => `ERR:${error.message}`),
    status: document.getElementById('copy-status')?.textContent,
  }));
  check('mobile copy button copies the email', mobileCopy.label === 'Copied' && mobileCopy.clipboard === 'selneker@fondeo.store' && mobileCopy.status === 'Email address copied: selneker@fondeo.store', JSON.stringify(mobileCopy));

  // Dialog on mobile: dock hides while open.
  await centerElement(page, '[data-dialog-open="dialog-agents"]');
  await page.waitForTimeout(300);
  await page.locator('[data-dialog-open="dialog-agents"]').click();
  await page.waitForTimeout(450);
  const mobileDialog = await page.evaluate(() => {
    const dialog = document.getElementById('dialog-agents');
    const stage = dialog.querySelector('.demo-stage').getBoundingClientRect();
    const close = dialog.querySelector('.demo-close').getBoundingClientRect();
    const dock = document.querySelector('[data-mobile-dock]');
    return {
      open: dialog.open,
      stage: { x: stage.x, y: stage.y, w: stage.width, h: stage.height },
      close: { x: close.x, y: close.y, w: close.width, h: close.height },
      dockHidden: getComputedStyle(dock).visibility === 'hidden' && getComputedStyle(dock).opacity === '0',
      overflow: getComputedStyle(document.documentElement).overflow,
    };
  });
  check('mobile dialog opens and fits the viewport', mobileDialog.open && mobileDialog.stage.x >= 0 && mobileDialog.stage.x + mobileDialog.stage.w <= 390 && mobileDialog.stage.y >= 0 && mobileDialog.stage.y + mobileDialog.stage.h <= 844 && mobileDialog.close.y >= 0 && mobileDialog.close.x + mobileDialog.close.w <= 390, JSON.stringify(mobileDialog));
  check('mobile dock hides behind an open dialog and page scroll locks', mobileDialog.dockHidden && mobileDialog.overflow === 'hidden', JSON.stringify(mobileDialog));
  await page.locator('#dialog-agents [data-dialog-close]').click();
  await page.waitForTimeout(400);
  const mobileClosed = await page.evaluate(() => ({
    open: document.getElementById('dialog-agents').open,
    focusReturned: document.activeElement === document.querySelector('[data-dialog-open="dialog-agents"]'),
    dockVisible: getComputedStyle(document.querySelector('[data-mobile-dock]')).visibility === 'visible',
  }));
  check('mobile dialog closes and dock returns', !mobileClosed.open && mobileClosed.focusReturned && mobileClosed.dockVisible, JSON.stringify(mobileClosed));

  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(350);
  const bottom = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const bad = [];
    const ignore = (el) => el.closest('.weeks-box') || el.classList.contains('sr-only') || el.closest('.svg-sprite') || el.closest('[hidden]') || el.closest('dialog');
    for (const el of document.querySelectorAll('body *')) {
      if (ignore(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.right > innerWidth + 0.6 || b.left < -0.6) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)}`);
    }
    return {
      footerRow: r('.footer-row'), dock: r('.mobile-dock-bar'),
      docW: document.documentElement.scrollWidth, bad, docH: document.documentElement.scrollHeight,
      weeksScrollable: (() => { const w = document.querySelector('.weeks-box'); return w.scrollWidth > w.clientWidth + 5; })(),
    };
  });
  check('mobile footer clears the mobile dock', bottom.footerRow.y + bottom.footerRow.h < bottom.dock.y, JSON.stringify(bottom));
  check('no element overflows horizontally on mobile', bottom.docW === 390 && bottom.bad.length === 0, JSON.stringify(bottom));
  check('GitHub heatmap becomes horizontally scrollable on mobile', bottom.weeksScrollable);
  check('no errors on mobile', logsClean(logs), describeLogs(logs));
  await context.close();
}

/* ================================================================== */
/* 6. Small phones 320 x 640                                           */
/* ================================================================== */
group('small phone 320');
{
  const { context, page, logs } = await openPage({ width: 320, height: 640 }, { colorScheme: 'light', isMobile: true, hasTouch: true });
  await loadReady(page);
  await scrollInstant(page, 700);
  const top = await page.evaluate(() => {
    const bar = document.querySelector('.mobile-dock-bar').getBoundingClientRect();
    const tiles = [...document.querySelectorAll('.mobile-tile')].map((el) => Math.round(el.getBoundingClientRect().width));
    return {
      docW: document.documentElement.scrollWidth,
      dock: { x: Math.round(bar.x), right: Math.round(bar.right), w: Math.round(bar.width) },
      tiles, visible: getComputedStyle(document.querySelector('[data-mobile-dock]')).visibility,
    };
  });
  check('320px has no horizontal overflow', top.docW === 320, top.docW);
  check('mobile dock fits a 320px viewport', top.visible === 'visible' && top.dock.x >= 8 && top.dock.right <= 312 && top.dock.w <= 304, JSON.stringify(top.dock));
  check('narrow mobile dock shrinks its tiles', top.tiles.every((size) => size === 36), JSON.stringify(top.tiles));

  await centerElement(page, '#contact');
  const contact = await page.evaluate(() => {
    const overflow = [...document.querySelectorAll('.segmented label, .topic label, .btn, .hero-title, .contact-link-title, .email-address, .compose-input')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => ({ cls: el.className, text: el.textContent.trim().slice(0, 30), sw: el.scrollWidth, cw: el.clientWidth }));
    return { overflow, composeW: Math.round(document.querySelector('.compose-card').getBoundingClientRect().width), docW: document.documentElement.scrollWidth };
  });
  check('320px contact controls fit without clipped text', contact.overflow.length === 0 && contact.docW === 320, JSON.stringify(contact));

  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(250);
  const bottom = await page.evaluate(() => {
    const bad = [];
    const ignore = (el) => el.closest('.weeks-box') || el.classList.contains('sr-only') || el.closest('.svg-sprite') || el.closest('[hidden]') || el.closest('dialog');
    for (const el of document.querySelectorAll('body *')) {
      if (ignore(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.right > innerWidth + 0.6 || b.left < -0.6) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)}`);
    }
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { y: Math.round(b.y), h: Math.round(b.height) }; };
    return { bad, footerRow: r('.footer-row'), dock: r('.mobile-dock-bar'), docW: document.documentElement.scrollWidth };
  });
  check('nothing overflows at 320px at the end of the page', bottom.bad.length === 0 && bottom.docW === 320, JSON.stringify(bottom));
  check('320px footer clears the dock', bottom.footerRow.y + bottom.footerRow.h < bottom.dock.y, JSON.stringify(bottom));
  check('no errors at 320px', logsClean(logs), describeLogs(logs));
  await context.close();
}

/* ================================================================== */
/* 7. GitHub snapshot failure fallback                                  */
/* ================================================================== */
group('GitHub snapshot fallback');
{
  for (const scenario of ['http-error', 'invalid-data']) {
    const { context, page } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light' });
    await page.route('**/assets/data/contributions.json', async (route) => {
      if (scenario === 'http-error') {
        await route.fulfill({ status: 503, contentType: 'text/plain', body: 'unavailable' });
      } else {
        const invalid = JSON.parse(JSON.stringify(snapshot));
        invalid.total = 999;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(invalid) });
      }
    });
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    const fallback = await page.evaluate(() => ({
      cells: document.querySelectorAll('.gh-day').length,
      message: document.querySelector('.github-fallback')?.textContent || '',
      note: document.querySelector('[data-gh-note]')?.textContent || '',
      total: document.querySelector('[data-gh-total]')?.textContent || '',
      active: document.querySelector('[data-gh-active]')?.textContent || '',
      longest: document.querySelector('[data-gh-longest]')?.textContent || '',
    }));
    check(`${scenario}: no fabricated heatmap cells are rendered`, fallback.cells === 0, JSON.stringify(fallback));
    check(`${scenario}: honest fallback message appears`, fallback.message.includes('daily heatmap could not be loaded') && fallback.note.includes('heatmap unavailable'), JSON.stringify(fallback));
    check(`${scenario}: committed snapshot totals stay visible`, fallback.total === '349 contributions in the last year' && fallback.active === '42' && fallback.longest === '7', JSON.stringify(fallback));
    await context.close();
  }
}

/* ================================================================== */
/* 9. Dock hover engine, keyboard, press and Phase 4.1 media           */
/* ================================================================== */
group('dock hover and phase 4.1 media');
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light' });
  await loadReady(page);

  const dockSnap = () => page.evaluate(() => {
    const groups = [...document.querySelectorAll('.dock-group')].map((el) => {
      const b = el.querySelector('.dock-tile').getBoundingClientRect();
      const tip = el.querySelector('.dock-tip');
      const tb = tip.getBoundingClientRect();
      return {
        cx: +(b.x + b.width / 2).toFixed(2), top: +b.y.toFixed(2), bottom: +b.bottom.toFixed(2),
        left: +b.x.toFixed(2), right: +b.right.toFixed(2), w: +b.width.toFixed(2),
        tipOp: +getComputedStyle(tip).opacity, tipBottomEdge: +tb.bottom.toFixed(2), tipCx: +(tb.x + tb.width / 2).toFixed(2),
      };
    });
    const utils = [...document.querySelectorAll('.dock-util')].map((el) => {
      const b = el.querySelector('.tile').getBoundingClientRect();
      const tip = el.querySelector('.dock-tip');
      return {
        cx: +(b.x + b.width / 2).toFixed(2), left: +b.x.toFixed(2), right: +b.right.toFixed(2), w: +b.width.toFixed(2),
        tipOp: +getComputedStyle(tip).opacity,
      };
    });
    return { groups, utils, sy: Math.round(scrollY) };
  });
  const park = async () => {
    await page.mouse.move(20, 300);
    await page.waitForTimeout(560);
  };

  const idleGroups = [474, 534, 594, 654, 714];
  const idleUtils = [786, 846, 906, 966];

  await page.mouse.move(20, 300);
  await page.evaluate(() => window.scrollTo({ top: 800, behavior: 'instant' }));
  await page.waitForTimeout(900);
  const expIdle = await dockSnap();
  check('expanded dock idles at the tested slots before hover', expIdle.sy === 800 && expIdle.groups.every((g, i) => approx(g.cx, idleGroups[i], 1.5) && g.top === 831 && g.bottom === 881 && g.w === 50 && g.tipOp === 0) && expIdle.utils.every((u, i) => approx(u.cx, idleUtils[i], 1.5) && u.w === 50 && u.tipOp === 0), JSON.stringify(expIdle));

  // Spring timing: the hovered tile is still growing shortly after the pointer enters.
  await page.mouse.move(594, 855);
  await page.waitForTimeout(70);
  const midFlight = await dockSnap();
  check('hover magnification springs in instead of jumping', midFlight.groups[2].w > 51 && midFlight.groups[2].w < 84.5, String(midFlight.groups[2].w));
  await page.waitForTimeout(560);
  const hover = await dockSnap();
  const expectedWidths = [55.49, 74.43, 85, 74.43, 55.49];
  const expectedCenters = [429.3, 504.3, 594, 683.7, 758.7];
  check('hovered expanded tile reaches 85px with matching neighbour widths', hover.groups.every((g, i) => approx(g.w, expectedWidths[i], 1.5)), JSON.stringify(hover.groups.map((g) => g.w)));
  check('hovered expanded row reflows outward around the pointer', hover.groups.every((g, i) => approx(g.cx, expectedCenters[i], 1.5)), JSON.stringify(hover.groups.map((g) => g.cx)));
  check('hovered expanded tiles stay bottom-anchored', hover.groups.every((g) => g.bottom === 881), JSON.stringify(hover.groups.map((g) => g.bottom)));
  check('only the hovered tile shows its tooltip, 13px above the tile', hover.groups.map((g) => g.tipOp).join() === '0,0,1,0,0' && approx(hover.groups[2].tipBottomEdge, hover.groups[2].top - 13, 1.5) && approx(hover.groups[2].tipCx, 594, 1), JSON.stringify({ tipOp: hover.groups.map((g) => g.tipOp), tip: hover.groups[2] }));
  check('hovering a project tile slides utilities outward without magnifying them', hover.utils.every((u) => u.w === 50 && u.tipOp === 0) && approx(hover.utils[0].cx, 833.4, 2) && approx(hover.utils[3].cx, 1013.4, 2), JSON.stringify(hover.utils));

  // Gaps between tiles stay gaps.
  const gapStates = [];
  for (const x of [745, 750, 755, 760]) {
    await park();
    await page.mouse.move(x, 855);
    await page.waitForTimeout(520);
    const gap = await dockSnap();
    gapStates.push({
      x,
      gapKept: approx(gap.groups[4].right, 739, 1.2) && approx(gap.utils[0].left, 761, 1.2),
      width: +(gap.utils[0].left - gap.groups[4].right).toFixed(2),
      tips: x === 760
        ? gap.groups.every((g) => g.tipOp === 0) && gap.utils[0].tipOp === 1 && gap.utils.slice(1).every((u) => u.tipOp === 0)
        : gap.groups.every((g) => g.tipOp === 0) && gap.utils.every((u) => u.tipOp === 0),
    });
  }
  check('pointer in the gap between projects and utilities keeps the 22px gap and hides tooltips until a tile edge', gapStates.every((state) => state.gapKept && state.width >= 21 && state.width <= 23 && state.tips), JSON.stringify(gapStates));

  // Leaving the bar resets everything.
  await park();
  const left = await dockSnap();
  check('leaving the dock resets widths, centres and tooltips', left.groups.every((g, i) => approx(g.cx, idleGroups[i], 0.8) && g.w === 50 && g.tipOp === 0) && left.utils.every((u, i) => approx(u.cx, idleUtils[i], 0.8) && u.w === 50 && u.tipOp === 0), JSON.stringify(left));

  // Edge clamping keeps the row inside its bar.
  await page.mouse.move(439, 855);
  await page.waitForTimeout(520);
  const leftEdge = await dockSnap();
  check('hover at the left edge anchors the first project tile without overflow', approx(leftEdge.groups[0].left, 449, 1.5) && leftEdge.groups[0].w > 76 && leftEdge.groups[0].w < 84 && leftEdge.utils.every((u) => u.w === 50), JSON.stringify(leftEdge.groups[0]));
  await park();
  await page.mouse.move(1001, 855);
  await page.waitForTimeout(520);
  const rightEdge = await dockSnap();
  check('hover at the right edge anchors the last utility without overflow', approx(rightEdge.utils[3].right, 991, 1.5) && rightEdge.utils[3].w > 76 && rightEdge.utils[3].w < 84 && rightEdge.groups.every((g) => g.w === 50), JSON.stringify(rightEdge.utils[3]));

  // Utility hover magnifies only around the utilities.
  await park();
  await page.mouse.move(786, 855);
  await page.waitForTimeout(520);
  const utilHover = await dockSnap();
  check('hovering the first utility magnifies it to 85px', approx(utilHover.utils[0].w, 85, 0.6) && utilHover.utils[0].tipOp === 1 && utilHover.utils[3].tipOp === 0 && utilHover.utils[1].w > 65 && utilHover.utils[1].w < 80 && utilHover.utils[2].w < utilHover.utils[1].w && approx(utilHover.utils[0].cx, 786, 1.5), JSON.stringify(utilHover.utils));

  // Press feedback and release activation.
  await park();
  await page.mouse.move(594, 855);
  await page.waitForTimeout(520);
  await page.mouse.down();
  await page.waitForTimeout(140);
  const pressed = await page.evaluate(() => {
    const tile = document.querySelectorAll('.dock-group')[2].querySelector('.dock-tile');
    const b = tile.getBoundingClientRect();
    return { filter: getComputedStyle(tile).filter, w: +b.width.toFixed(2) };
  });
  check('pressing a dock tile darkens it without changing size', /brightness\(0\.75/.test(pressed.filter) && approx(pressed.w, 85, 1), JSON.stringify(pressed));
  await page.mouse.up();
  await page.waitForTimeout(500);
  const released = await page.evaluate(() => ({ hash: location.hash, openDialogs: document.querySelectorAll('dialog[open]').length }));
  check('releasing the pressed tile activates its link', released.hash === '#card-agents', JSON.stringify(released));
  await page.evaluate(() => window.scrollTo({ top: 800, behavior: 'instant' }));
  await park();
  await page.waitForTimeout(300);

  // Keyboard focus-visible mirrors hover in expanded mode.
  await page.keyboard.press('Tab');
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => document.querySelectorAll('.dock-group')[2].querySelector('.dock-tile').focus());
  await page.waitForTimeout(560);
  const kbGroup = await dockSnap();
  check('keyboard focus on a project tile magnifies it like hover with a tooltip', approx(kbGroup.groups[2].w, 85, 0.6) && approx(kbGroup.groups[1].w, 74.43, 1.5) && approx(kbGroup.groups[3].w, 74.43, 1.5) && kbGroup.groups.map((g) => g.tipOp).join() === '0,0,1,0,0' && approx(kbGroup.groups[2].tipBottomEdge, kbGroup.groups[2].top - 13, 1.5), JSON.stringify(kbGroup.groups.map((g) => [g.cx, g.w, g.tipOp])));
  await page.evaluate(() => document.querySelectorAll('.dock-util')[1].focus());
  await page.waitForTimeout(560);
  const kbUtil = await dockSnap();
  check('keyboard focus on a utility magnifies it within the utility group', approx(kbUtil.utils[1].w, 85, 0.6) && approx(kbUtil.utils[0].w, 74.43, 1.5) && approx(kbUtil.utils[2].w, 74.43, 1.5) && approx(kbUtil.utils[3].w, 55.49, 1.5) && kbUtil.utils[1].tipOp === 1 && kbUtil.groups.every((g) => g.tipOp === 0), JSON.stringify(kbUtil.utils.map((u) => [u.cx, u.w, u.tipOp])));
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(560);
  const kbCleared = await dockSnap();
  check('blurring the dock restores the idle layout', kbCleared.groups.every((g, i) => approx(g.cx, idleGroups[i], 0.8) && g.w === 50 && g.tipOp === 0) && kbCleared.utils.every((u, i) => approx(u.cx, idleUtils[i], 0.8) && u.w === 50), JSON.stringify(kbCleared.groups.map((g) => [g.cx, g.w])));

  // Arch (top-of-page) mode.
  await page.mouse.move(20, 300);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(900);
  await page.mouse.move(720, 188);
  await page.waitForTimeout(520);
  const archHover = await dockSnap();
  check('hovering the top arch tile enlarges only that tile', approx(archHover.groups[2].w, 89.88, 0.6) && approx(archHover.groups[2].cx, 720, 1) && archHover.groups.filter((_, i) => i !== 2).every((g) => g.w === 84) && archHover.groups[2].tipOp === 1 && approx(archHover.groups[2].tipBottomEdge, archHover.groups[2].top - 13, 1.5) && archHover.utils.every((u, i) => approx(u.cx, [630, 690, 750, 810][i], 1) && u.w === 50), JSON.stringify(archHover.groups.map((g) => [g.cx, g.w, g.tipOp])));
  await park();
  await page.mouse.move(750, 855);
  await page.waitForTimeout(520);
  const archUtil = await dockSnap();
  check('hovering a top-page utility magnifies the utility row only', archUtil.utils.every((u, i) => approx(u.w, [55.49, 74.43, 85, 74.43][i], 1.5) && approx(u.cx, [585.3, 660.3, 750, 839.7][i], 1.5)) && archUtil.utils[2].tipOp === 1 && archUtil.utils.filter((_, i) => i !== 2).every((u) => u.tipOp === 0) && archUtil.groups.every((g) => g.w === 84), JSON.stringify(archUtil.utils.map((u) => [u.cx, u.w, u.tipOp])));

  // Phase 4.1 media windows and portrait.
  await page.evaluate(() => {
    document.querySelectorAll('.project-media img').forEach((img) => { img.loading = 'eager'; });
  });
  await page.waitForFunction(() => [...document.querySelectorAll('.project-media img')].every((img) => img.complete && img.naturalWidth > 0));
  const media = await page.evaluate(() => ({
    cards: [...document.querySelectorAll('.project-media')].map((el) => {
      const inner = el.querySelector('.project-media-inner');
      const img = el.querySelector('img');
      const ib = inner.getBoundingClientRect();
      const cb = el.getBoundingClientRect();
      const is = getComputedStyle(inner);
      const cs = getComputedStyle(el);
      const ci = getComputedStyle(img);
      return {
        src: img.getAttribute('src'),
        loaded: img.complete && img.naturalWidth > 0,
        nw: img.naturalWidth, nh: img.naturalHeight,
        attrW: Number(img.getAttribute('width')), attrH: Number(img.getAttribute('height')),
        innerRadius: parseFloat(is.borderRadius), innerOverflow: is.overflow, outerRadius: parseFloat(cs.borderRadius),
        outerBgImage: cs.backgroundImage, innerBgImage: is.backgroundImage,
        fit: ci.objectFit, ratio: +(ib.width / ib.height).toFixed(3), attrRatio: +(Number(img.getAttribute('width')) / Number(img.getAttribute('height'))).toFixed(3),
        inside: ib.left >= cb.left - 0.5 && ib.right <= cb.right + 0.5 && ib.top >= cb.top - 0.5 && ib.bottom <= cb.bottom + 0.5,
        imgFits: img.getBoundingClientRect().width <= ib.width + 1 && img.getBoundingClientRect().height <= ib.height + 1,
      };
    }),
    portraits: [...document.querySelectorAll('img[src="profile-photo.webp"]')].map((img) => {
      const cs = getComputedStyle(img);
      const b = img.getBoundingClientRect();
      return { cls: img.className, nw: img.naturalWidth, nh: img.naturalHeight, attrW: img.getAttribute('width'), attrH: img.getAttribute('height'), fit: cs.objectFit, radius: cs.borderRadius, square: Math.abs(b.width - b.height) <= 1.5 };
    }),
  }));
  const expectedMedia = [
    ['assets/img/staoky-flagship-2112.webp', 2112, 1222],
    ['assets/img/fondeo-card-1024.webp', 1024, 658],
    ['assets/img/omniflow-architecture.svg', 1024, 658],
    ['assets/img/capability-automation-1024.webp', 1024, 658],
    ['assets/img/capability-security-1024.webp', 1024, 658],
  ];
  check('five project and capability media images load with their declared sizes', media.cards.length === 5 && media.cards.every((card, i) => card.src === expectedMedia[i][0] && card.loaded && card.nw === expectedMedia[i][1] && card.nh === expectedMedia[i][2] && card.attrW === card.nw && card.attrH === card.nh), JSON.stringify(media.cards.map((c) => [c.src, c.nw, c.nh])));
  check('media windows clip at a rounded inner radius inside a padded card', media.cards.every((card) => card.outerRadius === 22 && card.innerRadius === 12 && card.innerOverflow === 'hidden' && card.inside && card.imgFits), JSON.stringify(media.cards.map((c) => [c.outerRadius, c.innerRadius, c.innerOverflow, c.inside, c.imgFits])));
  check('media frames use flat card fills without decorative backgrounds', media.cards.every((card) => card.outerBgImage === 'none' && card.innerBgImage === 'none'), JSON.stringify(media.cards.map((c) => [c.outerBgImage, c.innerBgImage])));
  check('media windows keep the declared aspect ratios with cover fill', media.cards.every((card) => card.fit === 'cover' && approx(card.ratio, card.attrRatio, 0.02)), JSON.stringify(media.cards.map((c) => [c.ratio, c.attrRatio, c.fit])));
  check('real portrait is used in the nav avatar and hero centre at 640x640', media.portraits.length === 2 && media.portraits.every((p) => p.nw === 640 && p.nh === 640 && p.attrW === '640' && p.attrH === '640' && p.fit === 'cover' && p.square), JSON.stringify(media.portraits));

  check('no errors during dock hover, keyboard, press or media checks', logsClean(logs), describeLogs(logs));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light', reducedMotion: 'reduce' });
  await loadReady(page);
  await page.mouse.move(20, 300);
  await page.evaluate(() => window.scrollTo({ top: 800, behavior: 'instant' }));
  await page.waitForTimeout(350);
  await page.mouse.move(594, 855);
  await page.waitForTimeout(100);
  const reducedHover = await page.evaluate(() => {
    const groups = [...document.querySelectorAll('.dock-group')].map((el) => {
      const b = el.querySelector('.dock-tile').getBoundingClientRect();
      const tip = el.querySelector('.dock-tip');
      return { cx: +(b.x + b.width / 2).toFixed(2), w: +b.width.toFixed(2), tipOp: +getComputedStyle(tip).opacity };
    });
    return groups;
  });
  check('reduced motion snaps dock hover to its final size immediately', approx(reducedHover[2].w, 85, 0.6) && approx(reducedHover[2].cx, 594, 1) && reducedHover[2].tipOp === 1 && approx(reducedHover[1].w, 74.43, 1.5), JSON.stringify(reducedHover.map((g) => [g.cx, g.w, g.tipOp])));
  await page.mouse.move(20, 300);
  await page.waitForTimeout(100);
  const reducedLeft = await page.evaluate(() => [...document.querySelectorAll('.dock-group')].map((el) => +el.querySelector('.dock-tile').getBoundingClientRect().width.toFixed(2)));
  check('reduced motion snaps the dock back to idle immediately', reducedLeft.every((w) => w === 50), JSON.stringify(reducedLeft));
  check('no errors in reduced-motion dock hover', logsClean(logs), describeLogs(logs));
  await context.close();
}

/* ================================================================== */
/* 7b. Click particle effect and click sound                           */
/* ================================================================== */
group('click particle effect');
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, {
    colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await loadReady(page);
  await page.evaluate(() => {
    window.__clickPlays = [];
    HTMLMediaElement.prototype.play = function recordPlay() {
      window.__clickPlays.push({ src: this.src, volume: this.volume });
      return Promise.resolve();
    };
  });

  const canvasState = await page.evaluate(() => {
    const canvas = document.querySelectorAll('canvas.click-fx');
    if (canvas.length !== 1) return { count: canvas.length };
    const cs = getComputedStyle(canvas[0]);
    return {
      count: canvas.length,
      ariaHidden: canvas[0].getAttribute('aria-hidden'),
      pointerEvents: cs.pointerEvents,
      position: cs.position,
      parent: canvas[0].parentElement === document.body,
    };
  });
  check('single decorative canvas overlay sits above the page without capturing pointer events', canvasState.count === 1 && canvasState.ariaHidden === 'true' && canvasState.pointerEvents === 'none' && canvasState.position === 'fixed' && canvasState.parent, JSON.stringify(canvasState));

  const scanCanvas = () => page.evaluate(() => {
    const canvas = document.querySelector('canvas.click-fx');
    if (!canvas) return { count: 0 };
    const ctx = canvas.getContext('2d');
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / innerWidth;
    let count = 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 3; i < data.length; i += 4) {
      if (!data[i]) continue;
      count += 1;
      const pixel = (i - 3) / 4;
      const x = (pixel % width) / scale;
      const y = Math.floor(pixel / width) / scale;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return {
      count,
      width,
      height,
      cx: count ? (minX + maxX) / 2 : null,
      cy: count ? (minY + maxY) / 2 : null,
      spread: count ? Math.max(maxX - minX, maxY - minY) : 0,
    };
  });

  const target = page.locator('.hero-actions [data-copy-email]');
  const box = await target.boundingBox();
  const clickX = box.x + box.width / 2;
  const clickY = box.y + box.height / 2;
  await target.click();
  await page.waitForTimeout(45);
  const burst = await scanCanvas();
  check('mouse click emits a particle burst at the click point', burst.count > 30 && burst.spread > 8 && Math.abs(burst.cx - clickX) < 45 && Math.abs(burst.cy - clickY) < 45, JSON.stringify({ burst, clickX, clickY }));
  const playsAfterMouse = await page.evaluate(() => window.__clickPlays);
  check('mouse click plays click.wav at configured volume', playsAfterMouse.length === 1 && (playsAfterMouse[0].src.endsWith('/assets/audio/click.wav') || playsAfterMouse[0].src.startsWith('blob:')) && playsAfterMouse[0].volume === 0.55, JSON.stringify(playsAfterMouse));

  await page.waitForTimeout(850);
  const cleared = await scanCanvas();
  check('particle canvas clears and recycles after the burst ends', cleared.count === 0, JSON.stringify(cleared));

  await page.locator('.hero-sub').click();
  await page.waitForTimeout(60);
  const plain = await scanCanvas();
  const playsAfterPlain = await page.evaluate(() => window.__clickPlays.length);
  check('clicking non-interactive content emits particles and one sound', plain.count > 30 && playsAfterPlain === 2, JSON.stringify({ plain, playsAfterPlain }));
  await page.waitForTimeout(850);

  const keyboardTarget = page.locator('.hero-actions [data-copy-email]');
  await keyboardTarget.focus();
  const keyboardBox = await keyboardTarget.boundingBox();
  const keyboardX = keyboardBox.x + keyboardBox.width / 2;
  const keyboardY = keyboardBox.y + keyboardBox.height / 2;
  await page.keyboard.press('Enter');
  await page.waitForTimeout(45);
  const keyboardBurst = await scanCanvas();
  const playsAfterKeyboard = await page.evaluate(() => window.__clickPlays.length);
  check('keyboard activation emits particles from the control centre and plays sound', keyboardBurst.count > 30 && Math.abs(keyboardBurst.cx - keyboardX) < 45 && Math.abs(keyboardBurst.cy - keyboardY) < 45 && playsAfterKeyboard === 3, JSON.stringify({ keyboardBurst, keyboardX, keyboardY, playsAfterKeyboard }));

  check('no errors during click particle checks', logsClean(logs), describeLogs(logs));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 390, height: 844 }, {
    colorScheme: 'light',
    isMobile: true,
    hasTouch: true,
  });
  await loadReady(page);
  await page.evaluate(() => {
    window.__clickPlays = [];
    HTMLMediaElement.prototype.play = function recordPlay() {
      window.__clickPlays.push(this.src);
      return Promise.resolve();
    };
  });
  const touchTarget = page.locator('.hero-actions [data-copy-email]');
  const box = await touchTarget.boundingBox();
  const tx = box.x + box.width / 2;
  const ty = box.y + box.height / 2;
  await page.touchscreen.tap(tx, ty);
  await page.waitForTimeout(45);
  const touch = await page.evaluate(() => {
    const canvas = document.querySelector('canvas.click-fx');
    const ctx = canvas.getContext('2d');
    const { data, width } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / innerWidth;
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (!data[i]) continue;
      const pixel = (i - 3) / 4;
      sumX += (pixel % width) / scale;
      sumY += Math.floor(pixel / width) / scale;
      count += 1;
    }
    return { count, cx: count ? sumX / count : null, cy: count ? sumY / count : null, plays: window.__clickPlays.length };
  });
  check('touch tap emits particles near the touch point and plays click.wav', touch.count > 30 && Math.abs(touch.cx - tx) < 45 && Math.abs(touch.cy - ty) < 45 && touch.plays === 1, JSON.stringify({ touch, tx, ty }));
  check('no errors during touch click particle checks', logsClean(logs), describeLogs(logs));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light', reducedMotion: 'reduce' });
  await loadReady(page);
  await page.evaluate(() => {
    window.__clickPlays = 0;
    HTMLMediaElement.prototype.play = function recordPlay() {
      window.__clickPlays += 1;
      return Promise.resolve();
    };
  });
  await page.locator('.hero-actions [data-copy-email]').click();
  await page.waitForTimeout(45);
  const reduced = await page.evaluate(() => {
    const canvas = document.querySelector('canvas.click-fx');
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let pixels = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) pixels += 1;
    return { pixels, plays: window.__clickPlays };
  });
  check('reduced motion skips particles while click.wav still plays', reduced.pixels === 0 && reduced.plays === 1, JSON.stringify(reduced));
  await page.locator('.hero-sub').click();
  await page.waitForTimeout(45);
  const reducedPlain = await page.evaluate(() => {
    const canvas = document.querySelector('canvas.click-fx');
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return { drawn: data.some((value, i) => i % 4 === 3 && value), plays: window.__clickPlays };
  });
  check('reduced motion also skips particles and keeps sound on non-interactive content', !reducedPlain.drawn && reducedPlain.plays === 2, JSON.stringify(reducedPlain));
  check('no errors during reduced-motion click effect checks', logsClean(logs), describeLogs(logs));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  await page.addInitScript(() => {
    window.Audio = undefined;
    window.__createdUrls = [];
    window.__revokedUrls = [];
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      window.__createdUrls.push(url);
      return url;
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => {
      window.__revokedUrls.push(url);
      revoke(url);
    };
  });
  await loadReady(page);
  const audioCleanup = await page.evaluate(() => ({
    created: window.__createdUrls.slice(),
    revoked: window.__revokedUrls.slice(),
  }));
  check('missing Audio API revokes the Blob URL after construction failure', audioCleanup.created.length === 1 && audioCleanup.revoked.length === 1 && audioCleanup.revoked[0] === audioCleanup.created[0], JSON.stringify(audioCleanup));
  await page.locator('.hero-actions [data-copy-email]').click();
  await page.waitForTimeout(60);
  const fallback = await page.evaluate(() => {
    const canvas = document.querySelector('canvas.click-fx');
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let pixels = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) pixels += 1;
    return { pixels };
  });
  check('missing Audio API still renders particles without page errors', fallback.pixels > 30 && logs.pageErrors.length === 0 && logs.consoleErrors.length === 0, JSON.stringify({ ...fallback, pageErrors: logs.pageErrors, consoleErrors: logs.consoleErrors }));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  await page.addInitScript(() => {
    window.__createdUrls = [];
    window.__revokedUrls = [];
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = create(blob);
      window.__createdUrls.push(url);
      return url;
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => {
      window.__revokedUrls.push(url);
      revoke(url);
    };
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.endsWith('/assets/audio/click.wav')) {
        return Promise.resolve(new Response('unavailable', { status: 503 }));
      }
      return realFetch(input, init);
    };
  });
  await loadReady(page);
  await page.evaluate(() => {
    window.__fallbackPlays = 0;
    HTMLMediaElement.prototype.play = function recordFallbackPlay() {
      window.__fallbackPlays += 1;
      return Promise.resolve();
    };
  });
  await page.locator('.hero-actions [data-copy-email]').click();
  await page.waitForTimeout(60);
  const failedFetch = await page.evaluate(() => {
    const canvas = document.querySelector('canvas.click-fx');
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let pixels = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) pixels += 1;
    return {
      created: window.__createdUrls.slice(),
      revoked: window.__revokedUrls.slice(),
      pixels,
      plays: window.__fallbackPlays,
    };
  });
  check('audio fetch failure creates no Blob URL and still renders particles', failedFetch.created.length === 0 && failedFetch.revoked.length === 0 && failedFetch.pixels > 30 && failedFetch.plays === 1 && logsClean(logs), JSON.stringify({ ...failedFetch, logs }));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  const audioLoaded = page.waitForResponse((response) => response.url().endsWith('/assets/audio/click.wav') && response.ok());
  await loadReady(page);
  await audioLoaded;
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    window.__audioPlays = [];
    window.__revokedUrls = [];
    HTMLMediaElement.prototype.play = function recordRestoredPlay() {
      window.__audioPlays.push(this.src);
      return Promise.resolve();
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url) => {
      window.__revokedUrls.push(url);
      revoke(url);
    };
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  });
  const persistedHide = await page.evaluate(() => ({ revoked: window.__revokedUrls.slice() }));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await page.locator('.hero-actions [data-copy-email]').click();
  await page.waitForTimeout(60);
  const restored = await page.evaluate(() => ({ plays: window.__audioPlays.slice(), revoked: window.__revokedUrls.slice() }));
  check('bfcache pagehide keeps the audio Blob URL and playback works after pageshow restoration', persistedHide.revoked.length === 0 && restored.revoked.length === 0 && restored.plays.length === 1 && restored.plays[0].startsWith('blob:'), JSON.stringify({ persistedHide, restored }));
  const cleanup = await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    return { revoked: window.__revokedUrls.slice() };
  });
  check('non-persisted pagehide eventually revokes the restored Blob URL', cleanup.revoked.length === 1 && cleanup.revoked[0] === restored.plays[0], JSON.stringify({ revoked: cleanup.revoked, played: restored.plays[0] }));
  check('no errors during missing-Audio and bfcache checks', logsClean(logs), describeLogs(logs));
  await context.close();
}

// Each burst reads the theme tokens once; counting that read counts bursts exactly.
async function recordEffects(page) {
  await page.evaluate(() => {
    const fx = { bursts: 0, plays: 0, points: [], inks: [], frame: -1 };
    window.__fx = fx;
    const computed = window.getComputedStyle;
    window.getComputedStyle = function countBurst(el, ...rest) {
      const style = computed.call(window, el, ...rest);
      if (el === document.documentElement) {
        fx.bursts += 1;
        fx.inks.push(style.getPropertyValue('--ink').trim());
      }
      return style;
    };
    HTMLMediaElement.prototype.play = function recordPlay() {
      fx.plays += 1;
      return Promise.resolve();
    };
    const proto = CanvasRenderingContext2D.prototype;
    const { clearRect, arc, translate } = proto;
    proto.clearRect = function nextFrame(...args) {
      fx.frame += 1;
      return clearRect.apply(this, args);
    };
    const record = (x, y) => {
      if (fx.frame === 0) fx.points.push([x, y]);
    };
    proto.arc = function recordArc(x, y, ...rest) {
      record(x, y);
      return arc.call(this, x, y, ...rest);
    };
    proto.translate = function recordSquare(x, y) {
      record(x, y);
      return translate.call(this, x, y);
    };
    // Keep the page in place when links to mail or other sites are exercised.
    window.addEventListener('click', (event) => {
      const link = event.target.closest?.('a[href]');
      if (link && !link.getAttribute('href').startsWith('#')) event.preventDefault();
    });
  });
}

async function effectsOf(page, action) {
  await page.evaluate(() => Object.assign(window.__fx, { bursts: 0, plays: 0, points: [], inks: [], frame: -1 }));
  await action();
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  return page.evaluate(() => {
    const { bursts, plays, points, inks } = window.__fx;
    const mean = (axis) => points.reduce((sum, point) => sum + point[axis], 0) / (points.length || 1);
    return { bursts, plays, drawn: points.length, x: Math.round(mean(0)), y: Math.round(mean(1)), inks };
  });
}

async function waitForIdleCanvas(page) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas.click-fx');
    return !canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value);
  }, null, { polling: 100 });
}

async function pointOf(page, selector, reveal = true) {
  if (reveal) await centerElement(page, selector);
  const box = await rectOf(page, selector);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), box };
}

const noEffect = (fx) => fx.bursts === 0 && fx.plays === 0;

// Pass `at` to also verify where the burst starts; that waits for earlier bursts to fade.
async function expectOne(page, name, action, at) {
  if (at) await waitForIdleCanvas(page);
  const fx = await effectsOf(page, action);
  const placed = !at || (fx.drawn === 18 && approx(fx.x, at.x, 12) && approx(fx.y, at.y, 12));
  check(`${name}: exactly one burst and one sound`, fx.bursts === 1 && fx.plays === 1 && placed, JSON.stringify({ fx, at }));
}

async function expectNone(page, name, action) {
  const fx = await effectsOf(page, action);
  check(`${name}: no burst or sound`, noEffect(fx), JSON.stringify(fx));
}

async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
}

const clickAt = (page, at) => () => page.mouse.click(at.x, at.y);
const pressKey = (page, key) => () => page.keyboard.press(key);

function canvasHost(page, at) {
  return page.evaluate(({ x, y }) => {
    const all = document.querySelectorAll('canvas');
    const canvas = all[0];
    const rect = canvas.getBoundingClientRect();
    const hit = document.elementFromPoint(x, y);
    // Hit-testing with pointer events forced on reveals whether anything is stacked above the canvas.
    canvas.style.pointerEvents = 'auto';
    const onTop = document.elementFromPoint(x, y) === canvas;
    canvas.style.pointerEvents = '';
    return {
      count: all.length,
      host: canvas.parentElement.id || canvas.parentElement.tagName,
      transparent: getComputedStyle(canvas).pointerEvents === 'none' && hit !== canvas,
      onTop,
      aligned: rect.left === 0 && rect.top === 0 && rect.width === innerWidth && rect.height === innerHeight,
    };
  }, at);
}
const hostedBy = (state, host) => state.count === 1 && state.host === host && state.transparent && state.onTop && state.aligned;

{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, {
    colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await loadReady(page);
  await recordEffects(page);

  await expectOne(page, 'empty page margin', clickAt(page, { x: 40, y: 300 }), { x: 40, y: 300 });
  const targets = [
    ['hero portrait', '.arch-center img'],
    ['icon nested in a button', '.hero-actions [data-copy-email] .icon-copy'],
    ['external link', '.hero-links a'],
    ['skill label', '.skill-list li'],
    ['project card text', '#card-agents .project-desc'],
    ['project image', '.project--flagship .project-media img'],
    ['heatmap cell', '.gh-day[data-date="2026-06-15"]'],
    ['textarea', '#compose-description'],
    ['compose button', '#compose-cta'],
    ['footer text', '.footer-row p'],
  ];
  for (const [name, selector] of targets) {
    const at = await pointOf(page, selector);
    await expectOne(page, name, clickAt(page, at), name === 'project image' ? at : undefined);
  }

  await page.evaluate(() => {
    window.__forwarded = [];
    document.addEventListener('click', (event) => {
      if (event.isTrusted) window.__forwarded.push(event.target.id || event.target.tagName);
    });
  });
  for (const id of ['topic-web', 'compose-description']) {
    const at = await pointOf(page, `label[for="${id}"]`);
    await page.evaluate(() => { window.__forwarded.length = 0; });
    await expectOne(page, `label for ${id}`, clickAt(page, at), at);
    const seen = await page.evaluate(() => window.__forwarded.slice());
    check(`label for ${id} still forwards its click to the control`, seen.length === 2 && seen[1] === id, JSON.stringify(seen));
    await expectOne(page, `immediate repeat click on label for ${id}`, clickAt(page, at));
  }
  let at = await pointOf(page, 'label[for="topic-apis"]');
  const rapid = await effectsOf(page, async () => {
    await page.mouse.click(at.x, at.y);
    await page.keyboard.press('ArrowRight');
  });
  check('keyboard radio change right after a label click is not suppressed', rapid.bursts === 2 && rapid.plays === 2, JSON.stringify(rapid));

  // Keyboard and accessibility activation.
  at = await pointOf(page, 'label[for="topic-linux"]');
  await page.focus('#topic-linux');
  await expectOne(page, 'Space on a radio (centred on its label)', pressKey(page, 'Space'), at);
  at = await pointOf(page, 'label[for="topic-research"]', false);
  await expectOne(page, 'arrow key in a radio group', pressKey(page, 'ArrowRight'), at);

  at = await pointOf(page, '#compose-cta');
  await page.focus('#compose-cta');
  await expectOne(page, 'Space on a button', pressKey(page, 'Space'), at);
  await pointOf(page, '#compose-description');
  await page.focus('#compose-description');
  await expectNone(page, 'typing Space and Enter in the textarea', async () => {
    await page.keyboard.type('hello world');
    await page.keyboard.press('Enter');
  });
  await expectNone(page, 'Tab', pressKey(page, 'Tab'));
  await page.focus('.github-link');
  await expectOne(page, 'Enter on a link', pressKey(page, 'Enter'));
  await expectNone(page, 'Space scrolling from a link', pressKey(page, 'Space'));
  await expectNone(page, 'scripted click', () => page.evaluate(() => document.querySelector('#compose-cta').click()));
  await expectOne(page, 'pointer click after intervening keydown stays deduplicated', async () => {
    await page.evaluate(() => {
      window.addEventListener('pointerup', () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
      }, { capture: true, once: true });
    });
    await page.mouse.click(40, 300);
  });

  await scrollInstant(page, 0);
  await page.focus('[data-notch-toggle]');
  await expectOne(page, 'Enter on the notch toggle', pressKey(page, 'Enter'));
  await page.waitForTimeout(500);
  at = await pointOf(page, '.notch-link', false);
  await expectOne(page, 'Enter on a notch link that hides itself', pressKey(page, 'Enter'), at);
  check('notch link still navigates', await page.evaluate(() => location.hash === '#projects'));
  await page.waitForTimeout(900);

  // Gestures that are not clicks.
  at = await pointOf(page, '#card-agents .project-desc');
  await expectNone(page, 'right click', () => page.mouse.click(at.x, at.y, { button: 'right' }));
  await expectNone(page, 'middle click', () => page.mouse.click(at.x, at.y, { button: 'middle' }));
  await expectNone(page, 'dragging to select text', () => drag(page, { x: at.box.x + 4, y: at.box.y + 10 }, { x: at.box.x + 160, y: at.box.y + 10 }));
  check('text selection still works', await page.evaluate(() => getSelection().toString().length > 3));
  await expectNone(page, 'shift-click extending a selection', async () => {
    await page.keyboard.down('Shift');
    await page.mouse.click(at.box.x + 220, at.box.y + 10);
    await page.keyboard.up('Shift');
  });
  await page.evaluate(() => getSelection().removeAllRanges());
  await expectNone(page, 'drag that returns to its start', async () => {
    await page.mouse.move(40, 300);
    await page.mouse.down();
    await page.mouse.move(90, 300, { steps: 3 });
    await page.mouse.move(40, 300, { steps: 3 });
    await page.mouse.up();
  });
  await expectNone(page, 'wheel scrolling', async () => {
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(300);
  });
  await expectNone(page, 'scrolling while the button is held', async () => {
    await page.mouse.move(40, 300);
    await page.mouse.down();
    await scrollInstant(page, (await page.evaluate(() => scrollY)) + 150);
    await page.mouse.up();
  });
  at = await pointOf(page, '.project--flagship .project-media img');
  await expectNone(page, 'dragging an image', () => drag(page, at, { x: at.x + 80, y: at.y }));
  at = await pointOf(page, '#compose-description');
  const grip = { x: at.box.right - 4, y: at.box.bottom - 4 };
  await expectNone(page, 'resizing the textarea', () => drag(page, grip, { x: grip.x, y: grip.y + 50 }));
  check('textarea resizing still works', (await rectOf(page, '#compose-description')).height > at.box.height + 20);

  // Stylus.
  const cdp = await context.newCDPSession(page);
  at = await pointOf(page, '#card-agents .project-desc');
  const pen = (type, x) => cdp.send('Input.dispatchMouseEvent', { type, x, y: at.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen' });
  await expectOne(page, 'stylus tap', async () => {
    await pen('mousePressed', at.x);
    await pen('mouseReleased', at.x);
  }, at);
  await expectNone(page, 'stylus drag', async () => {
    await pen('mousePressed', at.x);
    await pen('mouseMoved', at.x + 60);
    await pen('mouseReleased', at.x + 60);
  });
  await page.evaluate(() => getSelection().removeAllRanges());

  // Dialog layering across every way of closing.
  const opener = '[data-dialog-open="dialog-agents"]';
  at = await pointOf(page, opener);
  await expectOne(page, 'opening a dialog', clickAt(page, at));
  let host = await canvasHost(page, at);
  check('canvas moves above the dialog as it opens', hostedBy(host, 'dialog-agents'), JSON.stringify(host));
  await page.waitForTimeout(500);
  at = await pointOf(page, '#dialog-agents .demo-image', false);
  await expectOne(page, 'click inside an open dialog', clickAt(page, at), at);
  host = await canvasHost(page, at);
  check('canvas stays above dialog content and lets clicks through', hostedBy(host, 'dialog-agents') && await page.evaluate(() => document.getElementById('dialog-agents').open), JSON.stringify(host));

  at = await pointOf(page, '#dialog-agents [data-dialog-close]', false);
  await page.focus('#dialog-agents [data-dialog-close]');
  await expectOne(page, 'Enter on the dialog close button', pressKey(page, 'Enter'), at);
  host = await canvasHost(page, at);
  check('canvas returns to body after the close button', hostedBy(host, 'BODY'), JSON.stringify(host));

  await page.locator(opener).click();
  await expectOne(page, 'closing a dialog from its background', clickAt(page, { x: 24, y: 24 }));
  host = await canvasHost(page, { x: 24, y: 24 });
  check('canvas returns to body after a background close', hostedBy(host, 'BODY'), JSON.stringify(host));

  await page.focus(opener);
  await expectOne(page, 'opening a dialog with the keyboard', pressKey(page, 'Enter'));
  host = await canvasHost(page, at);
  check('canvas moves above a keyboard-opened dialog', hostedBy(host, 'dialog-agents'), JSON.stringify(host));
  await expectNone(page, 'Escape in a dialog', pressKey(page, 'Escape'));
  host = await canvasHost(page, at);
  check('canvas returns to body after Escape and focus returns to the opener', hostedBy(host, 'BODY') && await page.evaluate((sel) => document.activeElement.matches(sel), opener), JSON.stringify(host));

  // Dock.
  await scrollInstant(page, 1200);
  await page.evaluate(() => {
    window.__themePointerDown = null;
    window.addEventListener('pointerdown', (event) => {
      const control = event.target instanceof Element ? event.target.closest('[data-theme-toggle]') : null;
      if (!control) return;
      window.__themePointerDown = {
        tag: event.target.tagName.toLowerCase(),
        isButton: event.target === control,
        controlMatches: control === document.querySelector('.dock-utils [data-theme-toggle]'),
      };
    }, { capture: true, once: true });
  });
  const sunAt = await pointOf(page, '.dock-utils [data-theme-toggle] .tile-theme svg.icon-sun', false);
  const mouseToggleDark = await effectsOf(page, () => page.mouse.click(sunAt.x, sunAt.y));
  const pointerDown = await page.evaluate(() => window.__themePointerDown);
  const mouseDarkTheme = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
  check('nested theme-toggle pointer target is detected from its descendant', pointerDown && !pointerDown.isButton && pointerDown.controlMatches && mouseDarkTheme, JSON.stringify({ pointerDown, mouseDarkTheme }));
  check('nested mouse theme toggle uses post-toggle dark ink', mouseToggleDark.bursts === 1 && mouseToggleDark.plays === 1 && mouseToggleDark.inks.at(-1) === '#f5f5f7', JSON.stringify(mouseToggleDark));
  const moonAt = await pointOf(page, '.dock-utils [data-theme-toggle] .tile-theme svg.icon-moon', false);
  const mouseToggleLight = await effectsOf(page, () => page.mouse.click(moonAt.x, moonAt.y));
  const mouseLightTheme = await page.evaluate(() => document.documentElement.dataset.theme === 'light');
  check('nested mouse theme toggle back to light uses post-toggle light ink', mouseToggleLight.bursts === 1 && mouseToggleLight.plays === 1 && mouseToggleLight.inks.at(-1) === '#1d1d1f' && mouseLightTheme, JSON.stringify({ ...mouseToggleLight, mouseLightTheme }));
  await page.focus('.dock-utils [data-theme-toggle]');
  const keyboardToggleDark = await effectsOf(page, () => page.keyboard.press('Enter'));
  const keyboardDarkTheme = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
  check('keyboard theme toggle uses post-toggle dark ink', keyboardToggleDark.bursts === 1 && keyboardToggleDark.plays === 1 && keyboardToggleDark.inks.at(-1) === '#f5f5f7' && keyboardDarkTheme, JSON.stringify({ ...keyboardToggleDark, keyboardDarkTheme }));
  const keyboardToggleLight = await effectsOf(page, () => page.keyboard.press('Space'));
  const keyboardLightTheme = await page.evaluate(() => document.documentElement.dataset.theme === 'light');
  check('keyboard theme toggle back to light uses post-toggle light ink', keyboardToggleLight.bursts === 1 && keyboardToggleLight.plays === 1 && keyboardToggleLight.inks.at(-1) === '#1d1d1f' && keyboardLightTheme, JSON.stringify({ ...keyboardToggleLight, keyboardLightTheme }));

  // Audio failures.
  for (const [name, mode] of [['rejected', 'reject'], ['throwing', 'throw']]) {
    await page.evaluate((kind) => {
      HTMLMediaElement.prototype.play = () => {
        if (kind === 'throw') throw new Error('blocked');
        return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      };
    }, mode);
    await waitForIdleCanvas(page);
    const fx = await effectsOf(page, clickAt(page, { x: 40, y: 300 }));
    check(`${name} audio playback still renders particles`, fx.bursts === 1 && fx.drawn === 18, JSON.stringify(fx));
  }
  check('no errors during global click effect checks', logsClean(logs), describeLogs(logs));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 390, height: 844 }, { colorScheme: 'light', isMobile: true, hasTouch: true });
  await loadReady(page);
  await recordEffects(page);
  const tap = (at) => () => page.touchscreen.tap(at.x, at.y);
  const cdp = await context.newCDPSession(page);
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const swipe = async (x, y, dx, dy) => {
    await touch('touchStart', [x, y]);
    for (let i = 1; i <= 8; i += 1) await touch('touchMove', [x + (dx * i) / 8, y + (dy * i) / 8]);
    await touch('touchEnd');
    await page.waitForTimeout(600);
  };

  let at = await pointOf(page, '.arch-spot img', false);
  await expectOne(page, 'tap on a hero arch image', tap(at), at);
  for (const [name, selector] of [
    ['tap on a project card', '#card-agents .project-desc'],
    ['tap on a radio label', 'label[for="topic-web"]'],
    ['tap on the textarea label', '.compose-label'],
    ['tap on the textarea', '#compose-description'],
  ]) {
    await expectOne(page, name, tap(await pointOf(page, selector)));
  }
  await page.evaluate(() => document.activeElement.blur());
  await scrollInstant(page, 1000);
  await page.waitForTimeout(500);
  await expectOne(page, 'tap on the mobile dock', tap(await pointOf(page, '[data-mobile-dock] [data-theme-toggle]', false)));
  await expectOne(page, 'tap on the hero badge', tap(await pointOf(page, '.hero-badge')));
  await page.waitForTimeout(1200);

  at = await pointOf(page, '#skills-title');
  const before = await page.evaluate(() => scrollY);
  await expectNone(page, 'touch scrolling', () => swipe(at.x, at.y, 0, -200));
  check('touch scrolling still moves the page', (await page.evaluate(() => scrollY)) > before + 50);
  at = await pointOf(page, '[data-gh-weeks]');
  await expectNone(page, 'horizontal swipe on the heatmap', () => swipe(at.x + 100, at.y, -200, 0));
  check('heatmap still scrolls horizontally', await page.evaluate(() => document.querySelector('[data-gh-weeks]').scrollLeft > 0));

  at = await pointOf(page, '#skills-title');
  await expectNone(page, 'cancelled touch', async () => {
    await touch('touchStart', [at.x, at.y]);
    await touch('touchCancel');
  });
  await expectNone(page, 'two-finger touch', async () => {
    await touch('touchStart', [at.x - 40, at.y]);
    await touch('touchStart', [at.x - 40, at.y], [at.x + 40, at.y]);
    await touch('touchEnd');
    await page.waitForTimeout(400);
  });
  await expectNone(page, 'long press', async () => {
    await touch('touchStart', [at.x, at.y]);
    await page.waitForTimeout(800);
    await touch('touchEnd');
    await page.waitForTimeout(300);
  });
  await page.evaluate(() => getSelection().removeAllRanges());
  const rapidTaps = await effectsOf(page, async () => {
    await touch('touchStart', [at.x - 6, at.y]);
    await touch('touchEnd');
    await touch('touchStart', [at.x + 6, at.y]);
    await touch('touchEnd');
    await page.waitForTimeout(150);
  });
  check('two rapid nearby taps emit exactly two effects', rapidTaps.bursts === 2 && rapidTaps.plays === 2, JSON.stringify(rapidTaps));

  // Some mobile browsers send no click for taps on plain content.
  await page.evaluate(() => window.addEventListener('click', (event) => event.stopImmediatePropagation(), true));
  await expectOne(page, 'tap that produces no click event', tap(at));
  check('no errors during global touch effect checks', logsClean(logs), describeLogs(logs));
  await context.close();
}

{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(() => {
    window.addEventListener('keydown', (event) => event.stopImmediatePropagation(), true);
  });
  await loadReady(page);
  await recordEffects(page);
  const afterPointer = await effectsOf(page, async () => {
    await page.mouse.click(40, 300);
    await page.focus('#compose-cta');
    await page.keyboard.press('Enter');
  });
  check('keydown-less trusted click shortly after pointerup is not suppressed', afterPointer.bursts === 2 && afterPointer.plays === 2, JSON.stringify(afterPointer));
  check('no errors during keydown-less pointerup regression checks', logsClean(logs), describeLogs(logs));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 390, height: 844 }, { colorScheme: 'light', isMobile: true, hasTouch: true });
  await context.addInitScript(() => {
    window.addEventListener('keydown', (event) => event.stopImmediatePropagation(), true);
  });
  await loadReady(page);
  await recordEffects(page);
  const cdp = await context.newCDPSession(page);
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  await scrollInstant(page, 1000);
  await page.waitForTimeout(500);
  const toggleRect = await rectOf(page, '[data-mobile-dock] [data-theme-toggle]');
  const toggleAt = {
    x: Math.round(toggleRect.x + toggleRect.width / 2),
    y: Math.round(toggleRect.y + toggleRect.height / 2),
  };
  const cancelledThenTap = await effectsOf(page, async () => {
    await touch('touchStart', [toggleAt.x, toggleAt.y]);
    await touch('touchCancel');
    await page.waitForTimeout(50);
    await page.touchscreen.tap(toggleAt.x, toggleAt.y);
  });
  const darkAfterTap = await page.evaluate(() => document.documentElement.dataset.theme === 'dark');
  check('pointercancel does not suppress a subsequent pointer activation on the same control', cancelledThenTap.bursts === 1 && cancelledThenTap.plays === 1 && darkAfterTap, JSON.stringify({ ...cancelledThenTap, darkAfterTap }));
  const cancelledThenEnter = await effectsOf(page, async () => {
    await touch('touchStart', [toggleAt.x, toggleAt.y]);
    await touch('touchCancel');
    await page.focus('[data-mobile-dock] [data-theme-toggle]');
    await page.keyboard.press('Enter');
  });
  const lightAfterEnter = await page.evaluate(() => document.documentElement.dataset.theme === 'light');
  check('keydown-less trusted click after pointercancel is not suppressed', cancelledThenEnter.bursts === 1 && cancelledThenEnter.plays === 1 && lightAfterEnter, JSON.stringify({ ...cancelledThenEnter, lightAfterEnter }));
  const nearby = await page.evaluate(() => {
    const toggle = document.querySelector('[data-mobile-dock] [data-theme-toggle]');
    const rect = toggle.getBoundingClientRect();
    return {
      cancelX: Math.round(rect.left - 2),
      cancelY: Math.round(rect.top + rect.height / 2),
    };
  });
  const unrelated = await effectsOf(page, async () => {
    await touch('touchStart', [nearby.cancelX, nearby.cancelY]);
    await touch('touchCancel');
    await page.focus('[data-mobile-dock] .tile-github');
    await page.keyboard.press('Enter');
  });
  check('unrelated nearby trusted click after pointercancel is not suppressed', unrelated.bursts === 1 && unrelated.plays === 1, JSON.stringify(unrelated));
  check('no errors during pointercancel regression checks', logsClean(logs), describeLogs(logs));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light' });
  await loadReady(page);
  await recordEffects(page);
  const pixelCount = () => page.evaluate(() => {
    const canvas = document.querySelector('canvas.click-fx');
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) count += 1;
    return count;
  });
  await page.mouse.click(40, 300);
  await page.waitForTimeout(60);
  const activePixels = await pixelCount();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas.click-fx');
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return !data.some((value) => value);
  }, null, { polling: 50 });
  const clearedPixels = await pixelCount();
  check('dynamic reduced-motion change clears active particles', activePixels > 30 && clearedPixels === 0, JSON.stringify({ activePixels, clearedPixels }));
  const suppressed = await effectsOf(page, clickAt(page, { x: 40, y: 300 }));
  const suppressedPixels = await pixelCount();
  check('dynamic reduced motion suppresses particles while retaining sound', suppressed.bursts === 0 && suppressed.plays === 1 && suppressed.drawn === 0 && suppressedPixels === 0, JSON.stringify({ suppressed, suppressedPixels }));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const resumed = await effectsOf(page, clickAt(page, { x: 40, y: 300 }));
  const resumedPixels = await pixelCount();
  check('switching reduced motion back off restores particles', resumed.bursts === 1 && resumed.plays === 1 && resumed.drawn === 18 && resumedPixels > 30, JSON.stringify({ resumed, resumedPixels }));
  check('no errors during dynamic reduced-motion checks', logsClean(logs), describeLogs(logs));
  await context.close();
}

/* ================================================================== */
/* 8. Reduced motion                                                   */
/* ================================================================== */
group('reduced motion');
{
  const { context, page, logs } = await openPage({ width: 1440, height: 900 }, { colorScheme: 'light', reducedMotion: 'reduce' });
  await loadReady(page);
  const top = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    return {
      notch: r('.notch'),
      dockBar: r('.dock-bar'),
      heroIn: getComputedStyle(document.querySelector('.hero-in')).animationName,
      archBob: getComputedStyle(document.querySelector('.arch-spot img')).animationName,
      liveDot: getComputedStyle(document.querySelector('.live-dot'), '::after').animationName,
      rise: [...document.querySelectorAll('.rise')].map((el) => getComputedStyle(el).animationName),
      archSpotVisibility: getComputedStyle(document.querySelector('.arch-spot')).visibility,
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      docW: document.documentElement.scrollWidth,
    };
  });
  check('reduced motion disables entrance, bob, live-dot and scroll-reveal animations', top.heroIn === 'none' && top.archBob === 'none' && top.liveDot === 'none' && top.rise.every((name) => name === 'none'), JSON.stringify(top));
  check('notch keeps its centring transform under reduced motion', top.notch.w === 285 && approx(top.notch.x, 577.5), JSON.stringify(top.notch));
  check('collapsed dock stays centred under reduced motion', top.dockBar.w === 250 && approx(top.dockBar.x, 595), JSON.stringify(top.dockBar));
  check('hero icons still swap to dock tiles without motion', top.archSpotVisibility === 'hidden');
  check('smooth scrolling is disabled under reduced motion', top.scrollBehavior === 'auto', top.scrollBehavior);

  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(250);
  const bottom = await page.evaluate(() => {
    const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    return {
      notch: r('.notch'),
      dockBar: r('.dock-bar'),
      groups: [...document.querySelectorAll('.dock-group .dock-tile')].map((el) => { const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width)]; }),
      riseTranslate: getComputedStyle(document.querySelector('.rise')).translate,
      riseTransform: getComputedStyle(document.querySelector('.rise')).transform,
      riseOpacity: getComputedStyle(document.querySelector('.rise')).opacity,
    };
  });
  check('expanded dock and compact notch remain positioned under reduced motion', bottom.dockBar.w === 563 && approx(bottom.dockBar.x, 438.5) && bottom.notch.w === 224 && approx(bottom.notch.x, 608), JSON.stringify({ dock: bottom.dockBar, notch: bottom.notch }));
  check('dock tiles still reach expanded slots under reduced motion', JSON.stringify(bottom.groups) === JSON.stringify([[449, 831, 50], [509, 831, 50], [569, 831, 50], [629, 831, 50], [689, 831, 50]]), JSON.stringify(bottom.groups));
  check('scroll reveals do not transform content under reduced motion', bottom.riseTranslate === 'none' && bottom.riseTransform === 'none' && bottom.riseOpacity === '1', JSON.stringify(bottom));
  check('no errors under reduced motion', logsClean(logs), describeLogs(logs));
  await context.close();
}
{
  const { context, page, logs } = await openPage({ width: 390, height: 844 }, { colorScheme: 'light', isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await loadReady(page);
  await scrollInstant(page, 900);
  const state = await page.evaluate(() => {
    const el = document.querySelector('[data-mobile-dock]');
    const b = document.querySelector('.mobile-dock-bar').getBoundingClientRect();
    return { cls: el.className, transform: getComputedStyle(el).transform, bar: { x: b.x, w: b.width, h: b.height }, docW: document.documentElement.scrollWidth };
  });
  check('mobile dock keeps its centring transform under reduced motion', state.cls.includes('is-visible') && state.transform !== 'none' && approx(state.bar.x + state.bar.w / 2, 195, 0.6) && state.bar.w === 339, JSON.stringify(state));
  check('no errors under reduced-motion mobile', logsClean(logs), describeLogs(logs));
  await context.close();
}

/* ================================================================== */
await browser.close();

const failures = results.filter((result) => !result.ok);
const groups = [...new Set(results.map((result) => result.group))];
console.log('');
for (const name of groups) {
  const rows = results.filter((result) => result.group === name);
  const failed = rows.filter((row) => !row.ok);
  console.log(`${failed.length ? 'FAIL' : 'PASS'}  ${name}: ${rows.length - failed.length}/${rows.length}`);
}
if (failures.length) {
  console.log('\nFailures:');
  for (const row of failures) {
    console.log(`  [${row.group}] ${row.name}${row.detail ? `\n      ${row.detail}` : ''}`);
  }
}
console.log(`\n${failures.length ? 'FAILED' : 'OK'}: ${results.length - failures.length}/${results.length} browser checks passed.`);
if (failures.length) process.exitCode = 1;
