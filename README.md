# Selneker Dino — Portfolio

Original, zero-build static portfolio for **Selneker Dino**, a developer building with AI agents across web development, automation, and technical research.

The page is plain HTML, modern CSS, and vanilla ES modules. There is no framework, bundler, package manager, analytics, cookie banner, or runtime dependency. Everything it needs to render — including the Nunito variable font, the real portrait, project captures, and GitHub contribution snapshot — is served from this folder.

![Desktop hero, light theme](docs/screenshots/desktop-light-hero.png)

## Run locally

From this directory:

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173/`. A local HTTP server is required so ES modules and `fetch()` work; opening `index.html` via `file://` is not supported.

## What is implemented

- **Fixed notch** (desktop ≥ 768 px) that tracks the section at the 40% viewport focus line and reports context such as `Staoky · Flagship`, `Fondeo · B2B SaaS`, `AI Agents`, `GitHub Activity`, or `Open for work`. It expands into a menu with **Projects**, **Email me**, and the theme control. `Escape`, a second activation, tabbing out, or clicking outside closes it; focus returns to the toggle where appropriate. When two cards share a 2-column grid row, the row's vertical band is split in DOM order so each card gets its own context while scrolling.
- **Hero** with the real circular portrait (`profile-photo.webp`) inside an arch of five tool tiles (Staoky, Fondeo, AI agents, automation, security), the concise two-line headline (*I’m Selneker. / I build with AI agents.*) and one-sentence subtitle, `Email me` (`mailto:`), `Copy email`, and links to GitHub, Staoky, and Fondeo only.
- **Engineering & Technical Skills**: a section immediately after the hero with six categories (Frontend; Backend & APIs; Databases; AI & Orchestration; Automation; Infrastructure & DevOps). It contains technology labels only, with no filters, proficiency levels or explanatory paragraphs, and uses a 1/2/3-column responsive grid.
- **Projects**: flagship **Staoky** card plus a 2×2 grid for **Fondeo**, **Multi-platform Microtask Automation** (`omniFlow-cli`), **Web Scraping & Automation**, and **AI-Assisted Security Review**, each with a short description. Media uses genuine public Staoky screenshots in a browser frame with a secondary phone frame, a dark browser window of the Fondeo landing page, an architecture diagram for the design-phase omniFlow project, and simple application-window workflow previews for the two capabilities (no invented dashboards, customers, or analytics). The omniFlow project card and two capability cards open native modal `<dialog>` previews with keyboard focus trapping, `Escape`, backdrop click, close button, scroll lock, and focus return.
- **Click feedback**: a decorative, pointer-transparent canvas overlay emits a short particle burst for every intentional mouse click, touch tap or stylus tap anywhere on the page, including inside open dialogs, and for keyboard or assistive activation of controls. Each interaction fires once; drags, text selection, scrolling, long touch presses and secondary buttons are ignored. Audio feedback uses the supplied `assets/audio/click.wav` at 0.55 volume with a small reusable pool; missing audio or canvas support never blocks navigation. Reduced motion suppresses particles while leaving click audio enabled. Verified in Chromium only; iOS Safari still needs a manual check on a real iPhone (tap plain text, images, buttons and form labels, swipe to scroll, and open a dialog).
- **GitHub activity**: a 53-week × 7-day contribution heatmap rendered from the committed public snapshot in `assets/data/contributions.json`, with a five-level legend, accessible summary, month labels that never collide at desktop width, and an honest fallback message if the snapshot cannot be loaded or validated.
- **Contact**: heading *Let’s make something*, static inquiry/topic radio groups, a labelled project-description textarea, live-region draft announcements, and a `Compose your email` button that builds an encoded `mailto:` with inquiry, topic and description. Long descriptions are truncated at grapheme boundaries to keep the complete URL within 1,900 characters, with an accessible warning while the textarea keeps the full original text. Includes a copyable email address, two link cards, and the shared footer control row.
- **Floating dock**: on desktop it starts as a compact translucent bar and, as the page scrolls, the five project tiles fly from the hero arch into the expanded dock in a staggered arc; utilities (GitHub, email, copy, theme) stay on the right. Hover uses a spring-driven magnification (stiffness 800, damping 56) matching the reference: 50 px idle tiles grow to 85 px, neighbours step down smoothly while gaps stay fixed and the row reflows outward from the pointer, edge positions clamp inside the bar, tooltips sit 13 px above the rendered tile, press darkens the tile, and keyboard `:focus-visible` mirrors hover. The top-of-page arch magnifies only the hovered tile, and reduced motion snaps states instantly. On mobile (< 768 px) a centred quick-link dock appears after 300 px of scroll and hides behind open dialogs.
- **Themes**: light and dark tokens via CSS custom properties, `prefers-color-scheme` as the default, a persistent manual toggle stored under `localStorage.theme`, and a synchronised `meta[name="theme-color"]`.
- **Copy email** in the hero, contact card, and dock writes `selneker@fondeo.store` to the clipboard (with a selection-based fallback), temporarily swaps label/icon/`aria-label`, announces the result in a polite live region, and restores after 2.2 s; only one button shows `Copied` at a time.
- **Accessibility**: skip link, single `h1` with ordered headings, real `<button>`/`<a>`/`<input type="radio">` semantics with fieldset/legend groups, arrow-key radio navigation, visible `:focus-visible` rings, explicit image `width`/`height`/`alt`, lazy loading for below-fold media, and reduced-motion support that disables animation/transitions while keeping structural transforms intact.
- **Real portrait**: supplied `assets/img/pdp.jpeg` (640 × 640) is optimized as `profile-photo.webp` at the project root (640 × 640, 26 KB) and used with `object-fit: cover` for a natural circular crop in the nav avatar and hero centre, with no distortion.
- **No horizontal overflow** at 320, 360, 390, 430, 600, 767, 768, 820, 1024, 1120, 1280, 1440, and 1920 px viewport widths. Below ~800 px the heatmap scrolls horizontally inside its own container instead of shrinking cells.

