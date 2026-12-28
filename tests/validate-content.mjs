#!/usr/bin/env node
/*
 * Static content and asset validation for the portfolio.
 * No browser or third-party package is required.
 */
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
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

function read(path) {
  return readFileSync(resolve(ROOT, path), 'utf8');
}

function exists(path) {
  return existsSync(resolve(ROOT, path));
}

function decodeEntities(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '));
}

function normalize(value) {
  return value.replace(/\s+/g, ' ').trim();
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return match ? decodeEntities(match[1]) : null;
}

function allTags(html, name) {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((match) => match[0]);
}

const html = read('index.html');

/* ------------------------------------------------------------------ */
group('document metadata');
check('doctype html', /^<!doctype html>/i.test(html));
check('html lang=en', /<html\b[^>]*\blang="en"/i.test(html));
check('viewport meta present', /<meta\b[^>]*name="viewport"[^>]*content="width=device-width, initial-scale=1[^"]*"/i.test(html));
check('charset utf-8', /<meta\b[^>]*charset="utf-8"/i.test(html));
check('title names Selneker Dino', /<title>Selneker Dino — AI Agent Orchestration &amp; AI-Assisted Development<\/title>/.test(html));
const description = attr(allTags(html, 'meta').find((tag) => attr(tag, 'name') === 'description') || '', 'content');
check('meta description present and original', Boolean(description) && description.includes('Selneker Dino is a self-taught developer'), description);

