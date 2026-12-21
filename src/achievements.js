// Levels and achievements, computed from entries. Pure, so it's testable.
import { totalsByDay, addDays, sumRange, weekStart } from './stats.js';

export { weekStart };

export const LEVELS = [
  { at: 0, name: 'Rookie', icon: '🐣' },
  { at: 100, name: 'Starter', icon: '🌱' },
  { at: 500, name: 'Grinder', icon: '⚙️' },
  { at: 1000, name: 'Iron', icon: '🔩' },
  { at: 2500, name: 'Steel', icon: '🛡️' },
  { at: 5000, name: 'Titan', icon: '🗿' },
  { at: 10000, name: 'Beast', icon: '🦍' },
  { at: 20000, name: 'Machine', icon: '🤖' },
  { at: 35000, name: 'Spartan', icon: '⚔️' },
  { at: 50000, name: 'Legend', icon: '👑' },
  { at: 100000, name: 'Immortal', icon: '🌌' },
];

export function levelFor(total) {
  let index = 0;
  for (let i = 0; i < LEVELS.length; i++) if (total >= LEVELS[i].at) index = i;
  const cur = LEVELS[index];
  const next = LEVELS[index + 1] || null;
  return {
    ...cur,
    index,
    number: index + 1,
    next,
    progress: next ? (total - cur.at) / (next.at - cur.at) : 1,
    toNext: next ? next.at - total : 0,
  };
}

// A timer workout logs one entry with many rounds; its set size is reps per round.
export const setSizeOf = (e) => e.setSize || e.count;

export function longestStreak(byDay, dailyGoal) {
  const hit = [...byDay].filter(([, n]) => n >= dailyGoal).map(([d]) => d).sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const d of hit) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return longest;
}

export function metrics(entries, { dailyGoal, goal }) {
  const byDay = totalsByDay(entries);
  const weeks = new Map();
  const months = new Map();
  let bestDay = 0;
  let goalDays = 0;
  for (const [d, n] of byDay) {
    bestDay = Math.max(bestDay, n);
    if (n >= dailyGoal) goalDays++;
    const w = weekStart(d);
    weeks.set(w, (weeks.get(w) || 0) + n);
    const mo = d.slice(0, 7);
    months.set(mo, (months.get(mo) || 0) + n);
  }
  // Clock-based badges and set sizes only count sets logged live, not backfilled days.
  const live = entries.filter((e) => !e.backfill);
  const hour = (e) => new Date(e.time).getHours();
  const camera = entries.filter((e) => e.source === 'camera');
  return {
    allTime: entries.reduce((s, e) => s + e.count, 0),
    bestDay,
    goalDays,
    longestStreak: longestStreak(byDay, dailyGoal),
    biggestSet: live.reduce((m, e) => Math.max(m, setSizeOf(e)), 0),
    weekMax: Math.max(0, ...weeks.values()),
    monthMax: Math.max(0, ...months.values()),
    early: live.filter((e) => hour(e) < 7).length,
    night: live.filter((e) => hour(e) >= 22).length,
    cameraSets: camera.length,
    cameraReps: camera.reduce((s, e) => s + e.count, 0),
    timerSessions: entries.filter((e) => e.source === 'timer').length,
    goalDone: goal && sumRange(byDay, goal.startDate, goal.endDate) >= goal.target ? 1 : 0,
  };
}

export const ACHIEVEMENTS = [
  { id: 'first', icon: '🎯', title: 'First set', desc: 'Log your first pushups', metric: 'allTime', target: 1 },
  { id: 'c100', icon: '💯', title: '100 Club', desc: '100 pushups all-time', metric: 'allTime', target: 100 },
  { id: 'c1000', icon: '🔥', title: 'Four digits', desc: '1,000 pushups all-time', metric: 'allTime', target: 1000 },
  { id: 'c5000', icon: '⚡', title: '5K', desc: '5,000 pushups all-time', metric: 'allTime', target: 5000 },
  { id: 'c10000', icon: '🏔️', title: '10K', desc: '10,000 pushups all-time', metric: 'allTime', target: 10000 },
  { id: 'c25000', icon: '🌋', title: '25K', desc: '25,000 pushups all-time', metric: 'allTime', target: 25000 },
  { id: 'd100', icon: '📅', title: 'Century day', desc: '100 pushups in one day', metric: 'bestDay', target: 100 },
  { id: 'd250', icon: '🚀', title: 'Big day', desc: '250 pushups in one day', metric: 'bestDay', target: 250 },
  { id: 'd500', icon: '🤯', title: 'Monster day', desc: '500 pushups in one day', metric: 'bestDay', target: 500 },
  { id: 's3', icon: '🌤️', title: 'Warming up', desc: 'Hit your daily goal 3 days in a row', metric: 'longestStreak', target: 3 },
  { id: 's7', icon: '📆', title: 'Full week', desc: '7-day goal streak', metric: 'longestStreak', target: 7 },
  { id: 's30', icon: '🗓️', title: 'Habit formed', desc: '30-day goal streak', metric: 'longestStreak', target: 30 },
  { id: 's100', icon: '💎', title: 'Unbreakable', desc: '100-day goal streak', metric: 'longestStreak', target: 100 },
  { id: 'set25', icon: '💪', title: 'Solid set', desc: '25 reps in one set', metric: 'biggestSet', target: 25 },
  { id: 'set50', icon: '🦾', title: 'Half century', desc: '50 reps in one set', metric: 'biggestSet', target: 50 },
  { id: 'set100', icon: '🏋️', title: 'Hundred set', desc: '100 reps in one set', metric: 'biggestSet', target: 100 },
  { id: 'w1000', icon: '📈', title: 'Big week', desc: '1,000 pushups in one week', metric: 'weekMax', target: 1000 },
  { id: 'm3000', icon: '🗻', title: 'Big month', desc: '3,000 pushups in one month', metric: 'monthMax', target: 3000 },
  { id: 'early', icon: '🌅', title: 'Early bird', desc: 'Log a set before 7 AM', metric: 'early', target: 1 },
  { id: 'night', icon: '🦉', title: 'Night owl', desc: 'Log a set after 10 PM', metric: 'night', target: 1 },
  { id: 'cam10', icon: '📸', title: 'Camera regular', desc: 'Save 10 camera sets', metric: 'cameraSets', target: 10 },
  { id: 'cam500', icon: '🎥', title: 'Watched', desc: '500 reps counted by camera', metric: 'cameraReps', target: 500 },
  { id: 'timer', icon: '⏱️', title: 'On the clock', desc: 'Finish a timer workout', metric: 'timerSessions', target: 1 },
  { id: 'days30', icon: '✅', title: 'Consistent', desc: 'Hit your daily goal on 30 days', metric: 'goalDays', target: 30 },
  { id: 'goal', icon: '🏆', title: 'Mission complete', desc: 'Finish your big goal', metric: 'goalDone', target: 1 },
];

export function evaluate(m) {
  return ACHIEVEMENTS.map((a) => ({ ...a, value: m[a.metric] || 0, done: (m[a.metric] || 0) >= a.target }));
}
