import './style.css';
import { store } from './store.js';
import { dateKey, pace, streak, bestDay, lastNDays, dailyGoalOf, autoDailyGoal, totalsByDay, paceHints, parseHHMM } from './stats.js';
import { burst, floatText, sfx, haptic, celebrate, countUp, shake, setFx } from './fx.js';

const app = document.getElementById('app');
let tab = 'today';
let installPrompt = null;
let toastTimer = 0;
// Animation state carried across re-renders so numbers and bars animate from where they were.
let ringShown = 0;
let enterAnim = true;
const barShown = {};

const ICONS = {
  today: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/></svg>',
  stats: '<svg viewBox="0 0 24 24"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>',
  settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
};

const SOURCE = { quick: 'Quick', custom: 'Manual', camera: 'Camera' };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Math.round(n).toLocaleString();

function fmtDate(key, opts = { month: 'short', day: 'numeric', year: 'numeric' }) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}

function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function fmtClock(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
}

function fmtDuration(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

// ---------- Views ----------

// "N left today" plus per-interval and set-size splits. Refreshed every minute.
function hintsInner(state) {
  const { settings, entries } = state;
  const h = settings.hints;
  const today = dateKey();
  const done = entries.reduce((s, e) => s + (e.date === today ? e.count : 0), 0);
  const remaining = Math.max(0, dailyGoalOf(settings) - done);
  if (remaining === 0) {
    return `<div class="hints-head"><span><b>Daily goal done</b> ✅</span><span class="muted small">Extra reps are a bonus</span></div>`;
  }
  const now = new Date();
  const r = paceHints({
    remaining,
    now: now.getHours() * 60 + now.getMinutes(),
    wake: parseHHMM(h.wake),
    bed: parseHHMM(h.bed),
    intervals: h.intervals,
    sets: h.sets,
  });
  const time = r.minutesLeft <= 0
    ? `Past ${fmtClock(h.bed)}. Finish strong!`
    : r.beforeWake
      ? `${fmtDuration(r.minutesLeft)} in your day`
      : `${fmtDuration(r.minutesLeft)} until ${fmtClock(h.bed)}`;
  const items = r.items.length ? r.items : [{ value: remaining, label: 'right now', detail: '' }];
  return `
    <div class="hints-head"><span><b>${fmt(remaining)}</b> left today</span><span class="muted small">${time}</span></div>
    <div class="hint-row">
      ${items.map((i) => `
        <div class="hint">
          <span class="hint-v">${fmt(i.value)}</span>
          <span class="hint-l">${i.label}</span>
          ${i.detail ? `<span class="hint-d">${i.detail}</span>` : ''}
        </div>`).join('')}
    </div>`;
}

// Renders at the previously shown value; render() then animates to `value`.
function ring(value, goal) {
  const r = 88;
  const c = 2 * Math.PI * r;
  const pctOf = (v) => (goal > 0 ? Math.min(1, v / goal) : 0);
  const pct = pctOf(value);
  const wasDone = pctOf(ringShown) >= 1;
  return `
    <div class="ring ${wasDone ? 'done' : ''}" data-value="${value}" data-done="${pct >= 1}">
      <div class="ring-glow"></div>
      <svg viewBox="0 0 200 200">
        <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="#ffd166"/></linearGradient></defs>
        <circle cx="100" cy="100" r="${r}" class="ring-bg"/>
        <circle cx="100" cy="100" r="${r}" class="ring-fg" stroke-dasharray="${c}"
          stroke-dashoffset="${c * (1 - pctOf(ringShown))}" data-to="${c * (1 - pct)}"/>
      </svg>
      <div class="ring-label">
        <div class="ring-value">${fmt(ringShown)}</div>
        <div class="ring-sub">of ${fmt(goal)} today</div>
      </div>
    </div>`;
}

// Goal progress bar with a pace marker. Animates from its last shown width.
function bar(key, p) {
  const from = barShown[key] ?? 0;
  return `<div class="bar"><div data-bar="${key}" data-to="${p.percent}" style="width:${from}%"></div>
    <i style="left:${Math.min(100, (p.expectedByTonight / p.target) * 100)}%"></i></div>`;
}

function paceCard(p, goal) {
  if (!p.started) {
    return `<section class="card"><div class="muted">Your goal starts ${fmtDate(goal.startDate)}.</div></section>`;
  }
  if (p.finished) {
    return `<section class="card pace ahead"><div class="pace-head"><span class="chip ok">Goal hit</span></div>
      <div class="pace-big">${fmt(p.done)} / ${fmt(p.target)}</div><div class="muted">You crushed it. Set a new goal in Settings.</div></section>`;
  }
  const status = p.delta > 0 ? ['ahead', `${fmt(p.delta)} ahead`] : p.delta < 0 ? ['behind', `${fmt(-p.delta)} behind`] : ['ahead', 'On pace'];
  const todayLine = p.leftTodayForPace > 0
    ? `Do <b>${fmt(p.leftTodayForPace)}</b> more today to be on pace`
    : `You're on pace today`;
  return `
    <section class="card pace ${status[0]}">
      <div class="pace-head"><span class="chip ${status[0] === 'ahead' ? 'ok' : 'warn'}">${status[1]}</span>
        <span class="muted small">Day ${p.dayIndex} of ${p.totalDays}</span></div>
      <div class="pace-line">${todayLine}</div>
      <div class="muted">Need <b>${fmt(p.neededPerDay)}/day</b> to hit ${fmt(p.target)} by ${fmtDate(goal.endDate)}</div>
      ${bar('pace', p)}
      <div class="bar-legend"><span>${fmt(p.done)} done</span><span>${p.percent.toFixed(1)}%</span></div>
    </section>`;
}

function todayView(state) {
  const { settings, entries } = state;
  const today = dateKey();
  const p = pace(entries, settings.goal, today);
  const daily = dailyGoalOf(settings);
  const todays = entries.filter((e) => e.date === today).slice().reverse();
  const days = streak(entries, daily, today);
  return `
    <header class="top">
      <div>
        <h1>Today</h1>
        <span class="muted">${fmtDate(today, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
      </div>
      ${days > 0 ? `<span class="streak ${days >= 7 ? 'hot' : ''}"><span class="flame">🔥</span>${days}</span>` : ''}
    </header>
    ${ring(p.todayCount, daily)}
    ${settings.hints.show ? `<section class="hints" data-hints>${hintsInner(state)}</section>` : ''}
    ${paceCard(p, settings.goal)}
    <section class="quick">
      ${[5, 25, 50, 100].map((n) => `<button class="btn quick-btn" data-act="add" data-n="${n}">+${n}</button>`).join('')}
    </section>
    <form class="custom" data-form="custom">
      <input type="number" inputmode="numeric" min="1" max="2000" placeholder="Custom amount" name="n" />
      <button class="btn" type="submit">Add</button>
    </form>
    <button class="btn primary cam-btn" data-act="camera">${ICONS.camera}<span>Count with camera</span></button>
    ${todays.length ? `
      <section class="card list">
        <div class="list-head"><h2>Today's sets</h2><button class="link" data-act="undo">Undo last</button></div>
        ${todays.map((e) => `
          <div class="row">
            <span class="row-main">${fmt(e.count)}</span>
            <span class="muted small">${SOURCE[e.source] || 'Manual'} · ${fmtTime(e.time)}</span>
            <button class="link danger" data-act="del" data-id="${esc(e.id)}" aria-label="Delete set">✕</button>
          </div>`).join('')}
      </section>` : ''}`;
}

function statsView(state) {
  const { settings, entries } = state;
  const today = dateKey();
  const p = pace(entries, settings.goal, today);
  const daily = dailyGoalOf(settings);
  const days = lastNDays(entries, 14, today);
  const maxBar = Math.max(daily, ...days.map((d) => d.count), 1);
  const best = bestDay(entries);
  const allTime = entries.reduce((s, e) => s + e.count, 0);
  const history = [...totalsByDay(entries)].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 60);

  return `
    <header class="top"><h1>Progress</h1></header>
    <section class="card">
      <div class="muted small">Goal: ${fmt(p.target)} by ${fmtDate(settings.goal.endDate)}</div>
      <div class="pace-big">${fmt(p.done)} <span class="muted">/ ${fmt(p.target)}</span></div>
      ${bar('goal', p)}
      <div class="bar-legend"><span>${p.percent.toFixed(1)}% ·${fmt(p.remaining)} to go</span><span>${p.daysLeftInclToday} days left</span></div>
      <div class="muted small">At your current pace you'll finish with about <b>${fmt(p.projected)}</b>.</div>
    </section>
    <section class="tiles">
      <div class="tile"><div class="tile-v">${streak(entries, daily, today)}</div><div class="tile-l">Day streak</div></div>
      <div class="tile"><div class="tile-v">${fmt(p.avgPerDay)}</div><div class="tile-l">Avg / day</div></div>
      <div class="tile"><div class="tile-v">${fmt(best.count)}</div><div class="tile-l">Best day</div></div>
      <div class="tile"><div class="tile-v">${fmt(allTime)}</div><div class="tile-l">All time</div></div>
    </section>
    <section class="card">
      <h2>Last 14 days</h2>
      <div class="chart" style="--goal:${daily / maxBar}">
        ${days.map((d, i) => `
          <div class="col ${d.count >= daily ? 'hit' : ''} ${d.date === today ? 'now' : ''}" style="--i:${i}" title="${fmtDate(d.date)}: ${d.count}">
            <div class="col-bar" style="height:${(d.count / maxBar) * 100}%"><span class="col-v">${d.count || ''}</span></div>
            <span class="col-l">${fmtDate(d.date, { weekday: 'narrow' })}</span>
          </div>`).join('')}
        <div class="goal-line"></div>
      </div>
      <div class="muted small">Dashed line = daily goal (${fmt(daily)})</div>
    </section>
    <section class="card list">
      <h2>History</h2>
      ${history.length ? history.map(([date, count]) => `
        <div class="row">
          <span>${fmtDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          <span class="row-main right ${count >= daily ? 'ok-text' : ''}">${fmt(count)}</span>
        </div>`).join('') : '<div class="muted">No pushups logged yet.</div>'}
    </section>`;
}

function goalForm(settings, submitLabel) {
  const g = settings.goal;
  return `
    <form class="card form" data-form="goal">
      <label>Goal (total pushups)
        <input type="number" inputmode="numeric" name="target" min="1" required value="${g.target}" /></label>
      <div class="two">
        <label>Start<input type="date" name="startDate" required value="${g.startDate}" /></label>
        <label>End<input type="date" name="endDate" required value="${g.endDate}" /></label>
      </div>
      <label>Daily goal <span class="muted small">(blank = auto, ${fmt(autoDailyGoal(g))}/day)</span>
        <input type="number" inputmode="numeric" name="dailyGoal" min="1" value="${settings.dailyGoal || ''}" placeholder="Auto" /></label>
      <button class="btn primary" type="submit">${submitLabel}</button>
    </form>`;
}

function settingsView(state) {
  const { settings } = state;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `
    <header class="top"><h1>Settings</h1></header>
    <h2 class="section-title">Goal</h2>
    ${goalForm(settings, 'Save goal')}
    <h2 class="section-title">Daily goal hints</h2>
    <section class="card stack">
      <label class="toggle"><span>Show hints on Today</span><input type="checkbox" data-hint="show" ${settings.hints.show ? 'checked' : ''} /></label>
      <div class="field-label">Split what's left</div>
      <div class="chips">
        ${[[30, '30 min'], [60, '1 hr'], [120, '2 hrs'], [180, '3 hrs'], [240, '4 hrs']].map(([v, label]) => `
          <label class="chip-toggle"><input type="checkbox" data-hint="interval" value="${v}" ${settings.hints.intervals.includes(v) ? 'checked' : ''} /><span>${label}</span></label>`).join('')}
      </div>
      <div class="field-label">Sets of</div>
      <div class="chips">
        ${[10, 15, 20, 25, 50].map((v) => `
          <label class="chip-toggle"><input type="checkbox" data-hint="set" value="${v}" ${settings.hints.sets.includes(v) ? 'checked' : ''} /><span>${v}</span></label>`).join('')}
      </div>
      <div class="form">
        <div class="two">
          <label>Day starts<input type="time" data-hint="wake" value="${settings.hints.wake}" /></label>
          <label>Day ends<input type="time" data-hint="bed" value="${settings.hints.bed}" /></label>
        </div>
      </div>
      <div class="muted small">Hints spread your remaining reps over the time left until your day ends.</div>
    </section>
    <h2 class="section-title">Sound & effects</h2>
    <section class="card">
      <label class="toggle"><span>Sound effects</span><input type="checkbox" data-setting="sfx" ${settings.sfx ? 'checked' : ''} /></label>
      <label class="toggle"><span>Camera: say rep count out loud</span><input type="checkbox" data-setting="voice" ${settings.voice ? 'checked' : ''} /></label>
      <label class="toggle"><span>Camera: beep on each rep</span><input type="checkbox" data-setting="beep" ${settings.beep ? 'checked' : ''} /></label>
    </section>
    ${standalone ? '' : `
      <h2 class="section-title">Install</h2>
      <section class="card">
        ${installPrompt ? '<button class="btn primary" data-act="install">Install app</button>' : isIOS
          ? '<div>In Safari, tap <b>Share</b> then <b>Add to Home Screen</b>.</div>'
          : '<div>Open your browser menu and tap <b>Install app</b> or <b>Add to Home screen</b>.</div>'}
      </section>`}
    <h2 class="section-title">Data</h2>
    <section class="card stack">
      <div class="muted small">Your data stays on this phone. Export a backup now and then.</div>
      <button class="btn" data-act="export">Export backup</button>
      <label class="btn">Import backup<input type="file" accept="application/json,.json" data-input="import" hidden /></label>
      <button class="btn danger-btn" data-act="reset">Erase all data</button>
    </section>
    <p class="muted small center">Pushup Tracker · v1</p>`;
}

function onboardingView(state) {
  return `
    <div class="onboard">
      <img class="logo" src="./icons/icon-192.png" alt="" />
      <h1>Pushup Tracker</h1>
      <p class="muted">Set a goal. Log reps with one tap or let your camera count them. We'll tell you exactly what you need each day to stay on track.</p>
      ${goalForm(state.settings, "Let's go")}
    </div>`;
}

function render() {
  const state = store.get();
  setFx({ sound: state.settings.sfx });
  if (!state.onboarded) {
    app.innerHTML = `<main class="view enter">${onboardingView(state)}</main>`;
    return;
  }
  const view = tab === 'stats' ? statsView(state) : tab === 'settings' ? settingsView(state) : todayView(state);
  app.innerHTML = `
    <main class="view ${enterAnim ? 'enter' : ''}">${view}</main>
    <nav class="tabs">
      ${[['today', 'Today'], ['stats', 'Progress'], ['settings', 'Settings']].map(([id, label]) => `
        <button class="tab ${tab === id ? 'active' : ''}" data-tab="${id}">${ICONS[id]}<span>${label}</span></button>`).join('')}
    </nav>`;
  enterAnim = false;
  animateIn();
}

// Moves the ring and bars from their last shown values to the new ones.
function animateIn() {
  const ringEl = app.querySelector('.ring');
  if (ringEl) {
    const to = Number(ringEl.dataset.value);
    const fg = ringEl.querySelector('.ring-fg');
    const from = ringShown;
    ringShown = to;
    countUp(ringEl.querySelector('.ring-value'), from, to);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      fg.style.strokeDashoffset = fg.dataset.to;
      ringEl.classList.toggle('done', ringEl.dataset.done === 'true');
      if (to > from && from > 0) {
        ringEl.classList.remove('bump');
        void ringEl.offsetWidth;
        ringEl.classList.add('bump');
      }
    }));
  }
  for (const el of app.querySelectorAll('[data-bar]')) {
    barShown[el.dataset.bar] = Number(el.dataset.to);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.width = `${el.dataset.to}%`; }));
  }
}

