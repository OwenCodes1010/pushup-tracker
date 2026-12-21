// Camera rep counting. Lazy-loaded so the main app stays small.
import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { RepCounter } from './counter.js';
import { track } from './analytics.js';

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28]];
const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

let landmarkerPromise;

function getLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(new URL('mediapipe', document.baseURI).href);
      const options = (delegate) => ({
        baseOptions: { modelAssetPath: new URL('models/pose_landmarker_lite.task', document.baseURI).href, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
      });
      try {
        return await PoseLandmarker.createFromOptions(fileset, options('GPU'));
      } catch {
        return await PoseLandmarker.createFromOptions(fileset, options('CPU'));
      }
    })().catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

export function openCamera({ settings, onSave }) {
  const root = document.createElement('div');
  root.className = 'cam';
  root.innerHTML = `
    <canvas class="cam-canvas"></canvas>
    <video playsinline muted class="cam-video"></video>
    <div class="cam-top">
      <button class="icon-btn" data-act="close" aria-label="Close">✕</button>
      <span class="chip" data-el="mode">Starting…</span>
      <button class="icon-btn" data-act="flip" aria-label="Switch camera">⟲</button>
    </div>
    <div class="cam-center">
      <div class="cam-count" data-el="count">0</div>
      <div class="cam-msg" data-el="msg">Loading pose model…</div>
      <div class="cam-depth"><div data-el="depth"></div></div>
    </div>
    <div class="cam-tip" data-el="tip">Prop your phone on the floor about 2 m away, side-on to you. Make sure your shoulders, elbows and wrists are visible.</div>
    <div class="cam-bottom">
      <button class="btn ghost small" data-act="minus" aria-label="Remove one rep">−1</button>
      <button class="btn primary" data-act="save">Save 0 reps</button>
      <button class="btn ghost small" data-act="plus" aria-label="Add one rep">+1</button>
    </div>`;
  document.body.appendChild(root);

  const $ = (sel) => root.querySelector(`[data-el="${sel}"]`);
  const video = root.querySelector('video');
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const saveBtn = root.querySelector('[data-act="save"]');

  const counter = new RepCounter();
  let adjust = 0;
  let facing = 'user';
  let stream = null;
  let raf = 0;
  let running = true;
  let lastVideoTime = -1;
  let lastReps = 0;
  let wakeLock = null;
  let audio = null;
  const openedAt = performance.now();

  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    audio = null;
  }

  const total = () => Math.max(0, counter.reps + adjust);

  function renderCount() {
    $('count').textContent = total();
    saveBtn.textContent = `Save ${total()} rep${total() === 1 ? '' : 's'}`;
  }

  function beep() {
    if (!audio || !settings.beep) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.15);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.15);
  }

  function say(n) {
    if (!settings.voice || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(n));
    u.rate = 1.2;
    speechSynthesis.speak(u);
  }

  async function startStream() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }

  function draw(lm) {
    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    if (facing === 'user') {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);
    if (lm) {
      ctx.lineWidth = Math.max(3, w / 160);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      for (const [a, b] of BONES) {
        if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue;
        ctx.beginPath();
        ctx.moveTo(lm[a].x * w, lm[a].y * h);
        ctx.lineTo(lm[b].x * w, lm[b].y * h);
        ctx.stroke();
      }
      ctx.fillStyle = '#ff6b2c';
      for (const i of JOINTS) {
        if ((lm[i].visibility ?? 1) < 0.4) continue;
        ctx.beginPath();
        ctx.arc(lm[i].x * w, lm[i].y * h, Math.max(4, w / 110), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function loop(landmarker) {
    if (!running) return;
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const now = performance.now();
      const result = landmarker.detectForVideo(video, now);
      const lm = result.landmarks?.[0];
      const s = counter.update(lm, video.videoWidth / video.videoHeight, now);
      draw(lm);
      $('msg').textContent = s.message;
      $('mode').textContent = s.tracking ? (s.mode === 'side' ? 'Side view' : 'Front view') : 'Searching…';
      $('mode').classList.toggle('ok', s.tracking);
      $('depth').style.width = `${Math.round(s.progress * 100)}%`;
      $('depth').classList.toggle('deep', s.phase === 'down');
      if (s.reps !== lastReps) {
        lastReps = s.reps;
        $('tip').hidden = true;
        renderCount();
        beep();
        say(total());
        const el = $('count');
        el.classList.remove('pop');
        void el.offsetWidth;
        el.classList.add('pop');
      }
    }
    raf = requestAnimationFrame(() => loop(landmarker));
  }

  function close(saved = false) {
    if (!running) return;
    track('camera_session', {
      count: total(),
      saved,
      mode: counter.mode,
      duration_sec: Math.round((performance.now() - openedAt) / 1000),
      source: adjust ? 'adjusted' : 'auto',
    });
    running = false;
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    wakeLock?.release().catch(() => {});
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    audio?.close().catch(() => {});
    document.removeEventListener('visibilitychange', onVisibility);
    root.remove();
  }

  async function onVisibility() {
    if (document.visibilityState === 'visible' && running && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen').catch(() => null);
    }
  }
  document.addEventListener('visibilitychange', onVisibility);

  root.addEventListener('click', async (ev) => {
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') close();
    if (act === 'plus') { adjust++; renderCount(); }
    if (act === 'minus' && total() > 0) { adjust--; renderCount(); }
    if (act === 'save') {
      const n = total();
      close(n > 0);
      if (n > 0) onSave(n);
    }
    if (act === 'flip') {
      facing = facing === 'user' ? 'environment' : 'user';
      try {
        await startStream();
      } catch {
        $('msg').textContent = 'Could not switch camera';
      }
    }
  });

  (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no camera access. Open the app over https.');
      const [landmarker] = await Promise.all([getLandmarker(), startStream()]);
      if (!running) return;
      onVisibility();
      $('msg').textContent = 'Start at the top, arms straight';
      loop(landmarker);
    } catch (err) {
      if (!running) return;
      const denied = err?.name === 'NotAllowedError';
      $('mode').textContent = 'Error';
      track('camera_error', { source: denied ? 'permission_denied' : (err?.name || 'unknown') });
      $('msg').textContent = denied ? 'Camera permission denied. Allow camera access in your browser settings.' : (err?.message || 'Could not start camera');
    }
  })();

  return { close };
}