## Project structure

```text
selneker-portfolio/
├── index.html                       # All markup, theme bootstrap, SVG sprite, notch, hero, sections, footer, dock, dialogs
├── profile-photo.webp               # Optimised real portrait (640 × 640) used in hero and nav avatar
├── README.md
├── assets/
│   ├── audio/
│   │   └── click.wav                # Supplied mixkit-plastic-bubble-click-1124.wav click sound
│   ├── css/
│   │   ├── tokens.css               # Font-face, light/dark tokens, theme scales
│   │   ├── base.css                 # Reset, typography, focus defaults, skip link, canvas overlay, no-JS fallbacks
│   │   ├── layout.css               # Page shell, hero arch, notch/dock geometry, grids, skills, dialogs, responsive rules
│   │   ├── components.css           # Buttons, notch menu, tiles, project cards, composer, warning, contact cards, footer, mobile dock
│   │   └── motion.css               # Keyframes, scroll-driven reveals, dock tile transitions, reduced-motion overrides
│   ├── data/
│   │   └── contributions.json       # Verified public GitHub snapshot (selneker), as of 2026-12-25
│   ├── fonts/
│   │   └── nunito-variable-latin.woff2
│   ├── img/
│   │   ├── favicon.png / favicon.svg
│   │   ├── pdp.jpeg                 # Source portrait supplied for the optimised profile-photo.webp
│   │   ├── staoky-flagship-2112.webp
│   │   ├── fondeo-card-1024.webp
│   │   ├── omniflow-architecture.svg # Design-phase OmniFlow architecture diagram
│   │   ├── capability-automation-1024.webp
│   │   ├── capability-security-1024.webp
│   │   └── icons/                   # staoky, fondeo, orchestration, automation, security, github SVGs
│   └── js/
│       ├── main.js                  # Boots every module; keeps decorative failures from hiding content
│       ├── theme.js                 # Theme init, toggle, storage, meta theme-color, cross-tab sync
│       ├── notch.js                 # Context tracking and menu focus/close behaviour
│       ├── dock.js                  # Scroll-linked dock flight, spring hover/neighbour reflow, tooltips, keyboard and mobile dock
│       ├── dialog.js                # Native dialog open/close, scroll lock, focus trap and return
│       ├── copy.js                  # Clipboard copy with fallback and live-region feedback
│       ├── click-effect.js          # Canvas particle bursts and pooled click audio with reduced-motion/fallback handling
│       ├── contact.js               # Inquiry/topic radios + grapheme-safe mailto composer with accessible warnings
│       └── github.js                # Snapshot validation, stats, month placement, heatmap rendering, fallback
├── scripts/
│   └── fetch-github.mjs             # Safe snapshot refresh tool
├── tests/
│   ├── validate-content.mjs         # Dependency-free static content, link, asset and snapshot checks
│   └── verify.mjs                   # Playwright browser verification
└── docs/screenshots/                # Captured verification evidence (see the table below)
```

