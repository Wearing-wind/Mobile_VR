/* Mobile VR — HUD chrome: menu sheet, palm launcher ring, action registry. */
import {$, ico, S} from './state.js?v=25';

export const acts = {};   // every module registers its actions here
export const menu = $('#menu');

/* ---------- micro-sfx: tiny glass blips on interaction ---------- */
let actx;
export function blip(f = 560, dur = .07, vol = .06, pan = 0){
  vol *= (S.sfxVol ?? 1);
  try{
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(vol, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + dur);
    o.connect(g);
    if (actx.createStereoPanner){ const p = actx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan * 2 - 1)); g.connect(p); p.connect(actx.destination); }
    else g.connect(actx.destination);
    o.start(); o.stop(actx.currentTime + dur);
  }catch{}
}

/* air whoosh: band-swept noise for dock / undock */
export function whoosh(up = true){
  try{
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const dur = .34, sr = actx.sampleRate, len = Math.floor(sr * dur);
    const buf = actx.createBuffer(1, len, sr), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++){ d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / len); }
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.1;
    const f0 = up ? 240 : 900, f1 = up ? 900 : 240;
    bp.frequency.setValueAtTime(f0, actx.currentTime);
    bp.frequency.exponentialRampToValueAtTime(f1, actx.currentTime + dur);
    const g = actx.createGain(); g.gain.value = .11 * (S.sfxVol ?? 1);
    src.connect(bp); bp.connect(g); g.connect(actx.destination);
    src.start();
  }catch{}
}

export function toggleMenu(v){ const opening = menu.hidden; menu.hidden = v === undefined ? !menu.hidden : !v; if (opening && !menu.hidden) blip(480); }

export function run(b){
  b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 180);
  const inRing = !!b.closest('#ring');
  if (inRing && b.dataset.act && b.dataset.act !== 'ringClose') noteUse(b.dataset.act);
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
/* usage memory: apps you actually open drift toward the ring top (where your palm opens) */
const USE_KEY = 'skv-appuse-v1';
let useCounts = {};
try { useCounts = JSON.parse(localStorage.getItem(USE_KEY) || '{}'); } catch {}
function noteUse(act){
  useCounts[act] = (useCounts[act] || 0) + 1;
  try { localStorage.setItem(USE_KEY, JSON.stringify(useCounts)); } catch {}
  rebuildRing();
}
function ringOrder(){
  const idx = APPS.map((a, i) => i);
  idx.sort((a, b) => (useCounts[APPS[b][3]] || 0) - (useCounts[APPS[a][3]] || 0));
  return idx;
}
function rebuildRing(){
  const hub = ringEl.querySelector('.ring-hub');
  ringEl.innerHTML = '';
  if (hub) ringEl.appendChild(hub);
  const order = ringOrder();
  order.forEach((ai, slot) => {
    const [n, ic, c, a, uu] = APPS[ai];
    const b = document.createElement('button');
    b.className = 'app';
    b.dataset.act = a; if (uu) b.dataset.u = uu;
    b.dataset.name = n;
    const ang = -Math.PI / 2 + slot * Math.PI * 2 / (APPS.length + 1), R = 168;
    b.style.cssText = `--tint:${c};--i:${slot};--d:${60 + slot * 22}ms;left:${(Math.cos(ang) * R).toFixed(1)}px;top:${(Math.sin(ang) * R).toFixed(1)}px`;
    b.innerHTML = `${ic}<span>${n}</span>`;
    ringEl.appendChild(b);
  });
  const x = document.createElement('button');
  x.className = 'app rclose'; x.dataset.act = 'ringClose'; x.dataset.name = 'Close';
  x.style.cssText = `--tint:#8a92a8;--i:${APPS.length};--d:${60 + APPS.length * 22}ms;left:0;top:0`;
  x.innerHTML = `${ico('i-close')}<span>Close</span>`;
  ringEl.appendChild(x);
}
const hub = document.createElement('div');
hub.className = 'ring-hub';
hub.innerHTML = `<span class="ring-hub-label">Open palm</span>`;
ringEl.appendChild(hub);
rebuildRing();

let ringOn = false, ringKeep = 0, ringX = 0, ringY = 0;
export const ringVisible = () => ringOn;
export function showRing(x, y){
  const c = document.getElementById('coach'); if (c && !c.hidden) c.hidden = true;
  blip(720, .07, .06, x / Math.max(1, S.W));
  ringOn = true; ringKeep = 3.5; ringX = x; ringY = y;
  ringEl.hidden = false; ringEl.classList.remove('out'); void ringEl.offsetWidth; ringEl.classList.add('in');
  ringAt(x, y, 1);
}
export function hideRing(){
  if (ringOn){ blip(420, .06, .04, ringX / Math.max(1, S.W)); }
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
