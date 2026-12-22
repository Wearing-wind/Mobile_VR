/* Mobile VR — app lifecycle: start flow, camera passthrough, main loop,
   session restore modal, layout persistence, PWA install, service worker. */
import {S, $, cam, updCam, hasOri, toast, gl, glScene, scene, css, camera, xrBtn, rayDir, UP, setCamTrack} from './state.js?v=29';
/* lastActive drives Quest-style idle dimming of the HUD chrome */
import {acts, run, toggleMenu, showRing, hideRing} from './ui.js?v=29';
import {NAMED, layout, startDrag, endDrag, dragTo, focusToggle, getFlat, panelVisible, LKEY, flatOn} from './panels.js?v=29';
import {loadYT, ytPause, ytUnmute, ytControlsInit} from './youtube.js?v=29';
import {loadHands, track, filterHands, handle, resetHandTrack, handsStatus} from './hands.js?v=29';
import {drawFx, updGame, animObjects, drawEnv, setWorld, loadWeather, tickClock, strokes, addObject} from './fx.js?v=29';
import {drawPano, loadSavedPano} from './pano360.js?v=29';
import {restorePhoto} from './fx.js?v=29';
import './voice.js?v=29';
import {tickPanels} from './panels.js?v=29';
import {setGlassEnabled} from './glass.js?v=29';
import {setAmbience3d} from './fx.js?v=29';
import {dualLens} from './dual.js?v=29';
import {ambienceRestore} from './ambience.js?v=29';
import {cloudSave, cloudLoad, cloudAuto, cloudStatus} from './cloud.js?v=29';
import {tickGlass} from './glass.js?v=29';
import * as THREE from 'three';
import {objAt} from './raycast.js?v=29';
import {psSound, openWeb, saveNotes, showNote, spInit, stockSrc, stockRestore} from './screens.js?v=29';

/* window chrome for every panel except the video (which has the transport bar) */
for (const o of S.panels){
  if (o !== NAMED.vid) o.element.insertAdjacentHTML('beforeend',
    '<div class="pctl"><button data-act="pSmall" aria-label="Smaller">−</button><button data-act="pBig" aria-label="Bigger">+</button></div>');
}

/* ---------- misc actions ---------- */
Object.assign(acts, {
  vrToggle: () => {
    if (gl.xr.isPresenting){ const s = gl.xr.getSession(); if (s) s.end(); return; }
    if (!navigator.xr) return toast('No WebXR headset detected. Flat passthrough stays the default; VR is ready when a headset is available.');
    Promise.race([
      navigator.xr.isSessionSupported('immersive-vr'),
      new Promise(r => setTimeout(() => r('slow'), 4000))
    ]).then(ok => {
      if (ok === true) xrBtn.click();
      else toast(ok === 'slow' ? 'VR check timed out — the headset did not answer. Flat mode kept.'
                               : 'No immersive VR headset detected. Flat passthrough stays the default.');
    }).catch(() => toast('VR check failed here. Flat passthrough stays the default.'));
  },
  sound: () => {
    if (!NAMED.ps.element.hidden && psSound()) return toast('Desktop sound on');
    ytUnmute(); flatOn(NAMED.vid); toast('Tap the speaker / unmute icon on the video, then Done');
  },
  beep: () => {
    try {
      const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain();
      o.frequency.value = 660; g.gain.value = .25; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + .4);
      toast('Heard a beep? Then the phone is fine. If not: volume up, Silent mode off');
    } catch { toast('Tap Sound test with your finger'); }
  },
  recenter: () => {
    layout();
    S.objects.forEach((o, i) => o.position.copy(rayDir(S.W / 2, S.H / 2).applyAxisAngle(UP, (i - (S.objects.length - 1) / 2) * .35)).multiplyScalar(900));
    toast('Moved everything in front of you');
  },
  diag: () => showRuntime(),
  tune: () => { const t = document.getElementById('tune'); if (t) t.hidden = false; hideRing(); },
  tuneClose: () => { const t = document.getElementById('tune'); if (t) t.hidden = true; },
  coachOk: () => coachNext(),
  sessRestore: () => chooseSession(true), sessNo: () => chooseSession(false)
});