/* ------------------------------------------------------------------ */
group('structure and semantics');
const bodyHtml = html.slice(html.indexOf('<body>'), html.indexOf('</body>'));
const topLevelOrder = [
  ['skip link', /<body>\s*<a class="skip-link"/],
  ['notch nav', /<nav class="notch"/],
  ['hero header', /<header class="hero /],
  ['skills section', /<section class="skills /],
  ['projects section', /<section class="projects /],
  ['github section', /<section class="github /],
  ['contact section', /<section class="hire /],
  ['footer', /<footer class="footer /],
  ['dock nav', /<nav class="dock"/],
];
let lastIndex = -1;
for (const [label, pattern] of topLevelOrder) {
  const match = bodyHtml.match(pattern);
  check(`order: ${label}`, Boolean(match) && match.index > lastIndex, 'out of order or missing');
  if (match) lastIndex = match.index;
}
check('single main landmark', (bodyHtml.match(/<main\b/g) || []).length === 1);
check('single h1', (html.match(/<h1\b/gi) || []).length === 1);

const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((match) => ({
  level: Number(match[1]),
  text: normalize(stripTags(match[2])),
}));
check('heading hierarchy never skips a level', headings.every((heading, index) => index === 0 || heading.level <= headings[index - 1].level + 1), JSON.stringify(headings));
check('first heading is h1', headings[0]?.level === 1);
const h2Texts = headings.filter((heading) => heading.level === 2).map((heading) => heading.text);
for (const expected of ['Engineering & Technical Skills', 'Things I’ve built', 'My GitHub activity', 'Let’s make something']) {
  check(`h2 present: ${expected}`, h2Texts.includes(expected), h2Texts.join(' | '));
}

const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
check('all ids unique', duplicateIds.length === 0, duplicateIds.join(', '));
const idSet = new Set(ids);

const references = [];
for (const match of html.matchAll(/\b(?:for|aria-labelledby|aria-describedby|aria-controls)="([^"]+)"/g)) {
  for (const ref of match[1].split(/\s+/)) references.push(ref);
}
const missingRefs = [...new Set(references.filter((ref) => ref && !idSet.has(ref)))];
check('label/aria id references resolve', missingRefs.length === 0, missingRefs.join(', '));

const hashLinks = [...html.matchAll(/<a\b[^>]*\bhref="#([^"]+)"/g)].map((match) => match[1]);
const missingAnchors = [...new Set(hashLinks.filter((target) => !idSet.has(target)))];
check('internal anchor links resolve', missingAnchors.length === 0, missingAnchors.join(', '));

const symbolIds = new Set([...html.matchAll(/<symbol\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1]));
const useRefs = [...html.matchAll(/<use\b[^>]*\bhref="#([^"]+)"/g)].map((match) => match[1]);
const missingSymbols = [...new Set(useRefs.filter((ref) => !symbolIds.has(ref)))];
check('SVG use references resolve to symbols', missingSymbols.length === 0, missingSymbols.join(', '));

/* ------------------------------------------------------------------ */
group('approved copy and identity');
const text = normalize(stripTags(bodyHtml.replace(/<script[\s\S]*?<\/script>/gi, ' ')));
const requiredCopy = [
  'I’m Selneker. I build with AI agents.',
  'Web development, automation & technical research.',
  'Email me',
  'Copy email',
  'Things I’ve built',
  'Staoky',
  'Fondeo',
  'Multi-platform Microtask Automation',
  'Web Scraping & Automation',
  'AI-Assisted Security Review',
  'Gaming top-ups and digital products, built end to end.',
  'B2B tools for gaming top-up resellers.',
  'omniFlow-cli',
  'Multi-platform microtask automation system in architecture and design development. Initial repository setup.',
  'Engineering & Technical Skills',
  'Tell me about your project',
  'Compose your email',
  'Web scraping and browser automation with Python.',
  'AI-assisted code review and security hardening.',
  'Pick a focus and a topic.',
  'Let’s make something',
  'Open to freelance work, technical collaborations, and professional opportunities.',
  'Start an email',
  'Freelance work',
  'Collaboration',
  'Opportunity',
  'AI agents',
  'AI-assisted dev',
  'Web development',
  'APIs & backend',
  'E-commerce / SaaS',
  'Scraping & automation',
  'Security review',
  'Python & data',
  'Linux tooling',
  'Technical research',
  'Collaboration & opportunities',
  'selneker@fondeo.store',
  'My GitHub activity',
];
for (const copy of requiredCopy) {
  check(`copy present: ${copy.slice(0, 58)}`, text.includes(copy), 'missing from visible text');
}

const words = (value) => normalize(decodeEntities(value.replace(/<[^>]*>/g, ' '))).split(/\s+/).filter(Boolean).length;
const heroSub = (html.match(/<p class="hero-sub[^"]*"[^>]*>([\s\S]*?)<\/p>/) || ['', ''])[1];
check('hero subtitle is one short sentence', words(heroSub) <= 10 && (heroSub.match(/[.!?]/g) || []).length === 1, `${words(heroSub)} words: ${heroSub}`);
const projectDescs = [...html.matchAll(/<p class="project-desc"[^>]*>([\s\S]*?)<\/p>/g)].map((match) => normalize(decodeEntities(match[1])));
check('five project/capability descriptions', projectDescs.length === 5, String(projectDescs.length));
check('project and capability descriptions stay within 15 words', projectDescs.every((desc) => words(desc) >= 4 && words(desc) <= 15), JSON.stringify(projectDescs.map((desc) => [words(desc), desc])));
const dialogDescs = [...html.matchAll(/<p id="dialog-[a-z]+-desc">([\s\S]*?)<\/p>/g)].map((match) => normalize(decodeEntities(match[1])));
check('three dialog descriptions', dialogDescs.length === 3, String(dialogDescs.length));
check('dialog descriptions stay within 15 words', dialogDescs.every((desc) => words(desc) <= 15), JSON.stringify(dialogDescs));
check('old long capability titles removed', !html.includes('Web Scraping &amp; Browser Automation') && !html.includes('AI-Assisted Code &amp; Security Review') && !html.includes('Web Scraping & Browser Automation') && !html.includes('AI-Assisted Code & Security Review'));
const h1Html = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || ['', ''])[1];
const h1Lines = [...h1Html.matchAll(/<span class="hero-line">([\s\S]*?)<\/span>/g)].map((match) => normalize(decodeEntities(match[1])));
check('hero heading keeps the two-line concise form', JSON.stringify(h1Lines) === JSON.stringify(['I’m Selneker.', 'I build with AI agents.']), JSON.stringify(h1Lines));

const referenceIdentity = ['aditya', 'jaiswal', 'appthetics', 'notchowl', 'letterbox', 'piqtra', 'wakebee', 'adityaships'];
const lowerHtml = html.toLowerCase();
for (const term of referenceIdentity) {
  check(`no reference identity: ${term}`, !lowerHtml.includes(term));
}

const forbiddenLinks = ['linkedin.com', 'twitter.com', 'x.com', 'instagram.com', 'tiktok.com', 'youtube.com', 'cal.com', 'calendly.com'];
for (const host of forbiddenLinks) {
  check(`no unapproved profile/booking host: ${host}`, !lowerHtml.includes(host));
}

const unverifiedClaims = [
  [/\b\d+\+?\s+years?\b/i, 'years of experience claim'],
  [/\byears?\s+of\s+experience\b/i, 'years of experience claim'],
  [/\bcertified\b/i, 'certification claim'],
  [/\bcertifications?\b/i, 'certification claim'],
  [/\bpenetration[- ]test/i, 'penetration-testing claim'],
  [/\bpentest/i, 'penetration-testing claim'],
  [/\btestimonials?\b/i, 'testimonial'],
  [/\bfollowers\b/i, 'follower count'],
  [/\brevenue\b/i, 'revenue claim'],
  [/\bclients?\b/i, 'client claim'],
  [/\bbook (?:a )?(?:call|meeting)\b/i, 'booking flow'],
  [/\bcalendly\b/i, 'booking flow'],
  [/\bresponse time\b/i, 'response-time promise'],
  [/\b\d+%\b/, 'percentage metric'],
  [/\$\s?\d/, 'money amount'],
];
for (const [pattern, label] of unverifiedClaims) {
  check(`no unverified claim: ${label}`, !pattern.test(text), (text.match(pattern) || [''])[0]);
}

check('no video elements', !/<video\b/i.test(html));
check('no iframes', !/<iframe\b/i.test(html));
check('no inline event-handler attributes', !/\son[a-z]+\s*=\s*"/i.test(html));
check('no javascript: URLs', !/javascript:/i.test(html));

/* ------------------------------------------------------------------ */
group('engineering & technical skills');
const skillsHtml = (html.match(/<section class="skills[\s\S]*?<\/section>/) || [''])[0];
const skillRows = [...skillsHtml.matchAll(/<h3 class="skill-category"[^>]*>([\s\S]*?)<\/h3>\s*<ul class="skill-list"[^>]*>([\s\S]*?)<\/ul>/g)]
  .map((match) => ({
    category: normalize(decodeEntities(match[1])),
    items: [...match[2].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((item) => normalize(decodeEntities(item[1]))),
  }));
const expectedSkills = [
  ['Frontend', ['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Next.js']],
  ['Backend & APIs', ['Rust', 'Python', 'Hono', 'REST APIs']],
  ['Databases', ['PostgreSQL', 'Neon', 'SQL']],
  ['AI & Orchestration', ['AI Agents', 'LLM Integration', 'Context Engineering']],
  ['Automation', ['Playwright', 'Firecrawl']],
  ['Infrastructure & DevOps', ['Linux', 'Fedora', 'Git', 'GitHub', 'Cloudflare', 'Render']],
];
check('skills section follows the hero and precedes projects', html.indexOf('<section class="skills') > html.indexOf('</header>') && html.indexOf('<section class="skills') < html.indexOf('<section class="projects'));
check('six skill categories rendered', skillRows.length === 6, JSON.stringify(skillRows));
for (const [category, expectedItems] of expectedSkills) {
  const row = skillRows.find((item) => item.category === category);
  check(`skill category: ${category}`, Boolean(row) && JSON.stringify(row.items) === JSON.stringify(expectedItems), JSON.stringify(row));
}
check('skills section has no explanatory paragraphs, filters or proficiency levels', !/<p\b/i.test(skillsHtml) && !/<(?:button|input|select|option)\b/i.test(skillsHtml) && !/\b(beginner|intermediate|advanced|expert|proficiency)\b/i.test(skillsHtml));
check('old footer Toolkit block removed', !html.includes('footer-toolkit') && !html.includes('toolkit-list') && !html.includes('toolkit-label') && !/>Toolkit</.test(html));

/* ------------------------------------------------------------------ */
group('omniFlow-cli project presentation');
const agentsCardHtml = (html.match(/<article\b[^>]*id="card-agents"[\s\S]*?<\/article>/) || [''])[0];
const agentsDialogHtml = (html.match(/<dialog\b[^>]*id="dialog-agents"[\s\S]*?<\/dialog>/) || [''])[0];
check('Microtask Automation card names omniFlow-cli', agentsCardHtml.includes('Multi-platform Microtask Automation') && agentsCardHtml.includes('omniFlow-cli') && agentsCardHtml.includes('assets/img/icons/orchestration.svg'));
check('omniFlow card uses project chip and design-phase copy', agentsCardHtml.includes('<span class="chip">Project</span>') && agentsCardHtml.includes('Multi-platform microtask automation system in architecture and design development. Initial repository setup.'));
check('omniFlow card and dialog use the architecture diagram and accurate alt text', agentsCardHtml.includes('src="assets/img/omniflow-architecture.svg"') && agentsDialogHtml.includes('src="assets/img/omniflow-architecture.svg"') && agentsCardHtml.includes('Phase 1 architecture design only') && agentsDialogHtml.includes('Phase 1 architecture design only'));
check('omniFlow dialog copy is grounded in architecture design', agentsDialogHtml.includes('omniFlow-cli — multi-platform microtask automation system in architecture and design development.') && agentsDialogHtml.includes('Android Kotlin app and Rust core via UniFFI') && agentsDialogHtml.includes('Architecture and design phase: design only'));
check('old promotional AI agent copy and workflow asset removed', !html.includes('AI agents working together to build digital products.') && !html.includes('Brief, research, and planning') && !html.includes('Implementation and code review') && !html.includes('Brief, Research, Plan, Implement, Review, and Harden') && !html.includes('capability-agents-1024.webp') && !html.includes('orchestration infrastructure'));

/* ------------------------------------------------------------------ */
group('contact composer controls');
const radioInputs = allTags(html, 'input');
const inquiryInputs = radioInputs.filter((tag) => attr(tag, 'name') === 'inquiry');
const topicInputs = radioInputs.filter((tag) => attr(tag, 'name') === 'topic');
check('three inquiry radios', inquiryInputs.length === 3, String(inquiryInputs.length));
check('one inquiry checked by default', inquiryInputs.filter((tag) => /\bchecked\b/.test(tag)).length === 1);
check('inquiry values', JSON.stringify(inquiryInputs.map((tag) => attr(tag, 'value'))) === JSON.stringify(['Freelance work', 'Collaboration', 'Opportunity']), inquiryInputs.map((tag) => attr(tag, 'value')).join(' | '));
check('ten topic radios', topicInputs.length === 10, String(topicInputs.length));
check('one topic checked by default', topicInputs.filter((tag) => /\bchecked\b/.test(tag)).length === 1);
const topicValues = topicInputs.map((tag) => attr(tag, 'value'));
check('topic values unique', new Set(topicValues).size === 10);
const labelsFor = new Set([...html.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)].map((match) => match[1]));
const unlabeled = [...inquiryInputs, ...topicInputs].filter((tag) => !labelsFor.has(attr(tag, 'id')));
check('every composer radio has a label', unlabeled.length === 0, unlabeled.map((tag) => attr(tag, 'id')).join(', '));
const ctaTag = allTags(html, 'button').find((tag) => attr(tag, 'id') === 'compose-cta');
const ctaHtml = (html.match(/<button\b[^>]*id="compose-cta"[^>]*>[\s\S]*?<\/button>/) || [''])[0];
check('composer CTA is a button without a mailto href', Boolean(ctaTag) && attr(ctaTag, 'type') === 'button' && attr(ctaTag, 'href') === null && normalize(stripTags(ctaHtml.replace(/<svg[\s\S]*?<\/svg>/i, ' '))) === 'Compose your email', ctaHtml);
const textareaTag = allTags(html, 'textarea').find((tag) => attr(tag, 'id') === 'compose-description');
check('composer has project description textarea', Boolean(textareaTag) && attr(textareaTag, 'name') === 'project-description' && attr(textareaTag, 'placeholder') === 'Briefly describe what you have in mind...' && attr(textareaTag, 'maxlength') === '1200' && /\brows="4"/.test(textareaTag), textareaTag || 'missing textarea');
check('project description textarea has a visible accessible label', /<label\b[^>]*for="compose-description"[^>]*>Tell me about your project<\/label>/.test(html));
check('project description textarea is described by the truncation warning', Boolean(textareaTag) && attr(textareaTag, 'aria-describedby') === 'compose-warning');
check('composer has an accessible hidden truncation warning', /<p class="compose-warning" id="compose-warning" role="status" aria-live="polite" hidden><\/p>/.test(html));
check('old Email about AI agents CTA removed', !html.includes('Email about AI agents') && !html.includes('data-compose-label'));

/* ------------------------------------------------------------------ */
group('links and contact');
const anchorTags = allTags(html, 'a');
const externalHosts = new Set();
const mailtoAddresses = new Set();
for (const tag of anchorTags) {
  const href = attr(tag, 'href') || '';
  if (href.startsWith('http://') || href.startsWith('https://')) {
    const url = new URL(href);
    externalHosts.add(url.host);
    if (attr(tag, 'target') === '_blank') {
      const rel = (attr(tag, 'rel') || '').split(/\s+/);
      check(`target=_blank has noopener: ${url.host}${url.pathname}`, rel.includes('noopener') && rel.includes('noreferrer'), attr(tag, 'rel') || 'no rel');
    }
  }
  if (href.startsWith('mailto:')) mailtoAddresses.add(href.slice(7).split('?')[0]);
}
const allowedHosts = new Set(['github.com', 'staoky.fondeo.store', 'fondeo.store']);
check('external hosts are only verified profiles/projects', [...externalHosts].every((host) => allowedHosts.has(host)), [...externalHosts].join(', '));
const emailsInHtml = new Set([...html.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map((match) => match[0]));
check('only approved email address appears', [...emailsInHtml].every((email) => email === 'selneker@fondeo.store') && mailtoAddresses.size === 1 && mailtoAddresses.has('selneker@fondeo.store'), [...emailsInHtml].join(', '));
const githubLinks = anchorTags.map((tag) => attr(tag, 'href')).filter((href) => href && href.includes('github.com'));
check('GitHub links point to selneker only', githubLinks.every((href) => href === 'https://github.com/selneker'), githubLinks.join(', '));
check('GitHub profile is linked', githubLinks.length > 0);
check('Staoky public URL linked', anchorTags.some((tag) => attr(tag, 'href') === 'https://staoky.fondeo.store/'));
check('Fondeo public URL linked', anchorTags.some((tag) => attr(tag, 'href') === 'https://fondeo.store/'));

/* ------------------------------------------------------------------ */
group('images, media and assets');
const imgTags = allTags(html, 'img');
check('images present', imgTags.length > 0, String(imgTags.length));
const badImages = [];
const lazyRequired = [
  'assets/img/staoky-flagship-2112.webp',
  'assets/img/fondeo-card-1024.webp',
  'assets/img/omniflow-architecture.svg',
  'assets/img/capability-automation-1024.webp',
  'assets/img/capability-security-1024.webp',
];
for (const tag of imgTags) {
  const src = attr(tag, 'src') || '';
  const width = Number(attr(tag, 'width'));
  const height = Number(attr(tag, 'height'));
  const alt = attr(tag, 'alt');
  if (!src || !(width > 0) || !(height > 0) || alt === null) badImages.push(src);
  if (lazyRequired.includes(src) && attr(tag, 'loading') !== 'lazy') badImages.push(`${src} (not lazy)`);
  if (!exists(src)) badImages.push(`${src} (missing file)`);
}
check('every img has width, height, alt, local file, and below-fold media lazy-loads', badImages.length === 0, badImages.join(', '));
check('all five project media images are lazy', lazyRequired.every((src) => imgTags.some((tag) => attr(tag, 'src') === src)));
check('real profile photo installed at portfolio root', exists('profile-photo.webp') && statSync(resolve(ROOT, 'profile-photo.webp')).size > 1000);
check('real profile photo used for nav avatar and hero portrait', (html.match(/src="profile-photo\.webp"/g) || []).length === 2);
check('profile photo markup keeps square 640x640 dimensions', (html.match(/src="profile-photo\.webp"[^>]*width="640" height="640"|width="640" height="640"[^>]*src="profile-photo\.webp"/g) || []).length === 2);
check('source portrait kept alongside optimised webp', exists('assets/img/pdp.jpeg'));
check('temporary monogram is no longer referenced in HTML or notch script', !html.includes('sd-monogram') && !read('assets/js/notch.js').includes('sd-monogram'));

const localAssetRefs = new Set();
for (const match of html.matchAll(/\b(?:src|href)="([^"#][^"]*)"/g)) {
  const value = match[1];
  if (/^(?:https?:|mailto:|data:)/.test(value)) continue;
  localAssetRefs.add(value);
}
const missingAssets = [...localAssetRefs].filter((value) => !exists(value.split(/[?#]/)[0]));
check('all local HTML asset references exist', missingAssets.length === 0, missingAssets.join(', '));

const cssFiles = ['assets/css/tokens.css', 'assets/css/base.css', 'assets/css/layout.css', 'assets/css/components.css', 'assets/css/motion.css'];
let missingCssAssets = [];
for (const cssFile of cssFiles) {
  const css = read(cssFile);
  check(`stylesheet exists: ${cssFile}`, exists(cssFile));
  check(`no external @import in ${cssFile}`, !/@import/i.test(css));
  for (const match of css.matchAll(/url\((["']?)([^"')]+)\1\)/g)) {
    const target = match[2];
    if (/^(?:data:|https?:)/.test(target)) {
      missingCssAssets.push(`${cssFile}: external URL ${target}`);
      continue;
    }
    const resolved = resolve(ROOT, dirname(cssFile), target.split(/[?#]/)[0]);
    if (!existsSync(resolved)) missingCssAssets.push(`${cssFile}: ${target}`);
  }
}
check('all CSS url() assets resolve locally', missingCssAssets.length === 0, missingCssAssets.join(', '));
check('self-hosted font file exists', exists('assets/fonts/nunito-variable-latin.woff2'));
check('no external font origin', !/fonts\.(googleapis|gstatic)\.com/i.test(html + cssFiles.map(read).join('\n')));

const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
const externalScripts = scripts.filter((match) => /src=/.test(match[1]) && /^(?:https?:)?\/\//i.test(attr(`<script ${match[1]}>`, 'src') || ''));
check('no external scripts', externalScripts.length === 0);
const srcScripts = scripts.filter((match) => /\bsrc="/.test(match[1]));
check('single module entry script', srcScripts.length === 1 && attr(`<script ${srcScripts[0][1]}>`, 'src') === 'assets/js/main.js' && attr(`<script ${srcScripts[0][1]}>`, 'type') === 'module');

const jsFiles = ['theme', 'notch', 'dock', 'dialog', 'copy', 'contact', 'github', 'click-effect', 'main'].map((name) => `assets/js/${name}.js`);
for (const jsFile of jsFiles) check(`script exists: ${jsFile}`, exists(jsFile));
let missingImports = [];
for (const jsFile of jsFiles) {
  const js = read(jsFile);
  for (const match of js.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    const resolved = resolve(ROOT, dirname(jsFile), match[1]);
    if (!existsSync(resolved)) missingImports.push(`${jsFile}: ${match[1]}`);
  }
}
check('all ES module imports resolve', missingImports.length === 0, missingImports.join(', '));
const mainJs = read('assets/js/main.js');
for (const moduleName of ['theme', 'notch', 'dock', 'dialog', 'copy', 'contact', 'github', 'click-effect']) {
  check(`main.js wires ${moduleName}.js`, mainJs.includes(`./${moduleName}.js`));
}
check('main.js initializes every module', ['initTheme', 'initNotch', 'initDock', 'initDialogs', 'initCopyEmail', 'initContact', 'initGithub', 'initClickEffect'].every((fn) => mainJs.includes(`${fn}()`)));
const clickAudioPath = resolve(ROOT, 'assets/audio/click.wav');
const clickAudioHash = exists('assets/audio/click.wav')
  ? createHash('sha256').update(readFileSync(clickAudioPath)).digest('hex')
  : '';
check('click effect audio matches the supplied mixkit original', clickAudioHash === 'd30ea323e13539d10bc054ed7c971078433314878ea5711a55d0aef63619552f' && statSync(clickAudioPath).size === 54050, clickAudioHash);
const clickEffectJs = read('assets/js/click-effect.js');
check('click effect uses canvas, requestAnimationFrame, reduced motion and click.wav', clickEffectJs.includes("getContext('2d'") && clickEffectJs.includes('requestAnimationFrame') && clickEffectJs.includes('prefers-reduced-motion') && clickEffectJs.includes('../audio/click.wav'));
check('click effect guards unavailable audio and preserves bfcache resources', clickEffectJs.includes("typeof Audio !== 'function'") && clickEffectJs.includes('event.persisted'));

/* ------------------------------------------------------------------ */
group('GitHub snapshot');
let data = null;
try {
  data = JSON.parse(read('assets/data/contributions.json'));
} catch (error) {
  check('contributions.json parses', false, error.message);
}
if (data) {
  check('snapshot username is selneker', data.username === 'selneker');
  check('snapshot weekCount 53', data.weekCount === 53, data.weekCount);
  check('snapshot has 370 days', Array.isArray(data.days) && data.days.length === 370, data.days?.length);
  check('snapshot dated 25 Dec 2026', data.asOf === '2026-12-25' && data.days.at(-1)?.date === '2026-12-25' && data.days[0]?.date === '2025-12-21');
  const firstDay = new Date(`${data.days[0].date}T00:00:00Z`).getUTCDay();
  check('snapshot starts on Sunday', firstDay === 0);
  let consecutive = true;
  let total = 0;
  let activeDays = 0;
  let longest = 0;
  let current = 0;
  const validShape = data.days.every((day, index) => {
    if (index > 0) {
      const previous = Date.parse(`${data.days[index - 1].date}T00:00:00Z`);
      const now = Date.parse(`${day.date}T00:00:00Z`);
      if (now - previous !== 86_400_000) consecutive = false;
    }
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(day.date)
      && Number.isInteger(day.count) && day.count >= 0
      && Number.isInteger(day.level) && day.level >= 0 && day.level <= 4
      && (day.count === 0) === (day.level === 0);
    total += day.count;
    if (day.count > 0) {
      activeDays += 1;
      current += 1;
      if (current > longest) longest = current;
    } else {
      current = 0;
    }
    return ok;
  });
  check('snapshot days are valid and contiguous', consecutive && validShape);
  check('snapshot totals are internally consistent', data.total === total && data.total === 349, `${data.total} vs ${total}`);
  check('snapshot active days match', data.activeDays === activeDays && data.activeDays === 42, `${data.activeDays} vs ${activeDays}`);
  check('snapshot longest streak matches', data.longestStreak === longest && data.longestStreak === 7, `${data.longestStreak} vs ${longest}`);
  check('snapshot current streak matches', data.currentStreak === current && data.currentStreak === 0, `${data.currentStreak} vs ${current}`);
  check('snapshot has source metadata', typeof data.source === 'string' && data.source.length > 0 && typeof data.fetchedAt === 'string' && !Number.isNaN(Date.parse(data.fetchedAt)));
  check('static HTML matches snapshot totals', html.includes('data-gh-total>349 contributions in the last year<') && html.includes('data-gh-active>42<') && html.includes('data-gh-longest>7<') && html.includes('Data updated 25 Dec 2026'));
  const levelCounts = [0, 0, 0, 0, 0];
  data.days.forEach((day) => { levelCounts[day.level] += 1; });
  check('all five heatmap levels appear in the snapshot', levelCounts.every((count) => count > 0), levelCounts.join(', '));
}
check('safe refresh script exists', exists('scripts/fetch-github.mjs') && read('scripts/fetch-github.mjs').includes("import.meta.url"));
check('refresh script validates before atomic write and never clears the snapshot on failure', (() => {
  const script = read('scripts/fetch-github.mjs');
  const fetchIndex = script.indexOf('await fetch(SOURCE');
  const validateIndex = script.indexOf('const days = parseCalendar(html)');
  const writeIndex = script.indexOf('await writeFile(temporary');
  const renameIndex = script.indexOf('await rename(temporary, OUT)');
  return fetchIndex > -1 && validateIndex > fetchIndex && writeIndex > validateIndex && renameIndex > writeIndex
    && !script.includes("writeFile(OUT") && script.includes('throw new Error');
})());
check('no accidental secret or environment files in project', !readdirSync(ROOT).some((name) => /^\.env/i.test(name)));

/* ------------------------------------------------------------------ */
const failures = results.filter((result) => !result.ok);
const groups = [...new Set(results.map((result) => result.group))];
for (const name of groups) {
  const rows = results.filter((result) => result.group === name);
  const failed = rows.filter((row) => !row.ok);
  console.log(`${failed.length ? 'FAIL' : 'PASS'}  ${name}: ${rows.length - failed.length}/${rows.length}`);
  failed.forEach((row) => console.log(`      - ${row.name}${row.detail ? ` [${row.detail}]` : ''}`));
}
console.log(`\n${failures.length ? 'FAILED' : 'OK'}: ${results.length - failures.length}/${results.length} static checks passed.`);
if (failures.length) process.exitCode = 1;
