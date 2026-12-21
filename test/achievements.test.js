import { describe, it, expect } from 'vitest';
import { levelFor, metrics, evaluate, weekStart, longestStreak } from '../src/achievements.js';
import { totalsByDay } from '../src/stats.js';

const e = (date, count, extra = {}) => ({ id: date + count + Math.random(), date, time: `${date}T12:00:00`, count, source: 'quick', ...extra });

describe('levels', () => {
  it('maps totals to ranks', () => {
    expect(levelFor(0).name).toBe('Rookie');
    expect(levelFor(99).toNext).toBe(1);
    expect(levelFor(100).name).toBe('Starter');
    expect(levelFor(750)).toMatchObject({ name: 'Grinder', number: 3, toNext: 250, progress: 0.5 });
    expect(levelFor(1e6)).toMatchObject({ name: 'Immortal', next: null, progress: 1 });
  });
});

describe('weekStart', () => {
  it('returns Monday', () => {
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // Sunday
    expect(weekStart('2026-12-14')).toBe('2026-12-14'); // Monday
  });
});

describe('longestStreak', () => {
  it('finds the longest run of goal days', () => {
    const byDay = totalsByDay([e('2026-01-01', 50), e('2026-01-02', 50), e('2026-01-04', 50), e('2026-01-05', 50), e('2026-01-06', 50), e('2026-01-07', 10)]);
    expect(longestStreak(byDay, 50)).toBe(3);
  });
});

describe('metrics + evaluate', () => {
  const goal = { target: 10000, startDate: '2026-01-01', endDate: '2026-12-31' };

  it('computes sets, weeks and camera stats', () => {
    const m = metrics([
      e('2026-01-05', 30),
      e('2026-01-06', 60, { source: 'camera' }),
      e('2026-01-07', 100, { source: 'timer', setSize: 10 }),
      e('2026-01-08', 500, { backfill: true }),
    ], { dailyGoal: 50, goal });
    expect(m.allTime).toBe(690);
    expect(m.biggestSet).toBe(60); // timer counts per-round size; backfill ignored
    expect(m.weekMax).toBe(690);
    expect(m.cameraSets).toBe(1);
    expect(m.timerSessions).toBe(1);
    expect(m.bestDay).toBe(500);
    expect(m.goalDone).toBe(0);
  });

  it('unlocks the right badges', () => {
    const done = evaluate(metrics([e('2026-01-05', 120)], { dailyGoal: 50, goal })).filter((a) => a.done).map((a) => a.id);
    expect(done).toEqual(expect.arrayContaining(['first', 'c100', 'd100', 'set25', 'set50', 'set100']));
    expect(done).not.toContain('c1000');
  });
});