/* ---------- finger fallback: drag panels/objects by touch ---------- */
let touchDrag = false;
document.addEventListener('dblclick', e => {
  if (e.target.closest('[data-act],input,iframe')) return;
  const p = e.target.closest('.panel'); if (p) focusToggle(p._obj);
});
document.addEventListener('pointerdown', e => {
  if (e.target.closest('[data-act],input,iframe,#menu,.tbar')) return;
  const p = e.target.closest('.panel');
  if (p) startDrag('panel', p._obj, e.clientX, e.clientY);
  else { const o = objAt(e.clientX, e.clientY); if (!o) return; startDrag('obj', o, e.clientX, e.clientY); }
  touchDrag = true; e.preventDefault();
});
document.addEventListener('pointermove', e => { if (S.drag && touchDrag) dragTo(e.clientX, e.clientY); });
document.addEventListener('pointerup', () => { if (touchDrag){ endDrag(); touchDrag = false; } lastActive = performance.now(); });
addEventListener('pointerdown', e => { if (S.mode === 'game') S.touchTip = [e.clientX, e.clientY]; });
addEventListener('pointermove', e => { if (S.touchTip) S.touchTip = [e.clientX, e.clientY]; });
addEventListener('pointerup', () => { S.touchTip = null; });

/* ---------- session snapshot: custom restore prompt, no browser dialogs ---------- */
const SESS_KEY = 'mobile_vr_session_v1';
let sessionOptedOut = false, startReady = false, restoring = false;
function readSession(){ try { return JSON.parse(localStorage.getItem(SESS_KEY) || 'null'); } catch { return null; } }
function saveSession(){
  if (sessionOptedOut || restoring) return;
  try {
    const panels = {};
    for (const [k, o] of Object.entries(NAMED)) panels[k] = !o.element.hidden;
    localStorage.setItem(SESS_KEY, JSON.stringify({ts: Date.now(), panels, notes: S.notes, web: S.webHist[S.webIdx] || '', hud: {keepDraw: S.keepDraw, world: S.world}, yt: S.ytId}));
  } catch {}
}
function applySession(){
  const s = readSession(); if (!s) return layout();
  restoring = true;
  try {
    if (Array.isArray(s.notes) && s.notes.length){ S.notes = s.notes; S.noteIdx = 0; saveNotes(); showNote(); }
    if (s.web){ S.webHist.length = 0; openWeb(s.web); }
    for (const [k, open] of Object.entries(s.panels || {})){ const o = NAMED[k]; if (o) o.element.hidden = !open; }
    if (s.hud){
      S.keepDraw = !!s.hud.keepDraw;
      try { localStorage.setItem('skv-keepdraw', S.keepDraw ? '1' : ''); } catch {}
      const b = $('#bKeep'); if (b) b.textContent = 'Keep drawings: ' + (S.keepDraw ? 'On' : 'Off');
    }
    const w = (s.hud && s.hud.world) || s.world;
    if (w === 'space' || w === 'room') setWorld(w);
    if (s.yt && s.yt !== S.ytId) loadYT(s.yt);
    saveSession();
  } finally { restoring = false; }
  toast('Old session restored');
}
function chooseSession(yes){
  $('#sessModal').hidden = true;
  sessionOptedOut = !yes;
  if (!yes){
    try { localStorage.removeItem(SESS_KEY); localStorage.removeItem(LKEY); } catch {}
    if (startReady) layout();
    setTimeout(() => { sessionOptedOut = false; }, 4000);
  } else applySession();
}
function showSessionPrompt(){
  if (!readSession()) return false;
  $('#sessModal').hidden = false;
  return true;
}
S.onUserAction = act => { if (!act || !/^sess/.test(act)){ sessionOptedOut = false; saveSession(); } };
let hadSession = false;   // prompt is gated until camera/scene init finishes after Start

