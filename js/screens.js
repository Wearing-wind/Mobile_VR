/* Mobile VR — secondary panels: Browser, AR Notes, virtual keyboard,
   Spotify, Markets, Desktop cast. Local-only storage, no cookies/backend. */
import {S, $, ico, toast} from './state.js?v=10';
import {acts, toggleMenu} from './ui.js?v=10';
import {makePanel, q, NAMED, front, showPanel, hidePanel} from './panels.js?v=10';
import {loadYT, parseId} from './youtube.js?v=10';

const HOME_URL = 'https://waibhavmehta.com.np';

/* ---------- Browser ---------- */
const web = makePanel(`
  <div class="wbar"><button data-act="wBack">Back</button><button data-act="wForward">Forward</button><button data-act="wReload">Reload</button><button data-act="wHome">Home</button>
    <button data-act="vFocus" data-target="wurl">URL</button><button data-act="flat" data-p="web">${ico('i-touch')} Touch</button><button data-act="wClose">Close</button></div>
  <div class="vinput-wrap"><input id="wurl" class="vinput" placeholder="Website or search" inputmode="none" readonly autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Browser address and search"><i class="vcaret" hidden></i></div>
  <div class="wbox"><iframe class="wf" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"></iframe>
    <div class="wfall" hidden><span>This site may block embedding.</span><a class="wOpen" target="_blank" rel="noopener">Open in new tab ↗</a></div><div class="wtip">Loading…</div></div>
  <div class="wlinks">${[['Wikipedia','https://en.m.wikipedia.org/wiki/Virtual_reality'],['Maps','https://maps.google.com/maps?q=Coimbatore&output=embed'],['OpenStreetMap','https://www.openstreetmap.org/export/embed.html?bbox=76.90,10.98,77.02,11.06&layer=mapnik'],['Hacker News','https://news.ycombinator.com/'],['Example','https://example.com/']]
    .map(([n, u]) => `<button data-act="wGo" data-u="${u}">${n}</button>`).join('')}</div>`, 720, 'webp', 1300);
hidePanel(web);
NAMED.web = web;

