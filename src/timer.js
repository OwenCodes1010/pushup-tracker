// Interval workout: do N reps at the start of every interval, rest for the remainder.
import { beep, burst, haptic, cannons, sfx } from './fx.js';

const INTERVALS = [[30, '30s'], [45, '45s'], [60, '1 min'], [90, '90s'], [120, '2 min']];
const MIN_INTERVAL = 10;
const MAX_INTERVAL = 3600;

const intervalLabel = (s) => (s < 60 ? `${s}s` : s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s / 60} min`);

export function openTimer({ settings, onSave, onPrefs }) {
  const prefs = { ...settings.timer };
  const root = document.createElement('div');
  root.className = 'timer';
  document.body.appendChild(root);

  let running = false;
  let paused = false;
  let startAt = 0; // performance.now() when round 1 began, shifted forward by pauses
  let pausedAt = 0;
  let raf = 0;
  let lastRound = -1;
  let lastTick = -1;
  const missed = new Set();
  let wakeLock = null;
  let customOpen = !INTERVALS.some(([v]) => v === prefs.interval);

  const say = (text) => {
    if (!settings.voice || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.1;
    speechSynthesis.speak(u);
  };

  const summary = () => `<b>${(prefs.reps * prefs.rounds).toLocaleString()}</b> pushups in about <b>${Math.max(1, Math.round((prefs.interval * prefs.rounds) / 60))} min</b>`;

  function setup() {
    const custom = !INTERVALS.some(([v]) => v === prefs.interval);
    root.innerHTML = `
      <div class="timer-top"><button class="icon-btn" data-t="close" aria-label="Close">✕</button><span class="chip">Interval workout</span><span style="width:44px"></span></div>
      <div class="timer-setup">
        <div class="stepper-row">
          <div class="field-label">Reps per round</div>
          <div class="stepper"><button class="btn small" data-t="reps-">−</button><b>${prefs.reps}</b><button class="btn small" data-t="reps+">+</button></div>
        </div>
        <div class="stepper-row">
          <div class="field-label">Every</div>
          <div class="chips">${INTERVALS.map(([v, l]) => `<button class="chip-btn ${prefs.interval === v && !customOpen ? 'on' : ''}" data-t="interval" data-v="${v}">${l}</button>`).join('')}
            <button class="chip-btn ${customOpen ? 'on' : ''}" data-t="custom">${custom ? intervalLabel(prefs.interval) : 'Custom'}</button></div>
          ${customOpen ? `
            <div class="custom-interval">
              <label><input type="number" inputmode="numeric" min="0" max="60" data-ci="m" value="${Math.floor(prefs.interval / 60)}" /><span>min</span></label>
              <label><input type="number" inputmode="numeric" min="0" max="59" data-ci="s" value="${prefs.interval % 60}" /><span>sec</span></label>
            </div>` : ''}
        </div>
        <div class="stepper-row">
          <div class="field-label">Rounds</div>
          <div class="stepper"><button class="btn small" data-t="rounds-">−</button><b>${prefs.rounds}</b><button class="btn small" data-t="rounds+">+</button></div>
        </div>
        <div class="timer-summary" data-el="summary">${summary()}</div>
        <button class="btn primary big-btn" data-t="start">Start</button>
        <div class="muted small center">Do your reps when the timer says GO, then rest until the next round.</div>
      </div>`;
  }

  function runningView() {
    root.innerHTML = `
      <div class="timer-top"><button class="icon-btn" data-t="close" aria-label="Close">✕</button><span class="chip ok" data-el="round"></span><button class="icon-btn" data-t="pause" aria-label="Pause">❚❚</button></div>
      <div class="timer-run">
        <div class="timer-ring">
          <svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="90" class="ring-bg"/><circle cx="100" cy="100" r="90" class="timer-fg" data-el="arc" stroke-dasharray="${2 * Math.PI * 90}"/></svg>
          <div class="timer-center">
            <div class="timer-big" data-el="big"></div>
            <div class="timer-sub" data-el="sub"></div>
          </div>
        </div>
        <div class="timer-done-count" data-el="done"></div>
      </div>
      <div class="cam-bottom">
        <button class="btn ghost" data-t="miss">Missed this round</button>
        <button class="btn primary" data-t="end">Finish</button>
      </div>`;
  }

  const $ = (k) => root.querySelector(`[data-el="${k}"]`);

  // Rounds that have started and weren't marked missed.
  function completedRounds(now = paused ? pausedAt : performance.now()) {
    const started = Math.min(prefs.rounds, Math.floor((now - startAt) / (prefs.interval * 1000)) + 1);
    let n = 0;
    for (let i = 0; i < started; i++) if (!missed.has(i)) n++;
    return n;
  }

  function frame() {
    if (!running) return;
    const now = paused ? pausedAt : performance.now();
    const elapsed = (now - startAt) / 1000;
    const round = Math.floor(elapsed / prefs.interval);
    if (round >= prefs.rounds) return finish();
    const inRound = elapsed - round * prefs.interval;
    const left = Math.ceil(prefs.interval - inRound);

    if (round !== lastRound) {
      lastRound = round;
      beep('go');
      haptic([60, 40, 60]);
      say(round === 0 ? 'Go!' : `Round ${round + 1}. Go!`);
      const r = $('big').getBoundingClientRect();
      burst(r.left + r.width / 2, r.top + r.height / 2, { count: 30, power: 8 });
    }
    // 3-2-1 before the next round
    if (left <= 3 && left !== lastTick && round < prefs.rounds - 1) {
      lastTick = left;
      beep('tick');
      haptic(20);
    }
    if (left > 3) lastTick = -1;

    const goPhase = inRound < 4;
    $('round').textContent = `Round ${round + 1} / ${prefs.rounds}`;
    $('big').textContent = goPhase ? 'GO!' : left;
    $('big').classList.toggle('go', goPhase);
    $('sub').textContent = paused ? 'paused' : goPhase ? `${prefs.reps} pushups` : missed.has(round) ? 'missed, rest up' : 'rest';
    const c = 2 * Math.PI * 90;
    $('arc').style.strokeDashoffset = `${c * (inRound / prefs.interval)}`;
    $('done').textContent = `${(completedRounds(now) * prefs.reps).toLocaleString()} pushups so far`;
    raf = requestAnimationFrame(frame);
  }

  async function start() {
    onPrefs(prefs);
    runningView();
    if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen').catch(() => null);
    // 3-2-1 lead-in
    for (const n of [3, 2, 1]) {
      $('big').textContent = n;
      $('sub').textContent = 'get ready';
      $('round').textContent = `${prefs.rounds} rounds × ${prefs.reps}`;
      beep('tick');
      await new Promise((r) => setTimeout(r, 1000));
      if (!root.isConnected) return;
    }
    running = true;
    startAt = performance.now();
    frame();
  }

  function finish() {
    running = false;
    cancelAnimationFrame(raf);
    const rounds = startAt ? completedRounds() : 0;
    const total = rounds * prefs.reps;
    beep('done');
    if (total > 0) cannons(0.7);
    root.innerHTML = `
      <div class="timer-top"><span style="width:44px"></span><span class="chip ok">Workout done</span><span style="width:44px"></span></div>
      <div class="timer-setup center">
        <div class="celebrate-icon">${total > 0 ? '⏱️' : '😴'}</div>
        <div class="timer-final">${total.toLocaleString()}</div>
        <div class="muted">${rounds} round${rounds === 1 ? '' : 's'} × ${prefs.reps} reps</div>
        ${total > 0 ? `<button class="btn primary big-btn" data-t="save">Save ${total.toLocaleString()} pushups</button>` : ''}
        <button class="btn" data-t="discard">${total > 0 ? 'Discard' : 'Close'}</button>
      </div>`;
    root.dataset.total = total;
  }

  function close() {
    running = false;
    cancelAnimationFrame(raf);
    wakeLock?.release().catch(() => {});
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    root.remove();
  }

  root.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-t]')?.dataset.t;
    if (!t) return;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    if (t === 'reps-') prefs.reps = clamp(prefs.reps - (prefs.reps > 20 ? 5 : 1), 1, 200);
    if (t === 'reps+') prefs.reps = clamp(prefs.reps + (prefs.reps >= 20 ? 5 : 1), 1, 200);
    if (t === 'rounds-') prefs.rounds = clamp(prefs.rounds - 1, 1, 60);
    if (t === 'rounds+') prefs.rounds = clamp(prefs.rounds + 1, 1, 60);
    if (t === 'interval') {
      prefs.interval = Number(ev.target.closest('[data-v]').dataset.v);
      customOpen = false;
    }
    if (t === 'custom') customOpen = true;
    if (['reps-', 'reps+', 'rounds-', 'rounds+', 'interval', 'custom'].includes(t)) {
      sfx('pop', 5);
      setup();
    }
    if (t === 'start') start();
    if (t === 'close') {
      if (running && completedRounds() > 0) finish();
      else close();
    }
    if (t === 'miss' && running) {
      missed.add(lastRound);
      haptic(30);
    }
    if (t === 'pause' && running) {
      if (paused) {
        startAt += performance.now() - pausedAt;
        paused = false;
        ev.target.closest('button').textContent = '❚❚';
      } else {
        pausedAt = performance.now();
        paused = true;
        ev.target.closest('button').textContent = '▶';
      }
    }
    if (t === 'end' && running) finish();
    if (t === 'save') {
      const total = Number(root.dataset.total);
      close();
      onSave(total, prefs.reps);
    }
    if (t === 'discard') close();
  });

  // Custom interval: update in place so the inputs keep focus while typing.
  root.addEventListener('input', (ev) => {
    if (!ev.target.dataset.ci) return;
    const m = Number(root.querySelector('[data-ci="m"]').value) || 0;
    const s = Number(root.querySelector('[data-ci="s"]').value) || 0;
    prefs.interval = Math.max(MIN_INTERVAL, Math.min(MAX_INTERVAL, Math.round(m * 60 + s)));
    root.querySelector('[data-el="summary"]').innerHTML = summary();
    root.querySelector('[data-t="custom"]').textContent = intervalLabel(prefs.interval);
  });

  setup();
}