/* ---------- layout persistence ---------- */
const yawOf = v => Math.atan2(-v.x, -v.z);
const rel = v => v.clone().applyAxisAngle(UP, -S.homeYaw).toArray().map(n => Math.round(n));
const abs = a => new THREE.Vector3().fromArray(a).applyAxisAngle(UP, S.homeYaw);
function saveLayout(){
  try {
    const L = {world: S.world, yt: S.ytId, web: S.webHist[S.webIdx] || '', st: stockSrc(), panels: {}, objs: [], strokes: []};
    for (const [k, o] of Object.entries(NAMED)) L.panels[k] = {p: rel(o.position), d: Math.round(o.userData.dist), h: !!o.element.hidden};
    L.objs = S.objects.map(o => ({k: o.userData.kind, p: rel(o.position), s: +o.scale.x.toFixed(2), r: [+o.rotation.x.toFixed(2), +o.rotation.y.toFixed(2)]}));
    const keyOf = o => Object.keys(NAMED).find(k => NAMED[k] === o);
    L.strokes = !S.keepDraw ? [] : strokes.slice(-80).map(s => s.panel ? {c: s.c, on: keyOf(s.panel), pts: s.pts.map(v => v.toArray().map(n => Math.round(n)))} : {c: s.c, pts: s.pts.map(rel)});
    localStorage.setItem(LKEY, JSON.stringify(L));
  } catch {}
  saveSession();
}
function restoreLayout(){
  S.homeYaw = yawOf((() => { const f = rayDir(S.W / 2, S.H / 2); f.y *= .5; return f.normalize(); })());
  let L = null; try { L = JSON.parse(localStorage.getItem(LKEY) || 'null'); } catch {}
  if (!L){ layout(); toast('Pinch Play to start, then tap Sound (bottom left) for audio'); return false; }
  for (const [k, v] of Object.entries(L.panels || {})){
    const o = NAMED[k]; if (!o || !v.p) continue;
    o.userData.dist = v.d || o.userData.dist; o.position.copy(abs(v.p)); o.lookAt(0, 0, 0); o.element.hidden = !!v.h;
  }
  $('#bWx').textContent = NAMED.wx.element.hidden ? 'Show weather' : 'Hide weather';
  if (L.web){
    S.webHist.push(L.web); S.webIdx = S.webHist.length - 1;
    const wf = NAMED.web.element;
    wf.querySelector('#wurl').value = L.web; wf.querySelector('.wf').src = L.web;
    wf.querySelector('.wOpen').href = L.web; wf.querySelector('.wfall').hidden = false; wf.querySelector('.wtip').hidden = true;
  }
  stockRestore(L.st);
  if (!NAMED.sp.element.hidden) spInit();
  if (L.yt && L.yt !== S.ytId) loadYT(L.yt);
  for (const d of L.objs || []){ const g = addObject(d.k); g.position.copy(abs(d.p)); g.scale.setScalar(d.s || .7); g.rotation.set(d.r[0], d.r[1], 0); }
  $('#bKeep').textContent = 'Keep drawings: ' + (S.keepDraw ? 'On' : 'Off');
  if (S.keepDraw) for (const s of L.strokes || []){
    if (s.on){ if (NAMED[s.on]) strokes.push({c: s.c, panel: NAMED[s.on], pts: s.pts.map(a => new THREE.Vector3().fromArray(a))}); }
    else strokes.push({c: s.c, pts: s.pts.map(abs)});
  }
  setWorld(L.world === 'space' ? 'space' : 'room');
  toast('Welcome back. Layout restored. Pinch Play, then tap Sound for audio');
  return true;
}

/* ---------- diagnostics (gated behind ?debug=1) ---------- */
let rafCount = 0, loopOn = false, perfWin = [], perfStep = 0, lastActive = performance.now();
function runtimeStatus(){
  const hs = handsStatus();
  return {cam: cam.readyState + '/' + cam.videoWidth, hands: hs.hl, err: hs.err, gesture: S.gesture,
    raf: rafCount, fps: S.fps, panels: S.panels.filter(panelVisible).length, world: css.domElement.isConnected, flat: !!getFlat()};
}
function showRuntime(){
  const s = runtimeStatus(); console.log('[MobileVR status]', s);
  const b = $('#diagBox'); b.textContent = JSON.stringify(s); b.hidden = false;
  clearTimeout(showRuntime.t); showRuntime.t = setTimeout(() => { b.hidden = true; }, 6000);
}

