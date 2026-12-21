import { dateKey, daysBetween } from './stats.js';

const KEY = 'pushup-tracker:v1';

// Default: 10k by Dec 31. Late in the year, roll to next year's Dec 31.
function defaultGoal() {
  const today = dateKey();
  const year = new Date().getFullYear();
  const end = daysBetween(today, `${year}-12-31`) < 60 ? `${year + 1}-12-31` : `${year}-12-31`;
  return { target: 10000, startDate: today, endDate: end };
}

function defaults() {
  return {
    // { id, date, time, count, source: 'quick' | 'custom' | 'camera' | 'timer', setSize?, backfill? }
    entries: [],
    settings: {
      goal: defaultGoal(),
      dailyGoal: 0, // 0 = auto from goal
      voice: true,
      beep: true,
      sfx: true,
      // Daily goal hints: interval minutes and set sizes to show, plus your waking hours.
      hints: { show: true, intervals: [60, 120], sets: [25], wake: '07:00', bed: '22:00' },
      timer: { reps: 10, interval: 60, rounds: 10 },
    },
    achievements: {}, // id -> date unlocked
    lastBackup: null, // ISO time of last export
    backupSnoozeUntil: null,
    board: { joined: false, name: '', avatar: '💪' },
    onboarded: false,
  };
}

let state = load();
const listeners = new Set();

function merge(d, parsed) {
  return {
    ...d,
    ...parsed,
    settings: { ...d.settings, ...parsed.settings, goal: { ...d.settings.goal, ...parsed.settings?.goal } },
    board: { ...d.board, ...parsed.board },
    achievements: { ...parsed.achievements },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? merge(defaults(), JSON.parse(raw)) : defaults();
  } catch {
    return defaults();
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage full or blocked; keep in-memory state
  }
  listeners.forEach((fn) => fn(state));
}

export const store = {
  get: () => state,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  // `date` logs to a past day (marked backfill). `setSize` is reps per round for timer workouts.
  addReps(count, source = 'quick', { date, setSize } = {}) {
    if (!Number.isFinite(count) || count === 0) return null;
    const now = new Date();
    const today = dateKey(now);
    const day = date || today;
    const backfill = day !== today;
    const [y, m, d] = day.split('-').map(Number);
    const time = backfill ? new Date(y, m - 1, d, 12).toISOString() : now.toISOString();
    const entry = { id: crypto.randomUUID?.() || String(now.getTime() + Math.random()), date: day, time, count: Math.round(count), source };
    if (setSize) entry.setSize = setSize;
    if (backfill) entry.backfill = true;
    state.entries.push(entry);
    save();
    return entry;
  },
  removeEntry(id) {
    state.entries = state.entries.filter((e) => e.id !== id);
    save();
  },
  undoLast() {
    const today = dateKey();
    for (let i = state.entries.length - 1; i >= 0; i--) {
      if (state.entries[i].date === today) {
        const [removed] = state.entries.splice(i, 1);
        save();
        return removed;
      }
    }
    return null;
  },
  updateSettings(patch) {
    state.settings = { ...state.settings, ...patch, goal: { ...state.settings.goal, ...patch.goal } };
    save();
  },
  unlock(ids) {
    const today = dateKey();
    for (const id of ids) state.achievements[id] ||= today;
    save();
  },
  markBackup() {
    state.lastBackup = new Date().toISOString();
    save();
  },
  snoozeBackup(days) {
    state.backupSnoozeUntil = new Date(Date.now() + days * 86400000).toISOString();
    save();
  },
  updateBoard(patch) {
    state.board = { ...state.board, ...patch };
    save();
  },
  setOnboarded() {
    state.onboarded = true;
    save();
  },
  exportJSON() {
    const { board, ...rest } = state;
    return JSON.stringify({ app: 'pushup-tracker', version: 2, ...rest }, null, 2);
  },
  importJSON(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data.entries)) throw new Error('Not a Pushup Tracker backup');
    // Keep this phone's leaderboard identity; everything else comes from the backup.
    state = { ...merge(defaults(), data), board: state.board, onboarded: true };
    save();
  },
  reset() {
    state = { ...defaults(), board: { ...defaults().board } };
    save();
  },
};
