const DATA_URL = new URL('../data/contributions.json', import.meta.url);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

function parseDate(value) {
  const match = typeof value === 'string' ? value.match(ISO_DATE) : null;
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return time;
}

function formatDate(iso) {
  const match = iso.match(ISO_DATE);
  if (!match) return iso;
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

function validateSnapshot(data) {
  if (!data || data.username !== 'selneker' || !Array.isArray(data.days) || !data.days.length) {
    throw new Error('Invalid contribution snapshot header');
  }
  if (data.days.length > 371) {
    throw new Error('Unexpected contribution calendar length');
  }

  let previousTime = null;
  let total = 0;
  let activeDays = 0;
  let longestStreak = 0;
  let currentStreak = 0;

  const days = data.days.map((day, index) => {
    if (!day || typeof day !== 'object') throw new Error('Invalid contribution day');
    const time = parseDate(day.date);
    if (time === null) throw new Error('Invalid contribution date');
    if (index === 0 && new Date(time).getUTCDay() !== 0) {
      throw new Error('Snapshot does not start on Sunday');
    }
    if (previousTime !== null && time - previousTime !== DAY_MS) {
      throw new Error('Contribution days are not consecutive');
    }
    previousTime = time;

    if (!Number.isInteger(day.count) || day.count < 0) throw new Error('Invalid contribution count');
    if (!Number.isInteger(day.level) || day.level < 0 || day.level > 4) {
      throw new Error('Invalid contribution level');
    }
    if ((day.count === 0) !== (day.level === 0)) {
      throw new Error('Contribution count and level disagree');
    }

    total += day.count;
    if (day.count > 0) {
      activeDays += 1;
      currentStreak += 1;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
    } else {
      currentStreak = 0;
    }

    return { date: day.date, count: day.count, level: day.level };
  });

  const first = days[0].date;
  const last = days[days.length - 1].date;

  if (data.asOf !== last) throw new Error('Snapshot as-of date disagrees with its last day');
  if (data.total !== total) throw new Error('Snapshot total disagrees with its days');
  if (data.activeDays !== activeDays) throw new Error('Snapshot active days disagree with its days');
  if (data.longestStreak !== longestStreak) throw new Error('Snapshot streak disagrees with its days');

  const weeks = [];
  let week = [];
  days.forEach((day, index) => {
    if (index > 0 && index % 7 === 0) {
      weeks.push(week);
      week = [];
    }
    week.push(day);
  });
  if (week.length) weeks.push(week);

  if (data.weekCount !== weeks.length) throw new Error('Snapshot week count disagrees with its days');

  const months = [];
  let previousMonth = -1;
  let previousColumn = 0;
  days.forEach((day, index) => {
    const month = Number(day.date.slice(5, 7));
    if (month !== previousMonth) {
      previousMonth = month;
      const column = Math.max(Math.floor(index / 7) + 1, previousColumn ? previousColumn + 2 : 1);
      previousColumn = column;
      months.push({ label: MONTHS[month - 1], column });
    }
  });

  return { days, weeks, months, total, activeDays, longestStreak, first, last, asOf: data.asOf };
}

function render(snapshot) {
  const grid = document.querySelector('[data-gh-grid]');
  const monthRow = document.querySelector('[data-gh-months]');
  if (!grid || !monthRow) return;

  const monthFragment = document.createDocumentFragment();
  snapshot.months.forEach(({ label, column }) => {
    const item = document.createElement('span');
    item.className = 'month';
    item.style.gridColumn = String(column);
    item.textContent = label;
    monthFragment.appendChild(item);
  });

  const weeksFragment = document.createDocumentFragment();
  snapshot.weeks.forEach((week, weekIndex) => {
    const column = document.createElement('div');
    column.className = 'week';
    column.dataset.week = String(weekIndex);
    week.forEach((day) => {
      const cell = document.createElement('span');
      cell.className = 'gh-day';
      cell.dataset.level = String(day.level);
      cell.dataset.date = day.date;
      cell.title = day.count === 0
        ? `No contributions on ${day.date}`
        : `${day.count} contribution${day.count === 1 ? '' : 's'} on ${day.date}`;
      column.appendChild(cell);
    });
    weeksFragment.appendChild(column);
  });

  monthRow.replaceChildren(monthFragment);
  grid.replaceChildren(weeksFragment);

  document.querySelectorAll('[data-gh-total]').forEach((el) => {
    el.textContent = `${snapshot.total} contributions in the last year`;
  });
  document.querySelectorAll('[data-gh-active]').forEach((el) => {
    el.textContent = String(snapshot.activeDays);
  });
  document.querySelectorAll('[data-gh-longest]').forEach((el) => {
    el.textContent = String(snapshot.longestStreak);
  });
  document.querySelectorAll('[data-gh-note]').forEach((el) => {
    el.textContent = `Data updated ${formatDate(snapshot.asOf)}`;
  });

  const heatmap = document.querySelector('[data-gh-weeks]');
  if (heatmap) {
    heatmap.setAttribute(
      'aria-label',
      `GitHub contribution heatmap for selneker, ${formatDate(snapshot.first)} to ${formatDate(snapshot.last)}: ` +
        `${snapshot.total} contributions across ${snapshot.activeDays} active days, longest streak ${snapshot.longestStreak} days.`,
    );
  }
}

function showFallback() {
  const note = document.querySelector('[data-gh-note]');
  if (note) note.textContent = 'Committed snapshot as of 25 Dec 2026 — heatmap unavailable.';
  const heatmap = document.querySelector('[data-gh-weeks]');
  if (heatmap && !heatmap.querySelector('.week')) {
    const message = document.createElement('p');
    message.className = 'github-fallback';
    message.textContent = 'The daily heatmap could not be loaded. The saved totals above are from the committed snapshot.';
    heatmap.appendChild(message);
  }
}

export async function initGithub() {
  try {
    const response = await fetch(DATA_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Snapshot request failed: ${response.status}`);
    const data = await response.json();
    render(validateSnapshot(data));
  } catch (error) {
    showFallback();
  }
}