export function openWeb(u, push = true){
  if (!/^https?:\/\//i.test(u)) u = /\.[a-z]{2,}(\/|$)/i.test(u) && !/\s/.test(u) ? 'https://' + u : 'https://en.m.wikipedia.org/w/index.php?search=' + encodeURIComponent(u);
  if (push){ S.webHist.length = S.webIdx + 1; S.webHist.push(u); S.webIdx = S.webHist.length - 1; }
  q(web, '#wurl').value = u; q(web, '.wf').src = u;
  q(web, '.wOpen').href = u; q(web, '.wfall').hidden = false; q(web, '.wtip').hidden = true;
  toast('If the page stays blank, use Open in new tab');
  if (web.element.hidden) front(web);
}

/* ---------- AR Notes (local-only) ---------- */
const NOTE_KEY = 'skv-notes-v1';
S.notes = (() => { try { const x = JSON.parse(localStorage.getItem(NOTE_KEY) || '[]'); if (Array.isArray(x) && x.length) return x; } catch {} return [{text: '', updated: Date.now()}]; })();
const notesPanel = makePanel(`
  <div class="wbar"><b style="font-size:22px;align-self:center;margin-right:auto;padding-left:6px">AR Notes</b>
    <button data-act="noteNew">New</button><button data-act="notePrev" aria-label="Previous note">‹</button><button data-act="noteNext" aria-label="Next note">›</button>
    <button data-act="noteDelete">Delete</button><button data-act="notesClose">Close</button></div>
  <div class="vinput-wrap"><textarea id="noteText" class="vinput" placeholder="Type a note with the virtual keyboard…" inputmode="none" readonly spellcheck="false" aria-label="AR note text"></textarea><i class="vcaret" hidden></i></div>
  <div class="wbar"><span class="noteMeta"></span><button data-act="vFocus" data-target="noteText">Type here</button><button data-act="noteSave">Save</button></div>`, 760, 'notesp', 1400);
hidePanel(notesPanel);
NAMED.notesPanel = notesPanel;
export function saveNotes(){ try { localStorage.setItem(NOTE_KEY, JSON.stringify(S.notes)); } catch {} if (S.onUserAction) S.onUserAction('__note__'); }
export function showNote(){
  const n = S.notes[S.noteIdx] || {text: '', updated: Date.now()};
  q(notesPanel, '#noteText').value = n.text;
  q(notesPanel, '.noteMeta').textContent = `Note ${S.noteIdx + 1} / ${S.notes.length}`;
}
showNote();

/* ---------- virtual keyboard ---------- */
const KROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const kb = makePanel(`<div class="kout"><span class="ktext"></span><span class="ktarget">No field</span></div>
  ${KROWS.map(r => `<div class="krow">${[...r].map(c => `<button class="key" data-act="key" data-k="${c}">${c}</button>`).join('')}</div>`).join('')}
  <div class="krow"><button class="key" data-act="key" data-k=".">.</button><button class="key" data-act="key" data-k="/">/</button><button class="key wide" data-act="key" data-k=" ">space</button><button class="key" data-act="key" data-k="-">-</button><button class="key" data-act="bksp" aria-label="Backspace"><svg class="ic"><use href="#i-bksp"/></svg></button></div>
  <div class="krow"><button data-act="kClear">Clear</button><button data-act="kGo" class="kgo">Enter / Go</button><button data-act="notesHere">Notes</button><button data-act="kYT">Play YT link</button><button data-act="kClose">Close</button></div>`, 760, 'kbp', 1350);
hidePanel(kb);
NAMED.kb = kb;
let kText = '', activeInputEl = null;
function caretFor(el){ return el && el.parentElement ? el.parentElement.querySelector('.vcaret') : null; }
function positionCaret(el){
  const c = caretFor(el); if (!el || !c || c.hidden) return;
  const cs = getComputedStyle(el), pad = parseFloat(cs.paddingLeft) || 14, line = parseFloat(cs.lineHeight) || 24;
  const last = (el.value || '').split('\n').pop() || '';
  const m = document.createElement('span');
  m.style.cssText = `position:absolute;visibility:hidden;white-space:pre;font:${cs.font};letter-spacing:${cs.letterSpacing}`;
  m.textContent = last; document.body.appendChild(m);
  const x = m.getBoundingClientRect().width; m.remove();
  c.style.left = `${pad + Math.min(x, (el.clientWidth || 0) - 28)}px`;
  c.style.top = `${(parseFloat(cs.paddingTop) || 12) + (el.tagName === 'TEXTAREA' ? ((el.value || '').split('\n').length - 1) * line : 0)}px`;
}
function kShow(){
  q(kb, '.ktext').textContent = activeInputEl ? activeInputEl.value : kText;
  if (activeInputEl) positionCaret(activeInputEl);
}
export function setActiveInput(el){
  if (activeInputEl && activeInputEl !== el){
    activeInputEl.classList.remove('vinput-active');
    const old = caretFor(activeInputEl); if (old) old.hidden = true;
  }
  activeInputEl = el || null;
  if (activeInputEl){
    activeInputEl.classList.add('vinput-active');
    const c = caretFor(activeInputEl); if (c) c.hidden = false;
    positionCaret(activeInputEl);
  }
  q(kb, '.ktarget').textContent = activeInputEl && activeInputEl.id === 'noteText' ? 'AR Notes' : activeInputEl ? 'Browser URL' : 'No field';
  q(kb, '.kgo').textContent = activeInputEl && activeInputEl.id === 'noteText' ? 'Save note' : 'Enter / Go';
  kShow();
}
function typeVirtual(ch){
  if (activeInputEl){ activeInputEl.value += ch; saveNoteDraft(); }
  else kText += ch;
  kShow();
}
function saveNoteDraft(){
  if (activeInputEl && activeInputEl.id === 'noteText' && S.notes[S.noteIdx]){
    S.notes[S.noteIdx].text = activeInputEl.value; S.notes[S.noteIdx].updated = Date.now(); saveNotes();
  }
}

/* ---------- Spotify ---------- */
const PLAYLISTS = [['Top Hits', '37i9dQZF1DXcBWIGoYBM5M'], ['Top 50 India', '37i9dQZEVXbLZ52XmnySJg'], ['Top 50 Global', '37i9dQZEVXbMDoHDwVN2tF'], ['Lofi beats', '37i9dQZF1DWWQRwui0ExPn']];
const sp = makePanel(`
  <div class="wbar"><b style="font-size:22px;align-self:center;margin-right:auto;padding-left:6px">${ico('i-spotify')} Spotify</b><button data-act="flat" data-p="sp">${ico('i-touch')} Touch</button><button data-act="spClose">Close</button></div>
  <div class="wbox" style="height:380px;background:#121212"><div class="spHost"></div></div>
  <div class="bar" style="margin-top:10px"><button data-act="spBack">−15s</button><button data-act="spToggle" class="spPlay">Play</button><button data-act="spFwd">+15s</button></div>
  <div class="wlinks">${PLAYLISTS.map(([n, id]) => `<button data-act="spList" data-id="${id}">${n}</button>`).join('')}</div>`, 720, 'spp', 1300);
hidePanel(sp);
NAMED.sp = sp;
let spCtl = null, spPaused = true, spPos = 0, spQueued = null;
export function spInit(){
  if (window._spLoading) return; window._spLoading = true;
  window.onSpotifyIframeApiReady = api => {
    const host = q(sp, '.spHost');
    api.createController(host, {uri: 'spotify:playlist:' + PLAYLISTS[0][1], width: '100%', height: '380'}, c => {
      spCtl = c;
      c.addListener('playback_update', e => { spPaused = e.data.isPaused; spPos = e.data.position / 1000; q(sp, '.spPlay').textContent = spPaused ? 'Play' : 'Pause'; });
      if (spQueued){ c.loadUri(spQueued); spQueued = null; }
    });
  };
  const sc = document.createElement('script'); sc.src = 'https://open.spotify.com/embed/iframe-api/v1'; sc.async = true;
  sc.onerror = () => toast('Spotify could not load right now'); document.head.appendChild(sc);
}

/* ---------- Desktop cast: computer screen -> WebRTC -> this panel ---------- */
const ps = makePanel(`
  <div class="wbar"><b style="font-size:22px;align-self:center;margin-right:auto;padding-left:6px">${ico('i-game')} Desktop</b>
    <button data-act="psCode">Enter code</button><button data-act="gameMode" class="gmB">${ico('i-bolt')} Game mode</button><button data-act="psUnmute" class="psSnd">${ico('i-sound')} Sound</button><button data-act="psClose">Close</button></div>
  <div class="scr"><canvas class="castC" width="1280" height="720"></canvas></div>
  <p class="sub psSt" style="margin:10px 6px 0">On your computer open <b>raw.githack.com/Wearing-wind/Mobile_VR/main/cast.html</b> (Chrome is best), then Menu → Desktop cast → type the code.</p>`, 960, 'psp', 1950);
hidePanel(ps);
NAMED.ps = ps;
let castPeer = null;
const castV = document.createElement('video');
castV.playsInline = true; castV.muted = true; castV.autoplay = true; castV.setAttribute('playsinline', '');
castV.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
document.body.appendChild(castV);
const castC = q(ps, '.castC'), castX = castC.getContext('2d');
function paintCast(){
  if (castV.readyState >= 2 && !ps.element.hidden){
    const vw = castV.videoWidth || 16, vh = castV.videoHeight || 9, k = Math.min(1280 / vw, 720 / vh), w = vw * k, h = vh * k;
    castX.fillStyle = '#000'; castX.fillRect(0, 0, 1280, 720);
    castX.drawImage(castV, (1280 - w) / 2, (720 - h) / 2, w, h);
  }
  if (castV.requestVideoFrameCallback) castV.requestVideoFrameCallback(paintCast); else requestAnimationFrame(paintCast);
}
const PH = (() => { const h = new URLSearchParams(location.search).get('ph'); if (!h) return {}; const [host, port] = h.split(':'); return {host, port: +port, path: '/', secure: false}; })();
const psSt = t => { q(ps, '.psSt').textContent = t; };
function loadScript(src){ return new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); }); }
export async function castConnect(code){
  if (!/^\d{4}$/.test(code)) return toast('Type the 4-digit code shown on your computer');
  front(ps); psSt('Connecting…');
  try { await loadScript('https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'); } catch { return psSt('Could not load the connection helper. Check your internet'); }
  if (castPeer) castPeer.destroy();
  castPeer = new Peer({...PH, config: {iceServers: [{urls: 'stun:stun.l.google.com:19302'}]}});
  castPeer.on('open', id => {
    const c = castPeer.connect('mobilevr-cast-' + code, {reliable: true});
    c.on('open', () => { c.send({hello: id}); psSt('Connected to computer. Waiting for video… (click Start casting on the computer)'); });
  });
  castPeer.on('call', call => {
    call.answer();
    call.on('stream', st => {
      const lowLag = () => { try { for (const r of call.peerConnection.getReceivers()){ if ('jitterBufferTarget' in r) r.jitterBufferTarget = 0; if ('playoutDelayHint' in r) r.playoutDelayHint = 0; } } catch {} };
      lowLag(); setTimeout(lowLag, 2000);
      const first = !castV.srcObject; castV.srcObject = st; castV.play().catch(() => {}); if (first) paintCast(); psSt('Live. Tap Sound once for audio'); });
    call.on('close', () => psSt('Stream ended. Click Start casting on the computer again'));
  });
  castPeer.on('error', e => psSt(e.type === 'peer-unavailable' ? 'No computer found with that code. Check the code on the cast page' : 'Connection problem: ' + e.type));
}
export function psSound(){
  const v = castV; if (!v.srcObject) return false;
  v.muted = false; v.volume = 1; v.play().catch(() => {});
  q(ps, '.psSnd').innerHTML = ico('i-sound') + ' On'; return true;
}

