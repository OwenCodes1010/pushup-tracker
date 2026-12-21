// Pushup rep counter driven by MediaPipe pose landmarks (normalized 0..1).
// Side view: elbow angle. Front view: shoulder height above wrists,
// normalized by shoulder width and auto-calibrated to your top position.

const L = { shoulder: 11, elbow: 13, wrist: 15, hip: 23 };
const R = { shoulder: 12, elbow: 14, wrist: 16, hip: 24 };
const MIN_VIS = 0.5;

function pt(lm, i, aspect) {
  const p = lm[i];
  return p ? { x: p.x * aspect, y: p.y, v: p.visibility ?? 1 } : { x: 0, y: 0, v: 0 };
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function angleAt(a, b, c) {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);
  if (!mag) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI;
}

function side(lm, idx, aspect) {
  const s = pt(lm, idx.shoulder, aspect);
  const e = pt(lm, idx.elbow, aspect);
  const w = pt(lm, idx.wrist, aspect);
  const h = pt(lm, idx.hip, aspect);
  return { s, e, w, h, vis: Math.min(s.v, e.v, w.v) };
}

export class RepCounter {
  constructor({ downAngle = 100, upAngle = 150, minRepMs = 350 } = {}) {
    this.downAngle = downAngle;
    this.upAngle = upAngle;
    this.minRepMs = minRepMs;
    this.reset();
  }

  reset() {
    this.reps = 0;
    this.phase = null; // null until we see the top position
    this.mode = 'side';
    this.viewRatio = null;
    this.metric = null;
    this.top = 0;
    this.lastRepAt = -Infinity;
  }

  update(landmarks, aspect, t) {
    const out = (tracking, message, progress = 0) => ({
      reps: this.reps, phase: this.phase, mode: this.mode, tracking, message, progress,
    });
    if (!landmarks || landmarks.length < 25) return out(false, 'Get your whole upper body in frame');

    const left = side(landmarks, L, aspect);
    const right = side(landmarks, R, aspect);
    const best = left.vis >= right.vis ? left : right;
    if (best.vis < MIN_VIS) return out(false, 'Get your arms in frame');

    // Pick view: shoulders far apart relative to upper arm => facing camera.
    const shoulderW = dist(left.s, right.s);
    const upperArm = dist(best.s, best.e) || 1e-6;
    const ratio = shoulderW / upperArm;
    this.viewRatio = this.viewRatio == null ? ratio : this.viewRatio * 0.9 + ratio * 0.1;
    const mode = this.mode === 'front'
      ? (this.viewRatio < 0.8 ? 'side' : 'front')
      : (this.viewRatio > 1.05 && Math.min(left.vis, right.vis) >= MIN_VIS ? 'front' : 'side');
    if (mode !== this.mode) {
      this.mode = mode;
      this.metric = null;
      this.top = 0;
    }

    let raw;
    let downZone;
    let upZone;
    let progress;

    if (this.mode === 'side') {
      // Standing up / sitting: torso closer to vertical than horizontal.
      if (best.h.v >= MIN_VIS) {
        const tilt = Math.abs(Math.atan2(Math.abs(best.s.y - best.h.y), Math.abs(best.s.x - best.h.x))) * 180 / Math.PI;
        if (tilt > 55) return out(false, 'Get into pushup position');
      }
      raw = angleAt(best.s, best.e, best.w);
      this.metric = this.metric == null ? raw : this.metric * 0.5 + raw * 0.5;
      downZone = this.metric <= this.downAngle;
      upZone = this.metric >= this.upAngle;
      progress = (this.upAngle - this.metric) / (this.upAngle - this.downAngle);
    } else {
      const shoulderY = (left.s.y + right.s.y) / 2;
      const wristY = (left.w.y + right.w.y) / 2;
      raw = (wristY - shoulderY) / (shoulderW || 1e-6);
      this.metric = this.metric == null ? raw : this.metric * 0.5 + raw * 0.5;
      // Calibrate to the highest top position, slowly forgetting old peaks.
      this.top = Math.max(this.metric, this.top * 0.999);
      if (this.top < 0.3) return out(false, 'Start from the top of a pushup');
      downZone = this.metric <= this.top * 0.6;
      upZone = this.metric >= this.top * 0.85;
      progress = (this.top - this.metric) / (this.top * 0.4);
    }

    if (this.phase === null) {
      if (upZone) this.phase = 'up';
    } else if (this.phase === 'up' && downZone) {
      this.phase = 'down';
    } else if (this.phase === 'down' && upZone && t - this.lastRepAt >= this.minRepMs) {
      this.phase = 'up';
      this.reps++;
      this.lastRepAt = t;
    }

    const message = this.phase === null ? 'Start at the top, arms straight' : this.phase === 'down' ? 'Push up!' : 'Go down';
    return out(true, message, Math.max(0, Math.min(1, progress)));
  }
}
