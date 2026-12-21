/* Mobile VR — YouTube panel: standard IFrame postMessage API (no DOM injection,
   no scraping), floating transport bar, queue + history in localStorage,
   optional window.VR_API_BASE sync hook for a future lightweight backend. */
import {S, ico, toast} from './state.js?v=21';
import {acts} from './ui.js?v=21';
import {makePanel, q, NAMED, front} from './panels.js?v=21';

const YT_ORIGIN = 'https://www.youtube.com';
let ytState = -1, ytTime = 0, muted = true;
let ytReady = false, ytQueue = [], ytWatch = 0, ytBtnSig = '';
let ytLoop = false, ytAuto = false;
const QKEY = 'mobile_vr_yt_queue', HKEY = 'mobile_vr_yt_hist', TKEY = 'mobile_vr_yt_titles';
const API = () => (typeof window.VR_API_BASE === 'string' && /^https:\/\//.test(window.VR_API_BASE) ? window.VR_API_BASE : '');

export const vid = makePanel(`
  <div class="scr"><iframe class="yt" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
    <div class="ytMsg" hidden><span class="ytMsgT"></span><a class="ytMsgLink" target="_blank" rel="noopener">${ico('i-external')} Open on YouTube</a></div></div>
  <div class="grab"></div>
  <div class="ytp">
    <button class="tb" data-act="ytPrev" aria-label="Previous"><svg class="ic"><use href="#i-rewind"/></svg></button>
    <button class="tb" data-act="back" aria-label="Back 10 seconds"><svg class="ic"><use href="#i-back10"/></svg></button>
    <button class="tb playB" data-act="play" aria-label="Play or pause"><svg class="ic i-play"><use href="#i-play"/></svg><svg class="ic i-pause"><use href="#i-pause"/></svg></button>
    <button class="tb" data-act="fwd" aria-label="Forward 10 seconds"><svg class="ic"><use href="#i-fwd10"/></svg></button>
    <button class="tb" data-act="ytNext" aria-label="Next"><svg class="ic"><use href="#i-fastfwd"/></svg></button>
    <span class="ytSep" aria-hidden="true"></span>
    <button class="tb muteB" data-act="mute" aria-label="Mute or unmute"><svg class="ic i-vol"><use href="#i-volume"/></svg><svg class="ic i-volx"><use href="#i-volx"/></svg></button>
    <button class="tb" id="loopB" data-act="ytLoop" aria-pressed="false" aria-label="Loop"><svg class="ic"><use href="#i-repeat"/></svg></button>
    <button class="tb" id="autoB" data-act="ytAuto" aria-pressed="false" aria-label="Auto next"><svg class="ic"><use href="#i-autonext"/></svg></button>
    <button class="tb" data-act="ytQueue" aria-label="Queue and history"><svg class="ic"><use href="#i-list"/></svg></button>
    <a class="tb ytOpen" id="ytOpenLink" target="_blank" rel="noopener" aria-label="Open on YouTube"><svg class="ic"><use href="#i-external"/></svg></a>
  </div>
  <div class="bar">
    <button data-act="flat" data-p="vid">${ico('i-touch')} Touch</button><button data-act="ytQAddCur">${ico('i-plus')} Queue this</button>
    <button data-act="closer">Bigger</button><button data-act="farther">Smaller</button>
  </div>
  <div class="ytDrawer" hidden>
    <div class="ytdHead"><b>Queue</b><span class="ytdHint">plays in order</span></div>
    <div class="ytRows ytQ"></div>
    <div class="ytdHead"><b>History</b></div>
    <div class="ytRows ytH"></div>
  </div>`, 760, '', 1950);
NAMED.vid = vid;

const yt = () => q(vid, '.yt');
function ytPost(obj){ const w = yt().contentWindow; if (w) w.postMessage(JSON.stringify(obj), YT_ORIGIN); }
function ytCmd(func, args = []){
  const msg = {event: 'command', func, args};
  if (ytReady) ytPost(msg); else ytQueue.push(msg);   // Play pressed before load finishes still works
}
function ytReadyNow(){
  ytReady = true; clearTimeout(ytWatch);
  const queued = ytQueue; ytQueue = []; queued.forEach(ytPost);
}
function ytError(msg){
  q(vid, '.ytMsgT').textContent = msg;
  q(vid, '.ytMsg').hidden = false;
}
function syncBtns(){
  const sig = ytState + '|' + muted;
  if (sig === ytBtnSig) return;
  ytBtnSig = sig;
  q(vid, '.playB').classList.toggle('playing', ytState === 1);
  q(vid, '.muteB').classList.toggle('muted', muted);
  q(vid, '.playB').setAttribute('aria-pressed', ytState === 1 ? 'true' : 'false');
}
export function parseId(s){
  s = (s || '').trim();
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : (/^[\w-]{11}$/.test(s) ? s : null);
}
function loadWatch(id){
  muted = true; ytState = -1; ytTime = 0; ytReady = false; ytQueue = []; ytBtnSig = '';
  clearTimeout(ytWatch); q(vid, '.ytMsg').hidden = true;
  q(vid, '.ytMsgLink').href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  q(vid, '#ytOpenLink').href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  const origin = window.location.origin && window.location.origin !== 'null' ? '&origin=' + encodeURIComponent(window.location.origin) : '';
  yt().onload = () => ytPost({event: 'listening', id: 1, channel: 'widget'});
  yt().src = `https://www.youtube.com/embed/${id}?enablejsapi=1&playsinline=1&rel=0&mute=1${origin}`;
  syncBtns();
  ytWatch = setTimeout(() => { if (!ytReady) ytError('Video did not load. Check your connection, or open it on YouTube.'); }, 12000);
}
export function loadYT(id){
  S.ytId = id; loadWatch(id); pushHistory(id);
}
addEventListener('message', e => {
  if (e.origin !== YT_ORIGIN) return;
  let d; try { d = JSON.parse(e.data); } catch { return; }
  if (!d || d.channel !== 'widget' || String(d.id) !== '1') return;
  if (d.event === 'onReady'){ ytReadyNow(); return; }
  if (d.event === 'onStateChange' && typeof d.info === 'number'){
    ytState = d.info; syncBtns();
    if (d.info === 0) handleEnded();
    return;
  }
  if (d.event === 'onError'){
    clearTimeout(ytWatch);
    const why = {2: 'Invalid video ID', 5: 'Playback error', 100: 'Video not found or private',
      101: 'Embedding disabled by the owner', 150: 'Embedding disabled by the owner'}[d.info] || 'This video cannot be played here';
    ytError(why + '. Try another link or open it on YouTube.'); return;
  }
  const i = d.info;
  if (!i || typeof i !== 'object') return;
  if (!ytReady) ytReadyNow();
  if ('playerState' in i) ytState = i.playerState;
  if ('currentTime' in i) ytTime = i.currentTime;
  if ('muted' in i) muted = !!i.muted;
  syncBtns();
});

/* ---------- queue + history (localStorage, optional remote sync) ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const jget = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : d; } catch { return d; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const titlesGet = () => { try { return JSON.parse(localStorage.getItem(TKEY) || '{}'); } catch { return {}; } };
function syncRemote(kind, payload){
  const base = API();
  if (!base || !navigator.onLine) return;   // static/offline mode: silently no-op
  fetch(base + '/' + kind, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload), keepalive: true}).catch(() => {});
}
const queueGet = () => jget(QKEY, []);
const histGet = () => jget(HKEY, []);
export function queueAdd(id){
  if (!id) return;
  const qq = queueGet();
  if (!qq.includes(id)){ qq.push(id); jset(QKEY, qq); syncRemote('queue', {add: id}); }
}
function pushHistory(id){
  if (!id) return;
  const h = histGet();
  if (h[0] !== id){ h.unshift({id, t: Date.now()}); h.length = Math.min(h.length, 50); jset(HKEY, h); syncRemote('history', {id}); }
}
async function fetchTitle(id){
  const cache = titlesGet();
  if (cache[id]) return cache[id];
  let t = '';
  try {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (r.ok) t = (await r.json()).title || '';
  } catch {}
  if (!t){
    try {
      const r = await fetch('https://noembed.com/embed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
      if (r.ok) t = (await r.json()).title || '';
    } catch {}
  }
  t = t || 'Video ' + id;
  cache[id] = t; jset(TKEY, cache);
  return t;
}
function playQueue(i){
  const qq = queueGet();
  if (i < 0 || i >= qq.length) return;
  S.qIdx = i; loadYT(qq[i]); front(NAMED.vid); renderQueue();
  toast('Queue ' + (i + 1) + ' / ' + qq.length);
}
function handleEnded(){
  if (ytLoop && S.ytId){ ytCmd('seekTo', [0, true]); ytCmd('playVideo'); return; }
  if (!ytAuto) return;
  const qq = queueGet();
  if (S.qIdx >= 0 && S.qIdx < qq.length - 1) playQueue(S.qIdx + 1);
  else if (S.qIdx === -1 && qq.length) playQueue(0);
}
function renderQueue(){
  const host = q(vid, '.ytQ'), qq = queueGet();
  host.innerHTML = qq.length ? qq.map((id, i) => `
    <div class="ytRow${i === S.qIdx ? ' now' : ''}">
      <button class="ytRowT" data-act="ytQPlay" data-i="${i}">${esc(titlesGet()[id] || 'Video ' + id)}</button>
      <button class="ytRowB" data-act="ytQUp" data-i="${i}" aria-label="Move up"><svg class="ic"><use href="#i-chevu"/></svg></button>
      <button class="ytRowB" data-act="ytQDown" data-i="${i}" aria-label="Move down"><svg class="ic"><use href="#i-chevd"/></svg></button>
      <button class="ytRowB" data-act="ytQDel" data-i="${i}" aria-label="Remove from queue"><svg class="ic"><use href="#i-trash"/></svg></button>
    </div>`).join('') : '<p class="ytEmpty">Queue is empty. Paste a link in the menu, or press Queue this.</p>';
  qq.forEach(id => { if (!titlesGet()[id]) fetchTitle(id).then(() => { if (!q(vid, '.ytDrawer').hidden) renderQueue(); }); });
}
function renderHist(){
  const host = q(vid, '.ytH'), h = histGet();
  host.innerHTML = h.length ? h.map((x, i) => `
    <div class="ytRow">
      <button class="ytRowT" data-act="ytHPlay" data-i="${i}">${esc(titlesGet()[x.id] || 'Video ' + x.id)}</button>
      <button class="ytRowB" data-act="ytHDel" data-i="${i}" aria-label="Remove from history"><svg class="ic"><use href="#i-trash"/></svg></button>
    </div>`).join('') : '<p class="ytEmpty">Nothing watched yet on this device.</p>';
  h.forEach(x => { if (!titlesGet()[x.id]) fetchTitle(x.id).then(() => { if (!q(vid, '.ytDrawer').hidden) renderHist(); }); });
}
function toggleDrawer(){
  const d = q(vid, '.ytDrawer');
  d.hidden = !d.hidden;
  if (!d.hidden){ renderQueue(); renderHist(); }
}

/* ---------- transport actions ---------- */
Object.assign(acts, {
  play: () => ytCmd(ytState === 1 ? 'pauseVideo' : 'playVideo'),
  back: () => ytCmd('seekTo', [Math.max(0, ytTime - 10), true]),
  fwd: () => ytCmd('seekTo', [ytTime + 10, true]),
  mute: () => {
    if (muted){ ytCmd('unMute'); ytCmd('setVolume', [100]); muted = false; syncBtns(); toast('Sound on. If it stays silent, tap Touch and use the speaker on the video'); }
    else { ytCmd('mute'); muted = true; syncBtns(); }
  },
  ytHere: () => front(vid),
  ytPrev: () => { if (S.qIdx > 0) playQueue(S.qIdx - 1); else { const s = ytState; ytCmd('previousVideo'); if (!s) toast('Prev: nothing before this in the queue'); } },
  ytNext: () => {
    const qq = queueGet();
    if (S.qIdx < qq.length - 1) playQueue(S.qIdx + 1);
    else if (S.qIdx === -1 && qq.length) playQueue(0);
    else { const s = ytState; ytCmd('nextVideo'); if (!s) toast('Next: nothing after this in the queue'); }
  },
  ytLoop: () => { ytLoop = !ytLoop; jset('mobile_vr_yt_loop', ytLoop); q(vid, '#loopB').setAttribute('aria-pressed', ytLoop ? 'true' : 'false'); toast('Loop ' + (ytLoop ? 'on' : 'off')); },
  ytAuto: () => { ytAuto = !ytAuto; jset('mobile_vr_yt_auto', ytAuto); q(vid, '#autoB').setAttribute('aria-pressed', ytAuto ? 'true' : 'false'); toast('Auto-next ' + (ytAuto ? 'on' : 'off')); },
  ytQueue: () => toggleDrawer(),
  ytHist: () => { const d = q(vid, '.ytDrawer'); if (d.hidden) toggleDrawer(); },
  ytQAddCur: () => { if (!S.ytId) return toast('Load a video first'); queueAdd(S.ytId); renderQueue(); toast('Added to queue'); },
  ytQPlay: e => playQueue(+e.dataset.i),
  ytQUp: e => { const qq = queueGet(), i = +e.dataset.i; if (i <= 0) return; [qq[i - 1], qq[i]] = [qq[i], qq[i - 1]]; if (S.qIdx === i) S.qIdx = i - 1; else if (S.qIdx === i - 1) S.qIdx = i; jset(QKEY, qq); syncRemote('queue', {order: qq}); renderQueue(); },
  ytQDown: e => { const qq = queueGet(), i = +e.dataset.i; if (i >= qq.length - 1) return; [qq[i + 1], qq[i]] = [qq[i], qq[i + 1]]; if (S.qIdx === i) S.qIdx = i + 1; else if (S.qIdx === i + 1) S.qIdx = i; jset(QKEY, qq); syncRemote('queue', {order: qq}); renderQueue(); },
  ytQDel: e => { const qq = queueGet(), i = +e.dataset.i; qq.splice(i, 1); if (S.qIdx === i) S.qIdx = -1; else if (S.qIdx > i) S.qIdx--; jset(QKEY, qq); syncRemote('queue', {order: qq}); renderQueue(); },
  ytHPlay: e => { const h = histGet(), x = h[+e.dataset.i]; if (x){ S.qIdx = queueGet().indexOf(x.id); loadYT(x.id); front(NAMED.vid); } },
  ytHDel: e => { const h = histGet(); h.splice(+e.dataset.i, 1); jset(HKEY, h); renderHist(); },
  load: () => {
    const id = parseId(document.querySelector('#url').value);
    if (!id) return toast('That does not look like a YouTube link');
    const qi = queueGet().indexOf(id); S.qIdx = qi;
    loadYT(id); toggleMenu(false); toast('Loaded. Pinch Play, then tap Unmute on the video once for sound');
  }
});
export function ytPause(){ if (ytState === 1) ytCmd('pauseVideo'); }
S.onVidPause = () => { if (ytState === 1) ytCmd('pauseVideo'); };   // called when the video panel is docked/hidden
export function ytUnmute(){ ytCmd('unMute'); ytCmd('setVolume', [100]); muted = false; syncBtns(); }
export function ytControlsInit(){
  try { ytLoop = localStorage.getItem('mobile_vr_yt_loop') === '1'; ytAuto = localStorage.getItem('mobile_vr_yt_auto') === '1'; } catch {}
  q(vid, '#loopB').setAttribute('aria-pressed', ytLoop ? 'true' : 'false');
  q(vid, '#autoB').setAttribute('aria-pressed', ytAuto ? 'true' : 'false');
}