/* ---------- main loop ---------- */
let prev = performance.now();
function loop(now){
  if (!loopOn) return;
  rafCount++;
  try {
    const dt = Math.min(.1, (now - prev) / 1000); prev = now;
    updCam();
    track(now);                    // capped detection (every other frame)
    filterHands();                 // cheap; recomputes selection from latest result
    const tips = handle(dt);       // runs every frame using the last (or fresh) result
    if (S.touchTip) tips.push(S.touchTip);
    updGame(dt, tips); animObjects(dt, now / 1000);
    if (S.world === 'space') drawEnv();
    else if (S.world === '360') drawPano();
    drawFx(dt);
    // Skip 3D/CSS rendering work for hidden/off-screen panels.
    for (const o of S.panels){ o.visible = panelVisible(o); }
    tickGlass(dt, now / 1000);
    tickPanels();
    gl.render(glScene, camera); if (!getFlat()) css.render(scene, camera);
    S.frames++;
    if (now - fpsT > 1000){
      // adaptive quality: 4s windows, aggressive steps, one-way
      if (perfStep < 3){
        const f = S.frames;
        perfWin = perfWin.concat([f]).slice(-4);
        if (perfWin.length === 4 && perfWin.every(x => x < 24)){
          perfStep++;
          if (perfStep === 1){ setGlassEnabled(false); toast('Performance mode: glass rims off'); }
          else if (perfStep === 2){ setAmbience3d(false); S.grade = false; document.body.classList.add('perf-low'); toast('Performance mode: blur off'); }
          else if (perfStep === 3){ S.quality = 'low'; gl.setPixelRatio(1); toast('Performance mode: resolution lowered'); }
          perfWin = [];
        }
      }
      S.fps = S.frames; S.frames = 0; fpsT = now;
      const hs = handsStatus();
      const idle = performance.now() - lastActive > 18000 && !S.drag && !S.pinching;
      document.body.classList.toggle('hud-dim', idle && !S.sides);
      $('#dot').classList.toggle('ok', S.sides !== '');
      $('#chipT').textContent = (hs.hl ? (S.sides ? 'Hands: ' + S.sides : 'Show your hand') + ` · ${S.fps} fps` : 'Hands off') + (S.motionOK && hasOri() ? ' · Motion on' : ' · Motion off');
    }
  } catch (e){
    const m = 'loop: ' + ((e && e.message) || e);
    if (m !== S.lastHandError){ console.error('[MobileVR] loop error', e); S.lastHandError = m; }
  }
}
let fpsT = performance.now();

/* debug hook: ?debug=1 exposes internals for the diag panel & automated tests */
if (new URLSearchParams(location.search).has('debug')){
  window.__MVR = {S, scene, camera, NAMED, layout, acts, gl, css, showRing, startDrag, dragTo, endDrag};
}

function startLoop(){
  if (loopOn) return; loopOn = true; prev = performance.now(); fpsT = prev; S.frames = 0; gl.setAnimationLoop(loop);
}
/* weak phone? skip the pretty stuff from the very first frame */
try{
  if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4){
    perfStep = 2; S.quality = 'normal';
    setTimeout(() => { setGlassEnabled(false); setAmbience3d(false); S.grade = false; document.body.classList.add('perf-low'); }, 1500);
  }
}catch{}
function stopLoop(){ loopOn = false; gl.setAnimationLoop(null); resetHandTrack(); }

/* ---------- start ---------- */
let camStarted = false;
$('#go').addEventListener('click', async () => {
  const stEl = $('#st'), st = t => stEl.textContent = t;
  if (camStarted) return;
  camStarted = true;
  $('#go').disabled = true;
  try {
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function')
      S.motionOK = (await DeviceOrientationEvent.requestPermission()) === 'granted';
    else S.motionOK = 'DeviceOrientationEvent' in window;
  } catch { S.motionOK = false; }
  try {
    st('Opening camera…');
    const stream = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}}});
    cam.srcObject = stream; await cam.play();
    setCamTrack(stream.getVideoTracks()[0] || null);
  } catch {
    st('Camera blocked. Open this link in a browser that allows camera access, then allow the camera.'); camStarted = false; $('#go').disabled = false; return;
  }
  st('Loading hand tracking (about 8 MB)…');
  try { await loadHands(st); } catch { toast('Hand tracking failed to load. Finger taps still work'); }
  $('#start').remove();
  try {
  loadYT('HZUCoM_SZUo'); loadWeather(); setInterval(loadWeather, 15 * 60 * 1000);
  tickClock(); setInterval(tickClock, 5000);
  ytControlsInit();
  layout(); startLoop();
  } catch (e) { window.__startErr = 'tail:' + String(e && e.message || e).slice(0,120); }
  addEventListener('pagehide', saveLayout);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden){ saveLayout(); ytPause(); stopLoop(); }
    else { if (cam.paused) cam.play().catch(() => {}); resetHandTrack(); startLoop(); }
  });
  startReady = true;
  loadSavedPano().catch(() => {});
  restorePhoto().catch(() => {});
  ambienceRestore();
  cloudAuto();
  cloudStatus().then(s => console.log('[MobileVR] ' + s));
  coachStart();
  const hr = new Date().getHours();
  if (!hadSession) toast(hr < 5 ? 'Late night in your room' : hr < 12 ? 'Good morning — your room is ready'
    : hr < 17 ? 'Good afternoon — your room is ready' : 'Good evening — your room is ready');
  hadSession = showSessionPrompt();
  setTimeout(() => {
    if (!hadSession) restoreLayout();
    setInterval(saveLayout, 3000);
  }, 450);
  if (!S.motionOK) toast('Motion is off, so things will not stay put');
});

