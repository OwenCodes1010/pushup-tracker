import './style.css';
import { store } from './store.js';
import { dateKey, daysBetween, pace, streak, bestDay, lastNDays, dailyGoalOf, autoDailyGoal, totalsByDay } from './stats.js';
import { track } from './analytics.js';

const app = document.getElementById('app');
let tab = 'today';
let installPrompt = null;
let toastTimer = 0;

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

// ---------- Views ----------

function ring(value, goal) {
  const r = 88;
  const c = 2 * Math.PI * r;
  const pct = goal > 0 ? Math.min(1, value / goal) : 0;
  return `
    <div class="ring ${pct >= 1 ? 'done' : ''}">
      <svg viewBox="0 0 200 200">
        <circle cx="100" cy="100" r="${r}" class="ring-bg"/>
        <circle cx="100" cy="100" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/>
      </svg>
      <div class="ring-label">
        <div class="ring-value">${fmt(value)}</div>
        <div class="ring-sub">of ${fmt(goal)} today</div>
      </div>
    </div>`;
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
      <div class="bar"><div style="width:${p.percent}%"></div><i style="left:${Math.min(100, (p.expectedByTonight / p.target) * 100)}%"></i></div>
      <div class="bar-legend"><span>${fmt(p.done)} done</span><span>${p.percent.toFixed(1)}%</span></div>
    </section>`;
}

function todayView(state) {
  const { settings, entries } = state;
  const today = dateKey();
  const p = pace(entries, settings.goal, today);
  const daily = dailyGoalOf(settings);
  const todays = entries.filter((e) => e.date === today).slice().reverse();
  return `
    <header class="top">
      <h1>Today</h1>
      <span class="muted">${fmtDate(today, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
    </header>
    ${ring(p.todayCount, daily)}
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
      <div class="bar"><div style="width:${p.percent}%"></div><i style="left:${Math.min(100, (p.expectedByTonight / p.target) * 100)}%"></i></div>
      <div class="bar-legend"><span>${p.percent.toFixed(1)}% · ${fmt(p.remaining)} to go</span><span>${p.daysLeftInclToday} days left</span></div>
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
        ${days.map((d) => `
          <div class="col ${d.count >= daily ? 'hit' : ''} ${d.date === today ? 'now' : ''}" title="${fmtDate(d.date)}: ${d.count}">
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
    <h2 class="section-title">Camera counter</h2>
    <section class="card">
      <label class="toggle"><span>Say rep count out loud</span><input type="checkbox" data-setting="voice" ${settings.voice ? 'checked' : ''} /></label>
      <label class="toggle"><span>Beep on each rep</span><input type="checkbox" data-setting="beep" ${settings.beep ? 'checked' : ''} /></label>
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
  if (!state.onboarded) {
    app.innerHTML = `<main class="view">${onboardingView(state)}</main>`;
    return;
  }
  const view = tab === 'stats' ? statsView(state) : tab === 'settings' ? settingsView(state) : todayView(state);
  app.innerHTML = `
    <main class="view">${view}</main>
    <nav class="tabs">
      ${[['today', 'Today'], ['stats', 'Progress'], ['settings', 'Settings']].map(([id, label]) => `
        <button class="tab ${tab === id ? 'active' : ''}" data-tab="${id}">${ICONS[id]}<span>${label}</span></button>`).join('')}
    </nav>`;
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

function todayTotal() {
  const today = dateKey();
  return store.get().entries.reduce((s, e) => s + (e.date === today ? e.count : 0), 0);
}

function logged(entry) {
  if (!entry) return;
  track('reps_logged', { count: entry.count, source: entry.source });
  const daily = dailyGoalOf(store.get().settings);
  const after = todayTotal();
  if (after >= daily && after - entry.count < daily) track('daily_goal_hit', { count: after, daily_goal: daily });
  navigator.vibrate?.(15);
  toast(`+${fmt(entry.count)} logged`, { label: 'Undo', run: () => store.removeEntry(entry.id) });
}

// ---------- Events ----------

app.addEventListener('click', async (ev) => {
  const tabBtn = ev.target.closest('[data-tab]');
  if (tabBtn) {
    tab = tabBtn.dataset.tab;
    track('tab_view', { tab });
    render();
    window.scrollTo(0, 0);
    return;
  }
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;

  if (act === 'add') logged(store.addReps(Number(el.dataset.n), 'quick'));
  if (act === 'undo') {
    const removed = store.undoLast();
    if (removed) {
      track('reps_removed', { count: removed.count, source: removed.source });
      toast(`Removed ${fmt(removed.count)}`);
    }
  }
  if (act === 'del') {
    const entry = store.get().entries.find((e) => e.id === el.dataset.id);
    if (entry) track('reps_removed', { count: entry.count, source: entry.source });
    store.removeEntry(el.dataset.id);
  }
  if (act === 'camera') {
    track('camera_open');
    el.disabled = true;
    try {
      const { openCamera } = await import('./camera.js');
      openCamera({ settings: store.get().settings, onSave: (n) => logged(store.addReps(n, 'camera')) });
    } catch {
      toast('Could not load the camera counter. Check your connection.');
    } finally {
      el.disabled = false;
    }
  }
  if (act === 'install' && installPrompt) {
    installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => null);
    track('install_prompt', { source: choice?.outcome || 'unknown' });
    installPrompt = null;
    render();
  }
  if (act === 'export') {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pushups-${dateKey()}.json`;
    a.click();
    track('backup_export');
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  if (act === 'reset' && await confirmSheet('Erase all pushups and settings? This cannot be undone.', 'Erase')) {
    track('data_reset');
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
    if (n > 0 && n <= 2000) logged(store.addReps(n, 'custom'));
    else toast('Enter a number from 1 to 2000');
    return;
  }
  if (form.dataset.form === 'goal') {
    const target = Math.round(Number(data.get('target')));
    const startDate = data.get('startDate');
    const endDate = data.get('endDate');
    if (!(target > 0) || !startDate || !endDate || endDate < startDate) {
      toast('End date must be after the start date');
      return;
    }
    const first = !store.get().onboarded;
    store.updateSettings({ goal: { target, startDate, endDate }, dailyGoal: Math.max(0, Math.round(Number(data.get('dailyGoal')) || 0)) });
    track('goal_set', {
      goal_target: target,
      goal_days: daysBetween(startDate, endDate) + 1,
      daily_goal: dailyGoalOf(store.get().settings),
      source: first ? 'onboarding' : 'settings',
    });
    if (first) store.setOnboarded();
    else toast('Goal saved');
  }
});

app.addEventListener('change', async (ev) => {
  const key = ev.target.dataset.setting;
  if (key) {
    store.updateSettings({ [key]: ev.target.checked });
    track('setting_changed', { source: `${key}_${ev.target.checked ? 'on' : 'off'}` });
  }
  if (ev.target.dataset.input === 'import') {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      store.importJSON(await file.text());
      track('backup_import', { count: store.get().entries.length });
      toast('Backup imported');
    } catch (err) {
      toast(esc(err.message || 'Import failed'));
    }
  }
});

window.addEventListener('appinstalled', () => track('app_installed'));

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (tab === 'settings') render();
});

// Re-render when the day rolls over while the app stays open.
let lastDay = dateKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && dateKey() !== lastDay) {
    lastDay = dateKey();
    render();
  }
});

store.subscribe(render);
render();

// One-time context per launch: installed app vs browser, and which screen opened.
track('app_open', {
  source: matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'installed' : 'browser',
  tab: store.get().onboarded ? 'today' : 'onboarding',
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
