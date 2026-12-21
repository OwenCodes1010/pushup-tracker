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