## GitHub activity snapshot

- **Source**: `https://github.com/users/selneker/contributions` (public contribution calendar).
- **Snapshot**: `asOf` **25 Dec 2026**, covering **21 Dec 2025 – 25 Dec 2026** (370 days, 53 weeks).
- **Verified totals**: **349 contributions**, **42 active days**, **7-day longest streak**, current streak 0, largest day 36 contributions on 2026-02-18.
- The page shows the snapshot date (`Data updated 25 Dec 2026`) and never invents or extrapolates data. If the JSON is missing, fails to load, or fails validation, the heatmap is not drawn; an honest inline fallback message appears and the committed headline totals remain visible.
- `assets/data/contributions.json` is the source of truth. Static heading numbers and the snapshot must stay in sync; `tests/validate-content.mjs` checks this.

Refresh it deliberately, when appropriate:

```sh
node scripts/fetch-github.mjs
```

The script fetches the public calendar, requires 350–371 dated cells with matching level/count tooltips, checks contiguous days starting on a Sunday, recomputes all totals and streaks, then writes a temporary file and atomically renames it over `assets/data/contributions.json`. Any fetch, parse, or validation error throws **before** writing, so the existing snapshot is left untouched.

## Tests

Two test commands are included. Neither adds a dependency to the website itself.

### Static validation

```sh
node tests/validate-content.mjs
```

Last run: **217/217 checks passed**. It covers:

- document metadata and top-level section order, including the skills section after the hero;
- unique IDs, heading hierarchy, resolvable anchors, label/`for` pairs, and SVG `<use>` references;
- approved copy and identity only: concise hero headline/subtitle, 8–15 word project/capability descriptions, design-phase omniFlow wording, old long titles removed, real portrait referenced at 640 × 640 (no reference-site names, unapproved social/booking hosts, invented experience, certifications, testimonials, follower counts, revenue, client, or percentage claims);
- six skill categories, technology labels, no filters/proficiency levels, and removal of the old footer Toolkit block;
- approved external links (GitHub, Staoky, Fondeo) and email address;
- every local image/script/stylesheet/font reference resolves and below-fold images lazy-load with dimensions;
- the click audio matches the supplied `mixkit-plastic-bubble-click-1124.wav` by SHA-256 and byte size;
- the composer has a labelled textarea, a hidden accessible truncation warning, and a non-submitting button;
- GitHub snapshot shape, contiguity, level/count mapping, totals, streaks, date, and agreement with the static HTML;
- refresh-script ordering (fetch → validate → temp write → rename, never writing the snapshot directly).

### Browser verification

With the local server running on `http://127.0.0.1:4173/`:

```sh
node tests/verify.mjs
```

`BASE_URL` can point at another server. Playwright is resolved from the local project first, then `PLAYWRIGHT_PATH`, then the globally installed CLI copy on this machine, so no project `node_modules` is needed here.

Last run: **307/307 browser checks passed**, with zero console errors, page errors, failed requests, or 4xx/5xx responses in every context. The pre-existing timing-sensitive dock-gap tooltip assertion at `x=760` passed in this run but has also failed on the baseline; the assertion is intentionally left unchanged. Coverage:

