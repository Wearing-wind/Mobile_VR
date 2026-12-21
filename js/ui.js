/* Mobile VR — HUD chrome: menu sheet, palm launcher ring, action registry. */
import {$, ico, S} from './state.js?v=15';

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
  ['Space', ico('i-star'), '#8b6bff', 'worldT'], ['My 360', ico('i-cube'), '#2dd4bf', 'pano360'], ['Weather', ico('i-sun'), '#f5a623', 'wxHere'],
  ['Instagram', ico('i-at'), '#d62976', 'ext', 'https://instagram.com'],
  ['X', 'X', '#3a3f4d', 'ext', 'https://x.com'],
  ['Stocks', ico('i-chart'), '#0f9d58', 'stHere'], ['Netflix', 'N', '#c11119', 'ext', 'https://www.netflix.com'],
  ['Snapshot', ico('i-camera'), '#ff7a1a', 'snap'], ['Desktop', ico('i-game'), '#4a6fdc', 'psHere'],
  ['Settings', ico('i-gear'), '#6b7285', 'menu']
];
const ringEl = $('#ring');
const hub = document.createElement('div');
hub.className = 'ring-hub';
hub.innerHTML = `<span class="ring-hub-label">Open palm</span>`;
ringEl.appendChild(hub);
ringEl.innerHTML += APPS.map(([n, ic, c, a, u], i) => {
  const ang = -Math.PI / 2 + i * Math.PI * 2 / APPS.length, R = 168;
  return `<button class="app" data-act="${a}" ${u ? `data-u="${u}"` : ''} data-name="${n}" style="--tint:${c};--i:${i};--d:${60 + i * 26}ms;left:${(Math.cos(-Math.PI / 2 + i * Math.PI * 2 / APPS.length) * 168).toFixed(1)}px;top:${(Math.sin(-Math.PI / 2 + i * Math.PI * 2 / APPS.length) * 168).toFixed(1)}px">${ic}<span>${n}</span></button>`;
}).join('') + `<button class="app rclose" data-act="ringClose" data-name="Close" style="--tint:#8a92a8;--i:${APPS.length};--d:${60 + APPS.length * 26}ms;left:0;top:0">${ico('i-close')}<span>Close</span></button>`;

/* nearest-app highlight: laser / finger hover lights the bubble and names it in the hub */
ringEl.addEventListener('pointerover', e => {
  const b = e.target.closest('.app'); if (!b) return;
  ringEl.querySelectorAll('.app.hot').forEach(x => x.classList.remove('hot'));
  b.classList.add('hot');
  hub.querySelector('.ring-hub-label').textContent = b.dataset.name || '';
  blip(880, .05, .035);
});

let ringOn = false, ringKeep = 0, ringX = 0, ringY = 0;
export const ringVisible = () => ringOn;
export function showRing(x, y){
  blip(720);
  ringOn = true; ringKeep = 3.5; ringX = x; ringY = y;
  ringEl.hidden = false; ringEl.classList.remove('out'); void ringEl.offsetWidth; ringEl.classList.add('in');
  ringAt(x, y, 1);
}
export function hideRing(){
  if (ringOn){ blip(420, .06, .04); }
  ringOn = false; ringEl.classList.remove('in'); ringEl.classList.add('out');
  setTimeout(() => { if (!ringOn) ringEl.hidden = true; }, 240);
}
export function ringAt(x, y, k = .35){
  const R = 205;
  x = Math.min(Math.max(x, R), S.W - R); y = Math.min(Math.max(y, R + 40), S.H - R - 20);
  ringX += (x - ringX) * k; ringY += (y - ringY) * k;
  // shrink the whole ring on small viewports so no bubble ever clips
  const fit = Math.min(1, (S.H - 96) / 470, (S.W - 30) / 470);
  ringEl.style.transform = `translate(${ringX}px,${ringY}px) scale(${fit.toFixed(3)})`;
}
export function ringTick(dt){
  if (ringOn){ ringKeep -= dt; if (ringKeep <= 0) hideRing(); }
}
export function ringKeepAlive(){ if (ringOn) ringKeep = 2.5; }

Object.assign(acts, {
  menu: () => toggleMenu(), close: () => toggleMenu(false), ringClose: () => hideRing(),
  ext: e => { const w = window.open(e.dataset.u, '_blank'); if (!w) toast('Tap that icon with your finger to open it (it leaves Mobile VR)'); }
});
