import { describe, it, expect } from 'vitest';
import { pace, streak, daysBetween, addDays, autoDailyGoal, lastNDays, paceHints, parseHHMM, weekCompare } from '../src/stats.js';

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

describe('paceHints', () => {
  const base = { wake: parseHHMM('07:00'), bed: parseHHMM('22:00'), intervals: [60, 120], sets: [25] };

  it('splits remaining reps over hours left', () => {
    const h = paceHints({ ...base, remaining: 60, now: parseHHMM('16:00') }); // 6h left
    expect(h.minutesLeft).toBe(360);
    expect(h.items.map((i) => [i.value, i.label])).toEqual([[10, 'every hour'], [20, 'every 2 hrs'], [3, 'sets of 25']]);
  });

  it('rounds up partial slots', () => {
    const h = paceHints({ ...base, remaining: 50, now: parseHHMM('19:30') }); // 2.5h -> 3 hourly slots
    expect(h.items[0]).toMatchObject({ value: 17, detail: '3×' });
  });

  it('uses the whole day before wake time', () => {
    const h = paceHints({ ...base, remaining: 30, now: parseHHMM('05:00') });
    expect(h.minutesLeft).toBe(15 * 60);
    expect(h.beforeWake).toBe(true);
  });

  it('handles bedtime after midnight', () => {
    const h = paceHints({ ...base, bed: parseHHMM('01:00'), remaining: 20, now: parseHHMM('00:00') });
    expect(h.minutesLeft).toBe(60);
  });

  it('after bedtime only sets remain', () => {
    const h = paceHints({ ...base, remaining: 40, now: parseHHMM('23:00') });
    expect(h.minutesLeft).toBe(0);
    expect(h.items.map((i) => i.label)).toEqual(['sets of 25']);
  });

  it('nothing when done', () => {
    expect(paceHints({ ...base, remaining: 0, now: 600 }).items).toEqual([]);
  });
});

describe('weekCompare', () => {
  it('compares to the same point last week', () => {
    // 2026-12-16 is a Wednesday
    const w = weekCompare([
      e('2026-12-14', 50), e('2026-12-16', 70), // this week
      e('2026-12-07', 40), e('2026-12-09', 20), e('2026-12-12', 100), // last week
    ], '2026-12-16');
    expect(w.thisWeek).toBe(120);
    expect(w.lastSoFar).toBe(60);
    expect(w.lastWeek).toBe(160);
    expect(w.change).toBe(100);
    expect(w.best).toEqual({ date: '2026-12-16', count: 70 });
  });
});