/* ---------- Markets ---------- */
const SYMS = [['Apple', 'NASDAQ:AAPL'], ['Nvidia', 'NASDAQ:NVDA'], ['Tesla', 'NASDAQ:TSLA'], ['Bitcoin', 'BITSTAMP:BTCUSD'], ['Ethereum', 'BITSTAMP:ETHUSD'], ['USD/INR', 'FX_IDC:USDINR'], ['Gold', 'TVC:GOLD'], ['Crude oil', 'TVC:USOIL']];
const INDIA = [['NIFTY 50', 'NSE:NIFTY'], ['Bank Nifty', 'NSE:BANKNIFTY'], ['Reliance', 'NSE:RELIANCE'], ['TCS', 'NSE:TCS'], ['HDFC Bank', 'NSE:HDFCBANK']];
const stocks = makePanel(`
  <div class="wbar"><b class="stTitle" style="font-size:22px;align-self:center;margin-right:auto;padding-left:6px">Markets</b>
    <button data-act="stOverview">Market overview</button><button data-act="stClose">Close</button></div>
  <div class="wbox" style="background:#131722"><iframe class="stf" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
  <div class="wlinks">${SYMS.map(([n, s]) => `<button data-act="stSym" data-s="${s}" data-n="${n}">${n}</button>`).join('')}</div>
  <p class="sub" style="margin:10px 6px 6px">Indian stocks (NSE/BSE) can't be shown inside other apps. Tap one with your finger to open it in TradingView:</p>
  <div class="wlinks">${INDIA.map(([n, s]) => `<a class="btn" target="_blank" rel="noopener" href="https://www.tradingview.com/chart/?symbol=${encodeURIComponent(s)}">${n} ↗</a>`).join('')}</div>`, 760, 'stockp', 1300);
