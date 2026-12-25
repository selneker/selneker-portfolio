#!/usr/bin/env node
// Refreshes the committed public GitHub contribution snapshot.
// Usage: node scripts/fetch-github.mjs
// If the fetch or validation fails, the existing snapshot is left untouched.

import { writeFile, rename, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const USERNAME = 'selneker';
const SOURCE = `https://github.com/users/${USERNAME}/contributions`;
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'data', 'contributions.json');

function parseCalendar(html) {
  const cells = [];
  for (const tag of html.match(/<td\b[^>]*>/g) ?? []) {
    const date = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
    const id = tag.match(/id="(contribution-day-component-[\d-]+)"/);
    if (!date || !id) continue;
    const level = Number(tag.match(/data-level="(\d)"/)?.[1] ?? NaN);
    cells.push({ date: date[1], id: id[1], level });
  }
  if (cells.length < 350 || cells.length > 371) {
    throw new Error(`Unexpected calendar size: ${cells.length} cells`);
  }

  const tips = new Map();
  for (const match of html.matchAll(/<tool-tip\b[^>]*for="([^"]+)"[^>]*>([\s\S]*?)<\/tool-tip>/g)) {
    tips.set(match[1], match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  }

  const days = cells.map(({ date, id, level }) => {
    const tip = tips.get(id);
    if (!tip) throw new Error(`Missing tooltip for ${date}`);
    if (!Number.isInteger(level) || level < 0 || level > 4) throw new Error(`Bad level for ${date}`);
    let count;
    if (/^No contributions\b/i.test(tip)) {
      count = 0;
    } else {
      const match = tip.match(/^([\d,]+)\s+contributions?\b/i);
      if (!match) throw new Error(`Unreadable count for ${date}: ${tip}`);
      count = Number(match[1].replace(/,/g, ''));
    }
    if ((count === 0) !== (level === 0)) throw new Error(`Level/count mismatch on ${date}`);
    return { date, count, level };
  });

  days.sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < days.length; i++) {
    const previous = Date.parse(`${days[i - 1].date}T00:00:00Z`);
    const current = Date.parse(`${days[i].date}T00:00:00Z`);
    if (current - previous !== 86_400_000) throw new Error(`Non-consecutive days near ${days[i].date}`);
  }
  if (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() !== 0) {
    throw new Error('Calendar does not start on a Sunday');
  }
  return days;
}

function summarise(days) {
  let longestStreak = 0;
  let currentStreak = 0;
  let activeDays = 0;
  let total = 0;
  let maxDay = { date: days[0].date, count: 0 };

  for (const day of days) {
    total += day.count;
    if (day.count > 0) {
      activeDays++;
      currentStreak++;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
      if (day.count > maxDay.count) maxDay = { date: day.date, count: day.count };
    } else {
      currentStreak = 0;
    }
  }

  return {
    weekCount: Math.ceil(days.length / 7),
    total,
    activeDays,
    longestStreak,
    currentStreak,
    maxDay,
  };
}

const response = await fetch(SOURCE, {
  headers: { accept: 'text/html', 'user-agent': 'selneker-portfolio-snapshot' },
});
if (!response.ok) throw new Error(`GitHub responded ${response.status}`);
const html = await response.text();
const days = parseCalendar(html);
const summary = summarise(days);

const snapshot = {
  username: USERNAME,
  source: SOURCE,
  fetchedAt: new Date().toISOString(),
  asOf: days.at(-1).date,
  range: { from: days[0].date, to: days.at(-1).date },
  ...summary,
  days,
};

const temporary = `${OUT}.tmp`;
await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, 'utf8');
await rename(temporary, OUT);

const previous = JSON.parse(await readFile(OUT, 'utf8'));
console.log(
  `Saved ${OUT}: ${previous.total} contributions, ${previous.activeDays} active days, ` +
    `${previous.longestStreak}-day longest streak, as of ${previous.asOf} (${previous.days.length} days).`,
);
