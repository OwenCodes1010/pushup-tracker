import { describe, it, expect } from 'vitest';
import { RepCounter } from '../src/counter.js';

// Build a side-view pose: body horizontal, one arm with a given elbow angle.
function sidePose(elbowDeg) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  const shoulder = { x: 0.4, y: 0.5 };
  const upper = 0.15;
  const elbow = { x: shoulder.x, y: shoulder.y + upper }; // upper arm straight down
  const rad = ((180 - elbowDeg) * Math.PI) / 180; // forearm bends forward
  const wrist = { x: elbow.x + Math.sin(rad) * upper, y: elbow.y + Math.cos(rad) * upper };
  const hip = { x: 0.75, y: 0.52 };
  for (const [i, p] of [[11, shoulder], [13, elbow], [15, wrist], [23, hip]]) lm[i] = { ...p, visibility: 0.95 };
  for (const i of [12, 14, 16, 24]) lm[i] = { x: lm[i - 1].x + 0.01, y: lm[i - 1].y, visibility: 0.2 };
  return lm;
}

function run(counter, angles, start = 0, step = 100) {
  let s;
  angles.forEach((a, i) => { s = counter.update(sidePose(a), 1, start + i * step); });
  return s;
}

const rep = [170, 170, 140, 110, 85, 80, 85, 120, 160, 170, 170];

describe('RepCounter side view', () => {
  it('counts full reps', () => {
    const c = new RepCounter();
    const s = run(c, [...rep, ...rep, ...rep]);
    expect(s.reps).toBe(3);
    expect(s.mode).toBe('side');
  });

  it('does not count half reps', () => {
    const c = new RepCounter();
    const s = run(c, [170, 170, 140, 120, 115, 130, 170, 170]);
    expect(s.reps).toBe(0);
  });

  it('needs to see the top first', () => {
    const c = new RepCounter();
    const s = run(c, [80, 80, 170, 170]);
    expect(s.reps).toBe(0);
  });

  it('ignores standing poses', () => {
    const c = new RepCounter();
    const lm = sidePose(170);
    lm[23] = { x: 0.4, y: 0.9, visibility: 0.95 }; // hip directly below shoulder
    expect(c.update(lm, 1, 0).tracking).toBe(false);
  });

  it('reports not tracking with no pose', () => {
    expect(new RepCounter().update(null, 1, 0).tracking).toBe(false);
  });
});