hidePanel(stocks);
NAMED.stocks = stocks;
function stockChart(sym, name){
  q(stocks, '.stTitle').textContent = name || sym;
  q(stocks, '.stf').src = 'https://s.tradingview.com/widgetembed/?symbol=' + encodeURIComponent(sym) + '&interval=D&theme=dark&style=1&locale=in&hidesidetoolbar=1&symboledit=1&saveimage=0&withdateranges=1';
}
function stockOverview(){
  q(stocks, '.stTitle').textContent = 'Markets';
  const cfg = {colorTheme: 'dark', dateRange: '1D', showChart: true, locale: 'en', isTransparent: false, width: '100%', height: '100%',
    tabs: [{title: 'US', symbols: [{s: 'NASDAQ:AAPL', d: 'Apple'}, {s: 'NASDAQ:NVDA', d: 'Nvidia'}, {s: 'NASDAQ:MSFT', d: 'Microsoft'}, {s: 'NASDAQ:TSLA', d: 'Tesla'}]},
           {title: 'Crypto', symbols: [{s: 'BITSTAMP:BTCUSD', d: 'Bitcoin'}, {s: 'BITSTAMP:ETHUSD', d: 'Ethereum'}]},
           {title: 'Forex & gold', symbols: [{s: 'FX_IDC:USDINR', d: 'USD/INR'}, {s: 'FX:EURUSD', d: 'EUR/USD'}, {s: 'TVC:GOLD', d: 'Gold'}, {s: 'TVC:USOIL', d: 'Crude oil'}]}]};
  q(stocks, '.stf').src = 'https://s.tradingview.com/embed-widget/market-overview/?locale=en#' + encodeURIComponent(JSON.stringify(cfg));
}
export function stockInit(){ if (!q(stocks, '.stf').getAttribute('src')) stockOverview(); }
export function stockSrc(){ return q(stocks, '.stf').getAttribute('src') || ''; }
export function stockRestore(src){ if (src && !/NSE|BSE/.test(src)) q(stocks, '.stf').src = src; }