// ---------- UI helpers ----------

function toast(message, action) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.innerHTML = `<span>${message}</span>${action ? `<button class="link">${action.label}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { action.run(); el.classList.remove('show'); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

function confirmSheet(message, okLabel) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'sheet-backdrop';
    el.innerHTML = `<div class="sheet"><p>${message}</p><div class="two">
      <button class="btn" data-r="0">Cancel</button><button class="btn danger-btn" data-r="1">${okLabel}</button></div></div>`;
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.dataset.r) {
        el.remove();
        resolve(e.target.dataset.r === '1');
      }
    });
    document.body.appendChild(el);
  });
}

function snapshot() {
  const { entries, settings } = store.get();
  const today = dateKey();
  const byDay = totalsByDay(entries);
  let bestBeforeToday = 0;
  for (const [d, n] of byDay) if (d !== today && n > bestBeforeToday) bestBeforeToday = n;
  return {
    today: byDay.get(today) || 0,
    all: entries.reduce((s, e) => s + e.count, 0),
    goal: pace(entries, settings.goal, today),
    daily: dailyGoalOf(settings),
    bestBeforeToday,
  };
}

// Center of an element (or the ring) in viewport coords, for effects.
function originOf(el) {
  const r = (el || app.querySelector('.ring') || app).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Logs reps and plays feedback, scaled to what was achieved.
function logReps(count, source, origin) {
  const before = snapshot();
  const entry = store.addReps(count, source);
  if (!entry) return;
  const after = snapshot();
  const { x, y } = origin || originOf();
  if (source === 'quick') app.querySelector(`[data-act="add"][data-n="${count}"]`)?.classList.add('hit');

  floatText(`+${fmt(count)}`, x, y - 20, count >= 50 ? 'big' : '');
  burst(x, y, { count: Math.min(60, 10 + Math.round(count / 2)), power: 5 + Math.min(6, count / 20) });
  sfx('pop', count);
  haptic(count >= 50 ? [15, 30, 25] : 12);
  toast(`+${fmt(count)} logged`, {
    label: 'Undo',
    run: () => {
      store.removeEntry(entry.id);
      sfx('undo');
    },
  });

  // Biggest achievement wins; one popup at a time.
  const g0 = before.goal;
  const g1 = after.goal;
  const quarter = (p) => Math.floor(p / 25);
  setTimeout(() => {
    if (g1.started && g0.done < g1.target && g1.done >= g1.target) {
      celebrate({ icon: '🏆', title: 'GOAL COMPLETE', subtitle: `${fmt(g1.target)} pushups. Legend.`, level: 'big' });
    } else if (Math.floor(before.all / 1000) < Math.floor(after.all / 1000)) {
      celebrate({ icon: '🎉', title: `${fmt(Math.floor(after.all / 1000) * 1000)} pushups`, subtitle: 'All-time milestone unlocked', level: 'big' });
    } else if (g1.started && quarter(g1.percent) > quarter(g0.percent) && quarter(g1.percent) < 4) {
      const q = quarter(g1.percent);
      celebrate({ icon: q === 2 ? '⛰️' : '🚀', title: q === 2 ? 'Halfway there!' : `${q * 25}% of your goal`, subtitle: `${fmt(g1.remaining)} to go`, level: 'big' });
    } else if (before.today < after.daily && after.today >= after.daily) {
      const days = streak(store.get().entries, after.daily);
      celebrate({ icon: '🔥', title: 'Daily goal smashed!', subtitle: days > 1 ? `${days} day streak` : 'Come back tomorrow to start a streak' });
    } else if (before.bestBeforeToday > 0 && before.today <= before.bestBeforeToday && after.today > before.bestBeforeToday) {
      celebrate({ icon: '💪', title: 'New personal best!', subtitle: `${fmt(after.today)} in one day`, sound: 'pb' });
    }
  }, 250);
}

// ---------- Events ----------

app.addEventListener('click', async (ev) => {
  const tabBtn = ev.target.closest('[data-tab]');
  if (tabBtn) {
    if (tabBtn.dataset.tab === tab) return;
    if (tab === 'today') ringShown = 0; // refill the ring when coming back
    tab = tabBtn.dataset.tab;
    enterAnim = true;
    haptic(6);
    render();
    window.scrollTo(0, 0);
    return;
  }
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;

  if (act === 'add') logReps(Number(el.dataset.n), 'quick', originOf(el));
  if (act === 'undo') {
    const removed = store.undoLast();
    if (removed) {
      sfx('undo');
      toast(`Removed ${fmt(removed.count)}`);
    }
  }
  if (act === 'del') {
    sfx('undo');
    store.removeEntry(el.dataset.id);
  }
  if (act === 'camera') {
    el.disabled = true;
    try {
      const { openCamera } = await import('./camera.js');
      openCamera({ settings: store.get().settings, onSave: (n) => logReps(n, 'camera') });
    } catch {
      toast('Could not load the camera counter. Check your connection.');
    } finally {
      el.disabled = false;
    }
  }
  if (act === 'install' && installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    render();
  }
  if (act === 'export') {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pushups-${dateKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  if (act === 'reset' && await confirmSheet('Erase all pushups and settings? This cannot be undone.', 'Erase')) {
    store.reset();
    tab = 'today';
  }
});

app.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const data = new FormData(form);
  if (form.dataset.form === 'custom') {
    const n = Math.round(Number(data.get('n')));
    if (n > 0 && n <= 2000) {
      logReps(n, 'custom', originOf(form.querySelector('button')));
    } else {
      shake(form);
      haptic([20, 40, 20]);
      toast('Enter a number from 1 to 2000');
    }
    return;
  }
  if (form.dataset.form === 'goal') {
    const target = Math.round(Number(data.get('target')));
    const startDate = data.get('startDate');
    const endDate = data.get('endDate');
    if (!(target > 0) || !startDate || !endDate || endDate < startDate) {
      shake(form);
      toast('End date must be after the start date');
      return;
    }
    const first = !store.get().onboarded;
    store.updateSettings({ goal: { target, startDate, endDate }, dailyGoal: Math.max(0, Math.round(Number(data.get('dailyGoal')) || 0)) });
    if (first) {
      enterAnim = true;
      store.setOnboarded();
      celebrate({ icon: '💥', title: "Let's get it!", subtitle: `${fmt(target)} pushups. Day one starts now.` });
    } else {
      sfx('pop', 20);
      toast('Goal saved');
    }
  }
});

app.addEventListener('change', async (ev) => {
  const key = ev.target.dataset.setting;
  if (key) store.updateSettings({ [key]: ev.target.checked });
  const hintKey = ev.target.dataset.hint;
  if (hintKey) {
    const h = { ...store.get().settings.hints };
    if (hintKey === 'show') h.show = ev.target.checked;
    if (hintKey === 'interval' || hintKey === 'set') {
      const field = hintKey === 'interval' ? 'intervals' : 'sets';
      const v = Number(ev.target.value);
      h[field] = ev.target.checked ? [...new Set([...h[field], v])] : h[field].filter((x) => x !== v);
    }
    if ((hintKey === 'wake' || hintKey === 'bed') && ev.target.value) h[hintKey] = ev.target.value;
    haptic(6);
    store.updateSettings({ hints: h });
  }
  if (ev.target.dataset.input === 'import') {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      store.importJSON(await file.text());
      toast('Backup imported');
    } catch (err) {
      toast(esc(err.message || 'Import failed'));
    }
  }
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (tab === 'settings') render();
});

// Keep hints current as time passes, without a full re-render (keeps typed input intact).
function refreshHints() {
  const el = app.querySelector('[data-hints]');
  if (el) el.innerHTML = hintsInner(store.get());
}
setInterval(() => {
  if (document.visibilityState === 'visible') refreshHints();
}, 60000);

// Re-render when the day rolls over while the app stays open.
let lastDay = dateKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshHints();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && dateKey() !== lastDay) {
    lastDay = dateKey();
    render();
  }
});

store.subscribe(render);
render();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
