// Pure stat helpers. Dates are local "YYYY-MM-DD" keys.

export function dateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toUTC(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

// Whole days from a to b (b - a).
export function daysBetween(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + n));
}

export function totalsByDay(entries) {
  const map = new Map();
  for (const e of entries) map.set(e.date, (map.get(e.date) || 0) + e.count);
  return map;
}

export function sumRange(byDay, from, to) {
  let sum = 0;
  for (const [k, v] of byDay) if (k >= from && k <= to) sum += v;
  return sum;
}

export function autoDailyGoal(goal) {
  const days = daysBetween(goal.startDate, goal.endDate) + 1;
  return days > 0 ? Math.ceil(goal.target / days) : goal.target;
}

export function dailyGoalOf(settings) {
  return settings.dailyGoal > 0 ? settings.dailyGoal : autoDailyGoal(settings.goal);
}

// Pace math for a "target by end date" goal.
export function pace(entries, goal, today = dateKey()) {
  const byDay = totalsByDay(entries);
  const totalDays = Math.max(1, daysBetween(goal.startDate, goal.endDate) + 1);
  const clampedToday = today < goal.startDate ? goal.startDate : today > goal.endDate ? goal.endDate : today;
  const dayIndex = Math.min(totalDays, Math.max(0, daysBetween(goal.startDate, today) + 1)); // days elapsed incl. today
  const todayCount = byDay.get(today) || 0;
  const done = sumRange(byDay, goal.startDate, goal.endDate);
  const doneBeforeToday = sumRange(byDay, goal.startDate, addDays(clampedToday, -1));
  const expectedByTonight = Math.ceil((goal.target * dayIndex) / totalDays);
  const daysLeftInclToday = Math.max(0, daysBetween(today, goal.endDate) + 1);
  const remaining = Math.max(0, goal.target - done);
  const neededPerDay = daysLeftInclToday > 0
    ? Math.ceil(Math.max(0, goal.target - doneBeforeToday) / daysLeftInclToday)
    : 0;
  const avgPerDay = dayIndex > 0 ? done / dayIndex : 0;

  return {
    target: goal.target,
    done,
    remaining,
    percent: goal.target > 0 ? Math.min(100, (done / goal.target) * 100) : 0,
    todayCount,
    totalDays,
    dayIndex,
    daysLeftInclToday,
    expectedByTonight,
    // positive = ahead of the straight-line pace, negative = behind
    delta: done - expectedByTonight,
    // reps still needed today to be on pace by end of day
    leftTodayForPace: Math.max(0, expectedByTonight - done),
    // reps/day from today on to finish exactly on time
    neededPerDay,
    avgPerDay,
    projected: Math.round(avgPerDay * totalDays),
    started: today >= goal.startDate,
    finished: done >= goal.target,
  };
}

// Consecutive days hitting the daily goal. Today counts if already met,
// otherwise the streak is still alive from yesterday.
export function streak(entries, dailyGoal, today = dateKey()) {
  const byDay = totalsByDay(entries);
  let day = (byDay.get(today) || 0) >= dailyGoal ? today : addDays(today, -1);
  let n = 0;
  while ((byDay.get(day) || 0) >= dailyGoal) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

export function bestDay(entries) {
  let best = { date: null, count: 0 };
  for (const [date, count] of totalsByDay(entries)) if (count > best.count) best = { date, count };
  return best;
}

export function lastNDays(entries, n, today = dateKey()) {
  const byDay = totalsByDay(entries);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    out.push({ date, count: byDay.get(date) || 0 });
  }
  return out;
}

export function parseHHMM(s) {
  const [h, m] = String(s || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

// Splits today's remaining reps over the time left in your day.
// now/wake/bed are minutes since midnight; bed may be after midnight (e.g. 01:00).
export function paceHints({ remaining, now, wake, bed, intervals = [], sets = [] }) {
  let bedM = bed;
  if (bedM <= wake) bedM += 1440;
  let nowM = now;
  if (nowM < wake && bedM > 1440 && nowM + 1440 < bedM) nowM += 1440; // past midnight, before a late bedtime
  const start = Math.max(nowM, wake);
  const minutesLeft = Math.max(0, bedM - start);
  const items = [];
  if (remaining > 0) {
    if (minutesLeft > 0) {
      for (const m of [...intervals].sort((a, b) => a - b)) {
        const slots = Math.max(1, Math.ceil(minutesLeft / m));
        const label = m < 60 ? `every ${m} min` : m === 60 ? 'every hour' : `every ${m / 60} hrs`;
        items.push({ value: Math.ceil(remaining / slots), label, detail: `${slots}×` });
      }
    }
    for (const s of [...sets].sort((a, b) => a - b)) {
      const count = Math.ceil(remaining / s);
      items.push({ value: count, label: `set${count === 1 ? '' : 's'} of ${s}`, detail: '' });
    }
  }
  return { remaining, minutesLeft, beforeWake: nowM < wake, items };
}

// Monday of the week containing `key`.
export function weekStart(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return addDays(key, -((dow + 6) % 7));
}

// This week so far vs. last week up to the same weekday, plus last week's full total.
export function weekCompare(entries, today = dateKey()) {
  const byDay = totalsByDay(entries);
  const mon = weekStart(today);
  const lastMon = addDays(mon, -7);
  const thisWeek = sumRange(byDay, mon, today);
  const lastSoFar = sumRange(byDay, lastMon, addDays(today, -7));
  const lastWeek = sumRange(byDay, lastMon, addDays(mon, -1));
  let best = { date: null, count: 0 };
  for (let d = mon; d <= today; d = addDays(d, 1)) {
    const n = byDay.get(d) || 0;
    if (n > best.count) best = { date: d, count: n };
  }
  return {
    thisWeek,
    lastSoFar,
    lastWeek,
    change: lastSoFar > 0 ? ((thisWeek - lastSoFar) / lastSoFar) * 100 : null,
    best,
  };
}
