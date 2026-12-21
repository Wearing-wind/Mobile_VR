/* Mobile VR — HUD chrome: menu sheet, palm launcher ring, action registry. */
import {$, ico, S} from './state.js?v=10';

export const acts = {};   // every module registers its actions here
export const menu = $('#menu');

/* ---------- micro-sfx: tiny glass blips on interaction ---------- */
let actx;
export function blip(f = 560, dur = .07, vol = .06){
  try{
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(vol, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + dur);
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + dur);
  }catch{}
}

export function toggleMenu(v){ const opening = menu.hidden; menu.hidden = v === undefined ? !menu.hidden : !v; if (opening && !menu.hidden) blip(480); }

export function run(b){
  b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 180);
  const inRing = !!b.closest('#ring');
  const f = acts[b.dataset.act]; if (f) f(b);
  if (S.onUserAction) S.onUserAction(b.dataset.act);
  if (inRing) hideRing();
}

/* ---------- palm launcher: open palm -> frosted app ring around your hand ---------- */
const APPS = [
  ['YouTube', ico('i-yt'), '#ff4d4d', 'ytHere'], ['Browser', ico('i-globe'), '#4d8dff', 'webHere'],
  ['Spotify', ico('i-spotify'), '#1db954', 'spotify'], ['Maps', ico('i-pin'), '#34a853', 'maps'],
  ['Keyboard', ico('i-keyboard'), '#8a92a8', 'kb'], ['Draw', ico('i-pen'), '#ff4f9a', 'draw'],
  ['Pop game', ico('i-game'), '#ffb020', 'game'], ['3D', ico('i-cube'), '#14b8d6', 'obj'],
  ['Space', ico('i-star'), '#8b6bff', 'worldT'], ['Weather', ico('i-sun'), '#f5a623', 'wxHere'],
  ['Instagram', ico('i-at'), '#d62976', 'ext', 'https://instagram.com'],
  ['X', 'X', '#3a3f4d', 'ext', 'https://x.com'],
  ['Stocks', ico('i-chart'), '#0f9d58', 'stHere'], ['Netflix', 'N', '#c11119', 'ext', 'https://www.netflix.com'],
  ['Snapshot', ico('i-camera'), '#ff7a1a', 'snap'], ['Desktop', ico('i-game'), '#4a6fdc', 'psHere'],
  ['Settings', ico('i-gear'), '#6b7285', 'menu']
];
const ringEl = $('#ring');
ringEl.innerHTML = APPS.map(([n, ic, c, a, u], i) => {
  const ang = -Math.PI / 2 + i * Math.PI * 2 / APPS.length, R = 152;
  return `<button class="app" data-act="${a}" ${u ? `data-u="${u}"` : ''} style="--tint:${c};animation-delay:${i * 18}ms">${ic}<span>${n}</span></button>`;
}).join('') + `<button class="app rclose" data-act="ringClose" style="--tint:#8a92a8">${ico('i-close')}<span>Close</span></button>`;

let ringOn = false, ringKeep = 0, ringX = 0, ringY = 0;
export const ringVisible = () => ringOn;
export function showRing(x, y){
  blip(720);
  ringOn = true; ringKeep = 3.5; ringEl.hidden = false; ringX = x; ringY = y; ringAt(x, y, 1);
}
export function hideRing(){ ringOn = false; ringEl.hidden = true; }
export function ringAt(x, y, k = .35){
  const R = 185;
  x = Math.min(Math.max(x, R), S.W - R); y = Math.min(Math.max(y, R + 40), S.H - R - 20);
  ringX += (x - ringX) * k; ringY += (y - ringY) * k;
  ringEl.style.transform = `translate(${ringX}px,${ringY}px)`;
}
export function ringTick(dt){
  if (ringOn){ ringKeep -= dt; if (ringKeep <= 0) hideRing(); }
}
export function ringKeepAlive(){ if (ringOn) ringKeep = 2.5; }

Object.assign(acts, {
  menu: () => toggleMenu(), close: () => toggleMenu(false), ringClose: () => hideRing(),
  ext: e => { const w = window.open(e.dataset.u, '_blank'); if (!w) toast('Tap that icon with your finger to open it (it leaves Mobile VR)'); }
});