/* ---------- gesture fine-tuning: sliders persisted per phone ---------- */
const TUNE_KEY = 'skv-tune-v1';
function bindTune(){
  const pd = document.getElementById('pdRange'); if (!pd) return;
  const dh = document.getElementById('dhRange'), sv = document.getElementById('svRange');
  const apply = () => {
    S.palmDwell = pd.value / 100; S.dockHold = dh.value / 100; S.sfxVol = sv.value / 100;
    document.getElementById('pdVal').textContent = S.palmDwell.toFixed(2) + 's';
    document.getElementById('dhVal').textContent = S.dockHold.toFixed(2) + 's';
    document.getElementById('svVal').textContent = Math.round(S.sfxVol * 100) + '%';
    try { localStorage.setItem(TUNE_KEY, JSON.stringify({pd: S.palmDwell, dh: S.dockHold, sv: S.sfxVol})); } catch {}
  };
  pd.oninput = apply; dh.oninput = apply; sv.oninput = apply;
  document.getElementById('tuneReset').onclick = () => {
    pd.value = 55; dh.value = 125; sv.value = 100; apply(); toast('Back to defaults');
  };
  try {
    const t = JSON.parse(localStorage.getItem(TUNE_KEY) || 'null');
    if (t){ pd.value = Math.round(t.pd * 100); dh.value = Math.round(t.dh * 100); sv.value = Math.round(t.sv * 100); }
  } catch {}
  apply();
}
bindTune();

/* ---------- first-run coach marks: teach palm ring, then pointing ---------- */
const COACH_KEY = 'skv-coached-v1', COACH = [
  ['Welcome to your room', 'Open your palm and hold it still — the app ring appears around your hand. Keep holding to dock everything.'],
  ['Point and pinch to click', 'Point your index finger — a laser and reticle appear. Hold still on a button, or pinch, to click it.'],
  ['Pinch + hold to move things', 'Pinch and hold a screen to drag it. Pinch with both hands and pull apart to resize.']
];
let coachI = 0;
function coachStart(){
  let seen = false;
  try { seen = localStorage.getItem(COACH_KEY) === '1'; } catch {}
  if (seen) return;
  coachI = 0; coachShow();
  setTimeout(() => { if (coachI < COACH.length) coachShow(); }, 600);
}
function coachShow(){
  const c = document.getElementById('coach'); if (!c || coachI >= COACH.length) { coachEnd(); return; }
  document.getElementById('coachTitle').textContent = COACH[coachI][0];
  document.getElementById('coachText').textContent = COACH[coachI][1];
  c.hidden = false;
}
function coachNext(){
  coachI++; blip(700, .07);
  if (coachI >= COACH.length) coachEnd();
  else coachShow();
}
function coachEnd(){
  const c = document.getElementById('coach'); if (c) c.hidden = true;
  try { localStorage.setItem(COACH_KEY, '1'); } catch {}
}

/* ---------- PWA install (kept on the page, in-app) ---------- */
{
  let deferredPrompt = null;
  const installBtn = $('#installBtnEl'), installBtnContainer = $('#installBtn');
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); deferredPrompt = e;
    if (!window.matchMedia('(display-mode: standalone)').matches) installBtnContainer.style.display = 'flex';
  });
  installBtn.onclick = () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => { installBtnContainer.style.display = 'none'; deferredPrompt = null; });
  };
  const standalone = window.matchMedia('(display-mode: standalone)');
  if (standalone.matches) installBtnContainer.style.display = 'none';
  standalone.addEventListener('change', m => { if (m.matches) installBtnContainer.style.display = 'none'; });
}

/* ---------- click dispatch + debug gate + service worker ---------- */
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) run(b); lastActive = performance.now(); });
if (new URLSearchParams(location.search).get('debug') === '1') $('#diagBtn').hidden = false;
window.__MVR_BOOTED = true;   // all listeners attached; the inline boot guard stands down
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol))
  navigator.serviceWorker.register('./sw.js?v=29', {updateViaCache: 'none'}).catch(() => {});
