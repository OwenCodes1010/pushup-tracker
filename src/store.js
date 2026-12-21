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
    entries: [], // { id, date, time, count, source: 'quick' | 'custom' | 'camera' }
    settings: {
      goal: defaultGoal(),
      dailyGoal: 0, // 0 = auto from goal
      voice: true,
      beep: true,
      sfx: true,
      // Daily goal hints: interval minutes and set sizes to show, plus your waking hours.
      hints: { show: true, intervals: [60, 120], sets: [25], wake: '07:00', bed: '22:00' },
    },
    onboarded: false,
  };
}

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const parsed = JSON.parse(raw);
    const d = defaults();
    return { ...d, ...parsed, settings: { ...d.settings, ...parsed.settings, goal: { ...d.settings.goal, ...parsed.settings?.goal } } };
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
  addReps(count, source = 'quick') {
    if (!Number.isFinite(count) || count === 0) return null;
    const now = new Date();
    const entry = { id: crypto.randomUUID?.() || String(now.getTime()), date: dateKey(now), time: now.toISOString(), count: Math.round(count), source };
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
  setOnboarded() {
    state.onboarded = true;
    save();
  },
  exportJSON() {
    return JSON.stringify({ app: 'pushup-tracker', version: 1, ...state }, null, 2);
  },
  importJSON(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data.entries)) throw new Error('Not a Pushup Tracker backup');
    const d = defaults();
    state = { ...d, entries: data.entries, settings: { ...d.settings, ...data.settings, goal: { ...d.settings.goal, ...data.settings?.goal } }, onboarded: true };
    save();
  },
  reset() {
    state = defaults();
    save();
  },
};
