// Feel-good effects: confetti, floating numbers, sounds, haptics, celebrations.
// Everything is optional sugar: respects reduced motion and the sound setting.

const COLORS = ['#ff6b2c', '#ff9a3c', '#ffd166', '#34d399', '#60a5fa', '#f472b6', '#ffffff'];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let soundOn = true;

export function setFx({ sound }) {
  soundOn = sound;
}

// ---------- Confetti ----------

let canvas = null;
let ctx = null;
let particles = [];
let raf = 0;
let last = 0;

function ensureCanvas() {
  if (canvas) return;
  canvas = document.createElement('canvas');
  canvas.className = 'fx-canvas';
  document.body.appendChild(canvas);
  const resize = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  addEventListener('resize', resize);
}

export function burst(x, y, { count = 24, power = 7, angle = -Math.PI / 2, spread = Math.PI * 2, gravity = 0.22, colors = COLORS, size = 1 } = {}) {
  if (reduced) return;
  ensureCanvas();
  for (let i = 0; i < count; i++) {
    const a = angle + (Math.random() - 0.5) * spread;
    const v = power * (0.45 + Math.random() * 0.75);
    particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: gravity,
      life: 0,
      ttl: 55 + Math.random() * 45,
      s: (4 + Math.random() * 5) * size,
      c: colors[(Math.random() * colors.length) | 0],
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      shape: Math.random() < 0.55 ? 0 : Math.random() < 0.5 ? 1 : 2, // rect, circle, star-ish
      wobble: Math.random() * 10,
    });
  }
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
}

function tick(now) {
  const dt = Math.min(3, (now - last) / 16.67);
  last = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  particles = particles.filter((p) => p.life < p.ttl && p.y < innerHeight + 40);
  for (const p of particles) {
    p.vx *= 0.985 ** dt;
    p.vy = p.vy * 0.985 ** dt + p.g * dt;
    p.x += (p.vx + Math.sin((p.life + p.wobble) / 6) * 0.4) * dt;
    p.y += p.vy * dt;
    p.r += p.vr * dt;
    p.life += dt;
    const fade = Math.min(1, Math.max(0, 1 - (p.life - p.ttl * 0.6) / (p.ttl * 0.4)));
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.r);
    ctx.fillStyle = p.c;
    if (p.shape === 0) {
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2 * (0.6 + Math.abs(Math.sin(p.life / 5))));
    } else if (p.shape === 1) {
      ctx.beginPath();
      ctx.arc(0, 0, p.s / 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.lineTo(Math.cos(a) * p.s * 0.7, Math.sin(a) * p.s * 0.7);
        ctx.lineTo(Math.cos(a + Math.PI / 4) * p.s * 0.22, Math.sin(a + Math.PI / 4) * p.s * 0.22);
      }
      ctx.fill();
    }
    ctx.restore();
  }
  raf = particles.length ? requestAnimationFrame(tick) : 0;
  if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
}

// Two cannons from the bottom corners.
export function cannons(intensity = 1) {
  const n = Math.round(70 * intensity);
  burst(0, innerHeight, { count: n, power: 22, angle: -Math.PI / 3, spread: 0.7, gravity: 0.35, size: 1.2 });
  burst(innerWidth, innerHeight, { count: n, power: 22, angle: (-2 * Math.PI) / 3, spread: 0.7, gravity: 0.35, size: 1.2 });
}

// Confetti raining from the top.
export function rain(count = 90) {
  for (let i = 0; i < count; i++) {
    setTimeout(() => burst(Math.random() * innerWidth, -10, { count: 1, power: 2, angle: Math.PI / 2, spread: 1, gravity: 0.12, size: 1.3 }), i * 18);
  }
}

// ---------- DOM effects ----------