| Group | Checks | Highlights |
| --- | ---: | --- |
| Desktop content and layout (1440 × 900) | 33 | approved copy, skills section placement/categories/grid, omniFlow card/media/copy, shell 1120 px, notch/dock geometry, 370 heatmap cells matching the snapshot, non-overlapping month labels, lazy images |
| Desktop interactions | 72 | copy buttons + live region, theme toggle/persistence/reload, every notch context, menu focus/Escape/outside click/tab-out, dock flight samples and expanded layout, footer/dock clearance, composer radios + arrow keys, ASCII/CJK/ZWJ/malformed-Unicode mailto composition and truncation warnings, all three dialogs (focus trap, Escape, backdrop, close button, focus return, visible omniFlow diagram), skip link and focus ring |
| System dark preference | 2 | `prefers-color-scheme: dark` selects dark on first paint without writing storage |
| Tablet (768 × 1024) | 15 | no overflow, 2-column skills grid, 2×2 project grid, 3-column topic grid, contact columns, expanded dock centred at 563 px, footer clearance |
| Mobile (390 × 844) | 25 | badge/arch geometry, 1-column skills before projects, mobile dock reveal + centring, theme toggle, 2-column topic grid, unclipped labels, copy, textarea sizing, dialog fit + dock hiding, footer clearance, scrollable heatmap |
| Small phone (320 × 640) | 7 | no overflow at 320 px, dock tiles shrink to 36 px, controls fit |
| Snapshot failure fallback | 6 | simulated 503 and invalid JSON show the fallback and render no fabricated cells |
| Dock hover and Phase 4.1 media | 28 | spring timing, 85 px hovered tile + neighbour widths/centres, outward reflow, bottom anchoring, 13 px tooltip on hovered tile only, 22 px gap preserved (pre-existing timing-sensitive x=760 tooltip assertion, unchanged), leave reset, left/right edge clamping, utility hover, press brightness + release activation, keyboard focus-visible hover parity on projects and utilities, arch tile and top-page utility hover, reduced-motion instant snap, five media windows (real sizes, 22/12 px nested radii, overflow clip, cover fit, flat fills), real 640 × 640 portrait in both slots |
| Click particle effect | 108 | single pointer-transparent canvas, exactly one burst and sound per mouse/touch/stylus/keyboard/assistive interaction on interactive and non-interactive areas, keydown-less clicks preserved after pointerup/pointercancel, label forwarding deduplicated, drags/selection/scrolling/resizing/secondary buttons/cancelled touches ignored, nested theme-toggle targets use post-toggle colors, paired pointer clicks stay deduplicated across intervening keydown and rapid nearby taps, canvas layered above open dialogs and restored on close, cleanup after burst, dynamic reduced-motion clearing with audio retained and particles resuming when re-enabled, missing Audio API and failed playback still emit particles while Blob URL cleanup is verified on construction/fetch failure, bfcache pagehide/pageshow keeps Blob URL and playback working, then revokes on non-persisted pagehide |
| Reduced motion | 11 | entrance/bob/live-dot/scroll-reveal animations off, smooth scroll off, notch/dock/mobile-dock centring preserved, dock still reaches expanded slots, content not transformed |

The dock gap assertion remains timing-sensitive on the baseline; do not change it to hide that known pre-existing issue.

### Screenshot evidence

The screenshots below were captured from the earlier baseline build and were not regenerated for the skills section, contact-composer revision, omniFlow architecture diagram, or click-effect work. They remain historical visual references rather than final-state captures for those changes.

| Viewport / theme | Screenshots |
| --- | --- |
| Desktop 1440 × 900, light | [hero + portrait](docs/screenshots/desktop-light-hero.png) · [arch hover](docs/screenshots/desktop-light-arch-hover.png) · [flagship project](docs/screenshots/desktop-light-projects.png) · [projects grid](docs/screenshots/desktop-light-projects-grid.png) · [capability cards](docs/screenshots/desktop-light-projects-capabilities.png) · [GitHub](docs/screenshots/desktop-light-github.png) · [contact](docs/screenshots/desktop-light-contact.png) · [bottom + expanded dock](docs/screenshots/desktop-light-bottom.png) · [dock tile hover](docs/screenshots/desktop-light-dock-hover.png) · [dock utility hover](docs/screenshots/desktop-light-dock-util-hover.png) · [notch menu](docs/screenshots/desktop-light-notch-menu.png) · [dialog](docs/screenshots/desktop-light-dialog.png) · [skip-link focus](docs/screenshots/desktop-light-focus-skip.png) |
| Desktop 1440 × 900, dark | [hero + portrait](docs/screenshots/desktop-dark-hero.png) · [flagship project](docs/screenshots/desktop-dark-projects.png) · [projects grid](docs/screenshots/desktop-dark-projects-grid.png) · [GitHub](docs/screenshots/desktop-dark-github.png) · [contact](docs/screenshots/desktop-dark-contact.png) · [bottom](docs/screenshots/desktop-dark-bottom.png) · [dock hover](docs/screenshots/desktop-dark-dock-hover.png) · [dialog](docs/screenshots/desktop-dark-dialog.png) |
| Tablet 768 × 1024, light | [hero + portrait](docs/screenshots/tablet-light-hero.png) · [projects](docs/screenshots/tablet-light-projects.png) · [projects grid](docs/screenshots/tablet-light-projects-grid.png) · [contact](docs/screenshots/tablet-light-contact.png) · [bottom + dock](docs/screenshots/tablet-light-bottom.png) · [dock hover](docs/screenshots/tablet-light-dock-hover.png) |
| Mobile 390 × 844, light | [hero + portrait](docs/screenshots/mobile-light-hero.png) · [flagship project](docs/screenshots/mobile-light-projects.png) · [projects grid](docs/screenshots/mobile-light-projects-grid.png) · [capability cards](docs/screenshots/mobile-light-projects-capabilities.png) · [GitHub](docs/screenshots/mobile-light-github.png) · [contact](docs/screenshots/mobile-light-contact.png) · [dock](docs/screenshots/mobile-light-dock.png) · [bottom](docs/screenshots/mobile-light-bottom.png) · [dialog](docs/screenshots/mobile-light-dialog.png) |
| Mobile 390 × 844, dark | [hero + portrait](docs/screenshots/mobile-dark-hero.png) · [flagship project](docs/screenshots/mobile-dark-projects.png) · [projects grid](docs/screenshots/mobile-dark-projects-grid.png) · [contact](docs/screenshots/mobile-dark-contact.png) · [bottom](docs/screenshots/mobile-dark-bottom.png) |
| Desktop reduced motion | [top](docs/screenshots/reduced-motion-hero.png) · [bottom with expanded dock](docs/screenshots/reduced-motion-bottom.png) |

