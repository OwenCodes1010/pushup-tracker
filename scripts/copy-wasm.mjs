// Copies MediaPipe's wasm runtime into public/ so the app self-hosts it (works offline, no CDN).
import { mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url));
const out = fileURLToPath(new URL('../public/mediapipe/', import.meta.url));
mkdirSync(out, { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync(src + f, out + f);
console.log('Copied MediaPipe wasm to public/mediapipe');
