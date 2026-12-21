import { describe, it, expect } from 'vitest';
import { pace, streak, daysBetween, addDays, autoDailyGoal, lastNDays } from '../src/stats.js';

const e = (date, count) => ({ id: date + count, date, count });
const goal = { target: 1000, startDate: '2026-01-01', endDate: '2026-01-10' }; // 10 days, 100/day

describe('dates', () => {
  it('counts days and crosses months', () => {
    expect(daysBetween('2026-01-30', '2026-02-02')).toBe(3);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(autoDailyGoal(goal)).toBe(100);
  });
});

describe('pace', () => {
  it('on pace exactly', () => {
    const p = pace([e('2026-01-01', 100), e('2026-01-02', 100)], goal, '2026-01-02');
    expect(p.done).toBe(200);
    expect(p.expectedByTonight).toBe(200);
    expect(p.delta).toBe(0);
    expect(p.neededPerDay).toBe(100);
  });

  it('behind: says how many left today and new per-day need', () => {
    const p = pace([e('2026-01-01', 50)], goal, '2026-01-02');
    expect(p.leftTodayForPace).toBe(150);
    expect(p.delta).toBe(-150);
    expect(p.neededPerDay).toBe(Math.ceil(950 / 9));
  });

  it('today reps do not change the needed-per-day figure', () => {
    const a = pace([e('2026-01-01', 100)], goal, '2026-01-02');
    const b = pace([e('2026-01-01', 100), e('2026-01-02', 80)], goal, '2026-01-02');
    expect(b.neededPerDay).toBe(a.neededPerDay);
    expect(b.leftTodayForPace).toBe(20);
  });

  it('ignores reps outside the goal window', () => {
    const p = pace([e('2025-12-31', 500), e('2026-01-01', 100)], goal, '2026-01-01');
    expect(p.done).toBe(100);
  });
});

describe('streak', () => {
  it('keeps streak alive if today not done yet', () => {
    const entries = [e('2026-01-01', 100), e('2026-01-02', 120), e('2026-01-03', 10)];
    expect(streak(entries, 100, '2026-01-03')).toBe(2);
    expect(streak([...entries, e('2026-01-03', 90)], 100, '2026-01-03')).toBe(3);
    expect(streak(entries, 100, '2026-01-05')).toBe(0);
  });
});

describe('lastNDays', () => {
  it('fills zero days', () => {
    const days = lastNDays([e('2026-01-02', 5)], 3, '2026-01-03');
    expect(days.map((d) => d.count)).toEqual([0, 5, 0]);
  });
});