## Content and asset notes

- **Copy and identity**: all visible copy is original to Selneker Dino. Only verified facts about Staoky and Fondeo are stated; no client names, metrics, years of experience, certifications, testimonials, follower counts, or availability promises were invented.
- **Portrait**: the supplied real portrait `assets/img/pdp.jpeg` (640 × 640) is optimized as `profile-photo.webp` at the project root and rendered with `object-fit: cover` in circular slots (nav avatar and hero centre); the old placeholder monogram is no longer referenced or shipped.
- **Copy**: minimal and confident — hero subtitle is one sentence, each project/capability description is 8–15 words, and no sentence runs past two desktop lines. Current project titles are *Multi-platform Microtask Automation*, *Web Scraping & Automation*, and *AI-Assisted Security Review*.
- **Project media**: Staoky and Fondeo cards use genuine captures of the public storefronts only, placed in clean browser/phone frames with no decorative grid background; the Staoky phone screenshot is secondary to the desktop window. No private, admin, customer, order, or credential data was accessed; the embedded viewport text is part of the public captures.
- **omniFlow architecture graphic**: `assets/img/omniflow-architecture.svg` depicts the documented design-only Phase 1 architecture from the OmniFlow docs: Android Kotlin app, BotForegroundService, two WebView slots, ML Kit OCR, Kotlin Executor (`LoadUrl`, `TapCoordinate`, `InjectJs`, `Sleep`), Room, Rust core via UniFFI, and host-only `omniflow-cli` simulator/replay tooling. It is marked as design-only and does not imply implementation or device verification.
- **Workflow graphics**: the two capability cards and dialogs use original static application-window previews (numbered workflow steps) generated for this site rather than live DOM animation or invented dashboards/analytics, so they render identically in every browser.
- **Click audio**: `assets/audio/click.wav` is the supplied `mixkit-plastic-bubble-click-1124.wav` (54,050 bytes, SHA-256 `d30ea323e13539d10bc054ed7c971078433314878ea5711a55d0aef63619552f`), played at 0.55 volume. A small audio pool supports overlapping clicks; failures are non-blocking.
- **Icons**: original SVGs for the five subjects plus GitHub; no icon library is loaded.
- **Font**: self-hosted Nunito variable font (Vernon Adams et al., SIL Open Font License 1.1) in `assets/fonts/`.

## Known boundaries

- GitHub activity is a dated snapshot, not a live feed; refresh it with `scripts/fetch-github.mjs`.
- The heatmap is wider than small viewports by design and scrolls horizontally below roughly 800 px.
- `mailto:` links open the visitor's mail client; the page does not send mail itself. The clipboard API requires a secure context (HTTPS or localhost) and falls back to a legacy copy command otherwise.
- Long project descriptions may be shortened to keep the complete `mailto:` URL within 1,900 characters, especially for non-Latin text; the textarea keeps the original text and an accessible warning reports the truncation. Malformed Unicode is replaced safely with feedback.
- Motion-heavy enhancements (hero entrance, arch float, scroll-linked reveal, dock flight, click particles) are disabled under `prefers-reduced-motion: reduce`; click audio remains enabled, and structure/spacing/dock final layout are unchanged.
- Audio is decorative: if the browser blocks, lacks or fails to load audio, controls and particle rendering continue without it. A Blob URL is revoked immediately if audio construction fails; on successful load it is retained across bfcache restoration and revoked on a non-persisted pagehide.
- This workspace is a local static site. Nothing has been committed, pushed, or deployed.
