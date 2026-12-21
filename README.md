# Pushup Tracker

Installable mobile web app (PWA) for daily pushups.

- Progress ring for today, pace vs. your goal ("X ahead/behind", "do N more today", "need N/day")
- Quick log: +5 / +25 / +50 / +100, custom amount, undo
- Camera rep counter (MediaPipe Pose, runs on-device, nothing uploaded)
- Progress: streak, avg/day, best day, 14-day chart, history
- Works offline. Data lives in the phone's local storage; export/import JSON backups in Settings.

## Commands

```bash
npm install
npm run dev      # local dev at http://localhost:5173
npm run phone    # https on your LAN so you can test the camera on your phone (accept the cert warning)
npm test         # unit tests (stats + rep counter)
npm run build    # production build to dist/
npm run icons    # regenerate PNG icons
```

## Install on your phone

Every push to `main` builds and deploys to GitHub Pages.

- **iPhone:** open the site in Safari → Share → Add to Home Screen.
- **Android:** open in Chrome → menu → Install app.

## Camera tips

Prop the phone on the floor about 2 m away, side-on to you (landscape works best). Side view uses the elbow angle; front view (facing the phone) uses shoulder height and auto-calibrates. Use the −1 / +1 buttons to fix a miscount before saving.

## Layout

- `src/main.js` UI and events
- `src/store.js` localStorage data
- `src/stats.js` pace/streak math (pure, tested)
- `src/counter.js` rep counting state machine (pure, tested)
- `src/camera.js` camera + MediaPipe, lazy-loaded
- `public/sw.js` offline cache
- `public/models/` pose model; `public/mediapipe/` wasm is copied from node_modules at dev/build time