/* ---------- panel actions ---------- */
Object.assign(acts, {
  wGo: e => openWeb(e.dataset.u),
  wOpenUrl: () => { const v = q(web, '#wurl').value.trim(); if (!v) return toast('Type a website or a search'); openWeb(v); },
  wBack: () => { if (S.webIdx > 0){ S.webIdx--; openWeb(S.webHist[S.webIdx], false); } else toast('Nothing to go back to'); },
  wForward: () => { if (S.webIdx < S.webHist.length - 1){ S.webIdx++; openWeb(S.webHist[S.webIdx], false); } else toast('Nothing to go forward'); },
  wReload: () => { const f = q(web, '.wf'); if (f.src) f.src = f.src; },
  wHome: () => openWeb(HOME_URL),
  wClose: () => { hidePanel(web); if (activeInputEl && activeInputEl.id === 'wurl') setActiveInput(null); },
  qrScan: () => { toast('QR scan: point the back camera at a code and open the link on another device'); },
  webHere: () => { if (!S.webHist.length) openWeb(HOME_URL); else front(web); setActiveInput(q(web, '#wurl')); },
  spotify: () => { spInit(); front(sp); toast('First time: press Touch, then tap Spotify\'s play button with your finger'); },
  spToggle: () => spCtl ? spCtl.togglePlay() : toast('Spotify is still loading'),
  spBack: () => spCtl && spCtl.seek(Math.max(0, spPos - 15)), spFwd: () => spCtl && spCtl.seek(spPos + 15),
  spList: e => { const u = 'spotify:playlist:' + e.dataset.id; spCtl ? spCtl.loadUri(u) : (spQueued = u); },
  spClose: () => { hidePanel(sp); if (spCtl && !spPaused) spCtl.pause(); },
  maps: () => { openWeb('https://maps.google.com/maps?q=Coimbatore&output=embed'); front(web); },
  kb: () => front(kb, -.12),
  vFocus: e => {
    const el = document.getElementById(e.dataset.target); if (!el) return;
    setActiveInput(el);
    if (el.id === 'wurl') front(web); else front(notesPanel);
    front(kb, -.12);
    toast(`Virtual keyboard: ${el.id === 'wurl' ? 'Browser URL' : 'AR Notes'}`);
  },
  key: e => typeVirtual(e.dataset.k),
  bksp: () => {
    if (activeInputEl){ activeInputEl.value = activeInputEl.value.slice(0, -1); saveNoteDraft(); }
    else kText = kText.slice(0, -1);
    kShow();
  },
  kClear: () => {
    if (activeInputEl){ activeInputEl.value = ''; saveNoteDraft(); }
    else kText = '';
    kShow();
  },
  kGo: () => {
    if (activeInputEl && activeInputEl.id === 'noteText'){
      saveNoteDraft(); setActiveInput(null); return toast('Note saved on this device');
    }
    const v = (activeInputEl ? activeInputEl.value : kText).trim();
    if (!v) return toast('Type a website or search');
    openWeb(v); setActiveInput(null);
  },
  kClose: () => { hidePanel(kb); setActiveInput(null); },
  kYT: () => { const id = parseId(kText); if (!id) return toast('Type or paste a YouTube link first'); loadYT(id); front(NAMED.vid); toast('Tap the video once for sound'); },
  notesHere: () => { front(notesPanel); setActiveInput(q(notesPanel, '#noteText')); front(kb, -.12); },
  noteNew: () => { S.notes.push({text: '', updated: Date.now()}); S.noteIdx = S.notes.length - 1; showNote(); saveNotes(); setActiveInput(q(notesPanel, '#noteText')); toast('New note'); },
  notePrev: () => { saveNoteDraft(); S.noteIdx = (S.noteIdx - 1 + S.notes.length) % S.notes.length; showNote(); },
  noteNext: () => { saveNoteDraft(); S.noteIdx = (S.noteIdx + 1) % S.notes.length; showNote(); },
  noteSave: () => { saveNoteDraft(); toast('Note saved on this device'); },
  noteDelete: () => { S.notes.splice(S.noteIdx, 1); if (!S.notes.length) S.notes.push({text: '', updated: Date.now()}); S.noteIdx = Math.min(S.noteIdx, S.notes.length - 1); showNote(); saveNotes(); toast('Note deleted'); },
  notesClose: () => { hidePanel(notesPanel); if (activeInputEl && activeInputEl.id === 'noteText') setActiveInput(null); },
  psHere: () => { front(ps); if (!castV.srcObject) toast('Open the cast page on your computer, then Menu → Desktop cast'); },
  psCode: () => { toggleMenu(true); $('#castCode').focus(); },
  castGo: () => castConnect($('#castCode').value.trim()),
  psUnmute: () => { if (!psSound()) toast('Connect to your computer first'); },
  psClose: () => hidePanel(ps),
  stHere: () => { stockInit(); front(stocks); },
  stSym: e => stockChart(e.dataset.s, e.dataset.n), stOverview: () => stockOverview(), stClose: () => hidePanel(stocks),
  kStock: () => { let t = kText.trim().toUpperCase().replace(/\s+/g, ''); if (!t) return toast('Type a stock symbol, like AAPL or BTCUSD'); stockChart(t, t); front(stocks); }
});