export function floatText(text, x, y, cls = '') {
  if (reduced) return;
  const el = document.createElement('div');
  el.className = `fx-float ${cls}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.setProperty('--drift', `${(Math.random() - 0.5) * 40}px`);
  document.body.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

export function flash(color = 'rgba(52, 211, 153, 0.28)') {
  if (reduced) return;
  const el = document.createElement('div');
  el.className = 'fx-flash';
  el.style.background = `radial-gradient(circle at 50% 40%, transparent 30%, ${color})`;
  document.body.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

export function shake(el) {
  if (reduced || !el) return;
  el.classList.remove('fx-shake');
  void el.offsetWidth;
  el.classList.add('fx-shake');
}

export function countUp(el, from, to, ms = 700) {
  if (!el) return;
  const fmt = (n) => Math.round(n).toLocaleString();
  if (reduced || from === to) {
    el.textContent = fmt(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = fmt(from + (to - from) * eased);
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = fmt(from);
  requestAnimationFrame(step);
}

export function haptic(pattern = 12) {
  navigator.vibrate?.(pattern);
}

// ---------- Sound (synthesized, no files) ----------

let audio = null;

function ac() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch {
    audio = null;
  }
  return audio;
}

function tone(a, freq, at, dur, { type = 'sine', vol = 0.18, slide = 0 } = {}) {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, at + dur);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

// kind: 'pop' (bigger amount = higher pitch), 'goal', 'milestone', 'pb', 'undo'
export function sfx(kind, amount = 0) {
  if (!soundOn) return;
  const a = ac();
  if (!a) return;
  const t = a.currentTime + 0.01;
  if (kind === 'pop') {
    const base = 440 + Math.min(amount, 100) * 5;
    tone(a, base, t, 0.09, { type: 'triangle', vol: 0.22, slide: 1.6 });
    tone(a, base * 1.5, t + 0.06, 0.12, { type: 'sine', vol: 0.12 });
  } else if (kind === 'undo') {
    tone(a, 520, t, 0.14, { type: 'triangle', vol: 0.15, slide: 0.6 });
  } else if (kind === 'pb') {
    [587, 740, 880, 1175].forEach((f, i) => tone(a, f, t + i * 0.07, 0.18, { type: 'triangle', vol: 0.16 }));
  } else if (kind === 'goal') {
    [523, 659, 784, 1047].forEach((f, i) => tone(a, f, t + i * 0.09, i === 3 ? 0.5 : 0.16, { type: 'triangle', vol: 0.2 }));
    tone(a, 1568, t + 0.36, 0.4, { type: 'sine', vol: 0.06 });
  } else if (kind === 'milestone') {
    [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(a, f, t + i * 0.08, i === 5 ? 0.7 : 0.18, { type: 'square', vol: 0.07 }));
    [1047, 1319, 1568].forEach((f) => tone(a, f, t + 0.5, 0.9, { type: 'triangle', vol: 0.08 }));
    for (let i = 0; i < 6; i++) tone(a, 2000 + Math.random() * 2000, t + 0.6 + i * 0.06, 0.08, { vol: 0.04 });
  }
}

// ---------- Celebration popup ----------

// Popups queue up so several wins in one log each get their moment.
const queue = [];

// level: 'medium' (daily goal, PB, quarter goal) or 'big' (milestone, goal complete)
export function celebrate(opts) {
  queue.push(opts);
  if (queue.length === 1) showNext();
}

function showNext() {
  const opts = queue[0];
  if (!opts) return;
  const done = () => {
    queue.shift();
    setTimeout(showNext, 300);
  };
  showCelebration(opts, done);
}

function showCelebration({ icon, title, subtitle = '', level = 'medium', sound = 'goal' }, onDone) {
  const el = document.createElement('div');
  el.className = `celebrate ${level}`;
  el.innerHTML = `
    <div class="celebrate-card">
      <div class="celebrate-icon">${icon}</div>
      <div class="celebrate-title">${title}</div>
      ${subtitle ? `<div class="celebrate-sub">${subtitle}</div>` : ''}
      <button class="btn primary">Let's go</button>
    </div>`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => {
      el.remove();
      onDone();
    }, 250);
  };
  el.addEventListener('click', close);
  document.body.appendChild(el);
  const timer = setTimeout(close, level === 'big' ? 5000 : 3200);

  if (level === 'big') {
    sfx('milestone');
    haptic([40, 60, 40, 60, 120]);
    cannons(1.2);
    setTimeout(() => rain(80), 350);
  } else {
    sfx(sound);
    haptic([30, 50, 60]);
    cannons(0.6);
  }
}

// ---------- Achievement banner ----------

const badges = [];

// Slides in from the top; queued so multiple unlocks show one after another.
export function badge(icon, title, sub = 'Achievement unlocked') {
  badges.push({ icon, title, sub });
  if (badges.length === 1) nextBadge();
}

function nextBadge() {
  const b = badges[0];
  if (!b) return;
  const el = document.createElement('div');
  el.className = 'badge-banner';
  el.innerHTML = `<span class="badge-icon">${b.icon}</span><span><small>${b.sub}</small><b>${b.title}</b></span>`;
  document.body.appendChild(el);
  sfx('pb');
  haptic([20, 30, 20]);
  setTimeout(() => {
    const r = el.getBoundingClientRect();
    burst(r.left + 30, r.top + r.height / 2, { count: 26, power: 6, colors: ['#ffd166', '#ff9a3c', '#ffffff'] });
  }, 250);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => {
      el.remove();
      badges.shift();
      nextBadge();
    }, 300);
  }, 2600);
}

// ---------- Timer beeps (functional, ignore the sound-effects toggle) ----------

export function beep(kind = 'tick') {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + 0.01;
  if (kind === 'tick') tone(a, 660, t, 0.12, { type: 'square', vol: 0.12 });
  if (kind === 'go') {
    tone(a, 880, t, 0.1, { type: 'square', vol: 0.14 });
    tone(a, 1320, t + 0.1, 0.35, { type: 'square', vol: 0.14 });
  }
  if (kind === 'done') [523, 659, 784, 1047].forEach((f, i) => tone(a, f, t + i * 0.12, 0.3, { type: 'triangle', vol: 0.2 }));
}
