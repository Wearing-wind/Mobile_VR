/* Mobile VR — hand tracking + gesture state machine.
   MediaPipe HandLandmarker with GPU->CPU fallback, One Euro adaptive
   smoothing, enter/exit pinch hysteresis, velocity-gated swipes,
   dwell click, palm/fist holds, two-hand scale. Single-camera-stream safe. */
import * as THREE from 'three';
import {S, $, cam, hx, dst, toScr, scrOf, toast} from './state.js?v=29';
import {acts, run, ringTick, ringKeepAlive, showRing, ringAt, hideRing, toggleMenu, blip} from './ui.js?v=29';
import {pick, panelAt, objAt, drawBeam, onPanel} from './raycast.js?v=29';
import {startDrag, dragTo, endDrag, twoHandScale, scalePanel2, resetScale2, dockPanels, undockPanels, focusToggle, NAMED} from './panels.js?v=29';
import {strokes, penPoint} from './fx.js?v=29';

const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const PALM = [0, 1, 5, 9, 13, 17];

/* ---------- One Euro filter (adaptive smoothing: steady when still, tight when fast) ---------- */
function oneEuro(minCutoff = 1.0, beta = 0.007, dCutoff = 1.0){
  let xPrev = null, dxPrev = 0, tPrev = null;
  const alpha = (cutoff, dt) => 1 / (1 + (1 / (2 * Math.PI * cutoff)) / dt);
  return {
    reset(){ xPrev = null; dxPrev = 0; tPrev = null; },
    filter(x, t){
      if (xPrev === null){ xPrev = x; tPrev = t; return x; }
      const dt = Math.max(1e-3, (t - tPrev) / 1000); tPrev = t;
      const dx = (x - xPrev) / dt;
      const edx = alpha(dCutoff, dt) * dx + (1 - alpha(dCutoff, dt)) * dxPrev; dxPrev = edx;
      const cutoff = minCutoff + beta * Math.abs(edx);
      const a = alpha(cutoff, dt);
      xPrev = a * x + (1 - a) * xPrev;
      return xPrev;
    }
  };
}
const fCurX = oneEuro(1.3, 0.02), fCurY = oneEuro(1.3, 0.02), fPd = oneEuro(0.9, 0.012);

/* ---------- MediaPipe loading (GPU first, CPU fallback) ---------- */
let hl = null, res = null, lastT = -1, frames = 0, fps = 0, fpsT = performance.now();
let srcVideo = null;   // hands source: main lens by default, may be swapped to a second lens
export function setHandsSource(v){ srcVideo = v; }
let hits = 0; export const detectHits = () => hits;
let lastDetect = 0, detectEvery = 2, detectCount = 0;
export const handsLoaded = () => !!hl;
export function handsStatus(){ return {hl: !!hl, sides: S.sides, err: S.lastHandError || null}; }
async function loadHands(st){
  const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const {FilesetResolver, HandLandmarker} = await import(base + '/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(base + '/wasm');
  const opts = d => ({baseOptions: {modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: d},
    runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minTrackingConfidence: .5});
  try { hl = await HandLandmarker.createFromOptions(files, opts('GPU')); }
  catch (e) {
    S.lastHandError = 'GPU: ' + ((e && e.message) || e);
    st('GPU busy, using CPU…');
    try { hl = await HandLandmarker.createFromOptions(files, opts('CPU')); }
    catch (e2) { S.lastHandError = 'hands: ' + ((e2 && e2.message) || e2); throw e2; }
  }
}

/* ---------- low-light awareness (cheap 48x27 sample, throttled) ---------- */
const HAND_SCORE_MIN = 0.7, HAND_MIN_SIZE = 0.04, HAND_JUMP = 0.25, HAND_MISS_MAX = 6;
const HAND_LOWLIGHT_CONF = 0.5, HAND_LIGHT_THRESHOLD = 0.2;
let effectiveScore = HAND_SCORE_MIN, lowLight = false, lastLightT = 0;
const lc = document.createElement('canvas'); lc.width = 48; lc.height = 27;
const lcx = lc.getContext('2d', {willReadFrequently: true});
function measureLight(){
  try {
    lcx.drawImage(srcVideo || cam, 0, 0, 48, 27);
    const d = lcx.getImageData(0, 0, 48, 27).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return s / (d.length / 4) / 255;
  } catch { return 1; }
}

/* ---------- per-frame detection (capped, resilient to frame errors) ---------- */
let handsPaused = false;
function track(now){
  try {
    if (handsPaused || !hl || cam.readyState < 2 || cam.currentTime === lastT) return;
    if (detectCount % detectEvery !== 0){ detectCount++; return; }
    detectCount++;
    lastT = cam.currentTime;
    if (now - lastLightT > 2000){
      lastLightT = now;
      const b = measureLight();
      if (b < HAND_LIGHT_THRESHOLD && !lowLight){ lowLight = true; toast('Low light — move somewhere brighter for steadier tracking'); }
      else if (b >= HAND_LIGHT_THRESHOLD) lowLight = false;
    }
    effectiveScore = lowLight ? HAND_LOWLIGHT_CONF : HAND_SCORE_MIN;
    try { res = hl.detectForVideo(srcVideo || cam, now); if (res && res.landmarks && res.landmarks.length) hits++; }
    catch (e){ res = null; S.lastHandError = 'detectForVideo: ' + ((e && e.message) || e); }
  } catch (e){ res = null; S.lastHandError = 'track: ' + ((e && e.message) || e); }
}

/* ---------- keep only the user's own hands: one L + one R, gated ---------- */
const handTrack = {L: null, R: null};
let trackedHands = [];
function handBox(lm){
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const p of lm){ if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y; if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y; }
  return {w: maxX - minX, h: maxY - minY};
}
export function resetHandTrack(){ handTrack.L = handTrack.R = null; trackedHands = []; S.sides = ''; }
function filterHands(){
  const hd = (res && (res.handednesses || res.handedness)) || [];
  const lms = (res && res.landmarks) || [];
  const raw = [];
  for (let i = 0; i < lms.length; i++){
    const lm = lms[i], info = hd[i] && hd[i][0];
    const score = info && typeof info.score === 'number' ? info.score : 0;
    const n = info && info.categoryName;
    const side = n ? (((n === 'Left') !== S.swapLR) ? 'L' : 'R') : '?';
    if (score < effectiveScore || side === '?') continue;
    const box = handBox(lm);
    if (box.w < HAND_MIN_SIZE || box.h < HAND_MIN_SIZE) continue; // usually a far/background hand
    raw.push({lm, side, score, wrist: {x: lm[0].x, y: lm[0].y}});
  }
  const chosen = {L: null, R: null};
  for (const side of ['L', 'R']){
    const cands = raw.filter(h => h.side === side).sort((a, b) => b.score - a.score);
    const prev = handTrack[side];
    if (!cands.length){
      if (prev){ prev.miss++; if (prev.miss > HAND_MISS_MAX) handTrack[side] = null; }
      continue;
    }
    let picked = null;
    if (prev) picked = cands.find(h => Math.hypot(h.wrist.x - prev.x, h.wrist.y - prev.y) < HAND_JUMP) || null;
    else picked = cands[0];
    if (picked){ handTrack[side] = {x: picked.wrist.x, y: picked.wrist.y, miss: 0}; chosen[side] = picked; }
    else if (prev){ prev.miss++; if (prev.miss > HAND_MISS_MAX) handTrack[side] = null; }
  }
  trackedHands = ['L', 'R'].map(s => chosen[s]).filter(Boolean);
  S.sides = trackedHands.map(h => h.side).sort().join('+');
}

function drawHand(P, size){
  hx.beginPath(); PALM.forEach((i, k) => k ? hx.lineTo(...P[i]) : hx.moveTo(...P[i])); hx.closePath();
  hx.fillStyle = 'rgba(210,220,255,.18)'; hx.fill();
  hx.lineCap = hx.lineJoin = 'round';
  hx.strokeStyle = 'rgba(210,220,255,.3)'; hx.lineWidth = size * .2;
  hx.beginPath(); for (const [a, b] of BONES){ hx.moveTo(...P[a]); hx.lineTo(...P[b]); } hx.stroke();
  hx.strokeStyle = 'rgba(255,255,255,.85)'; hx.lineWidth = 1.6; hx.stroke();
  hx.fillStyle = '#fff'; for (const p of P){ hx.beginPath(); hx.arc(p[0], p[1], 2.6, 0, 7); hx.fill(); }
  if (P.side && P.side !== '?'){
    const x = P[0][0], y = P[0][1] + 26;
    hx.fillStyle = P.side === 'R' ? '#5ee0ff' : '#ff4f9a'; hx.beginPath(); hx.arc(x, y, 14, 0, 7); hx.fill();
    hx.fillStyle = '#001018'; hx.font = '700 15px -apple-system,system-ui,sans-serif'; hx.textAlign = 'center'; hx.textBaseline = 'middle'; hx.fillText(P.side, x, y + 1);
  }
}
/* ---------- interaction core ---------- */
const cur = {x: 0, y: 0, on: false};
let hoverEl = null, pend = null;
const PINCH_IN = .3, PINCH_OUT = .45; let pdSmooth = 1;
let palmT = 0, palmPos = null, palmLock = false, palmDockLock = false, fistT = 0, peaceT = 0, peaceFired = false;
let palmLockT = 0, palmHoldT = 0;
let dwellEl = null, dwellT = 0, dwellDone = null;
let lastPinch = {o: null, t: 0}, playTimer = 0;
let swCool = 0;
const swBuf = [];
const strokeWorld = (s, v) => s.panel ? s.panel.localToWorld(v.clone()) : v.clone();

const dwellNeed = () => hoverEl && hoverEl.classList.contains('key') ? .38 : hoverEl && hoverEl.classList.contains('app') ? .4 : .55;
function setHover(el){ if (el === hoverEl) return; hoverEl && hoverEl.classList.remove('hover'); hoverEl = el; el && el.classList.add('hover'); }

function pinchStart(size){
  S.pinching = true;
  const t = hoverEl || pick(cur.x, cur.y);        // sticky: use what you were aiming at before fingers closed
  if (t){ run(t); return; }
  if (S.mode === 'draw'){
    const p = panelAt(cur.x, cur.y), loc = p && onPanel(p, cur.x, cur.y);
    S.stroke = loc ? {c: S.penColor, panel: p, pts: [loc]} : {c: S.penColor, pts: [penPoint(cur.x, cur.y, size)]};
    S.stroke.line = S.penLine; strokes.push(S.stroke); return;
  }
  if (S.mode !== 'ui') return;
  const o = objAt(cur.x, cur.y);
  if (o){ startDrag('obj', o, cur.x, cur.y); return; }
  const p = panelAt(cur.x, cur.y), now = performance.now();
  if (p && lastPinch.o === p && now - lastPinch.t < 450){ clearTimeout(playTimer); lastPinch = {o: null, t: 0}; focusToggle(p); return; }
  if (p){ pend = {o: p, x: cur.x, y: cur.y, t: now, video: p === NAMED.vid}; lastPinch = {o: p, t: now}; }
}
function pinchEnd(){
  S.pinching = false;
  if (pend && !S.drag && pend.video && performance.now() - pend.t < 350) playTimer = setTimeout(() => acts.play(), 380);
  pend = null; S.stroke = null; endDrag();
}

/* ---------- swipe detection (velocity-gated, media queue Prev/Next) ---------- */
function detectSwipe(now){
  swBuf.push({x: cur.x, y: cur.y, t: now});
  while (swBuf.length && now - swBuf[0].t > 160) swBuf.shift();
  if (now < swCool || S.pinching || S.drag || S.mode !== 'ui' || swBuf.length < 3) return;
  const a = swBuf[0], b = swBuf[swBuf.length - 1], dt = (b.t - a.t) / 1000;
  if (dt < .04) return;
  const vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
  if (Math.abs(vx) > 1500 && Math.abs(vx) > 2.5 * Math.abs(vy) && Math.abs(b.x - a.x) > 90){
    swCool = now + 900; swBuf.length = 0;
    if (vx < 0){ S.gesture = 'swipe_left'; if (acts.ytNext) acts.ytNext(); toast('Swipe: next'); }
    else { S.gesture = 'swipe_right'; if (acts.ytPrev) acts.ytPrev(); toast('Swipe: previous'); }
  }
}

/* ---------- main per-frame interaction ---------- */
function handle(dt){
  hx.clearRect(0, 0, S.W, S.H);
  const hands = trackedHands.map(h => { const P = h.lm.map(toScr); P.side = h.side; return P; });
  hands.sort((a, b) => (b.side === 'R') - (a.side === 'R'));
  if (!hands.length){
    if (S.pinching) pinchEnd();
    cur.on = false; palmT = 0; palmLock = false; dwellT = 0; setHover(null); S.sides = '';
    pdSmooth = 1; resetScale2(); palmDockLock = false;
    fCurX.reset(); fCurY.reset(); fPd.reset(); swBuf.length = 0;
    S.gesture = 'idle';
    ringTick(dt);
    for (const o of S.panels) o.element.classList.remove('aim');
    return [];
  }
  if (S.showSkel) hands.forEach(P => drawHand(P, dst(P[0], P[9])));
  const now = performance.now();
  const P = hands[0], size = dst(P[0], P[9]) || 1, pdRaw = dst(P[4], P[8]) / size;
  pdSmooth = fPd.filter(pdRaw, now);   // One Euro: jitter cannot drop a drag

  const ext = (Q, t, p) => dst(Q[0], Q[t]) > dst(Q[0], Q[p]) * 1.12;
  const pointing = ext(P, 8, 6) && !ext(P, 12, 10) && !ext(P, 16, 14) && pdSmooth > .42;

  // cursor: fingertip when pointing, between thumb and index otherwise; One Euro smoothed
  const tx = pointing ? P[8][0] : (P[4][0] + P[8][0]) / 2, ty = pointing ? P[8][1] : (P[4][1] + P[8][1]) / 2;
  if (!cur.on){ cur.x = tx; cur.y = ty; cur.on = true; fCurX.reset(); fCurY.reset(); }
  cur.x = fCurX.filter(tx, now); cur.y = fCurY.filter(ty, now);

  // pinch: separate enter/exit thresholds (hysteresis)
  if (!S.pinching && pdSmooth < PINCH_IN) pinchStart(size);
  else if (S.pinching && pdSmooth > PINCH_OUT) pinchEnd();
  if (pend && !S.drag && (dst([cur.x, cur.y], [pend.x, pend.y]) > 18 || performance.now() - pend.t > 250)) startDrag('panel', pend.o, pend.x, pend.y);
  if (S.pinching && S.stroke){
    const np = S.stroke.panel ? onPanel(S.stroke.panel, cur.x, cur.y) : penPoint(cur.x, cur.y, size);
    if (np){
      if (S.stroke.line) S.stroke.pts[1] = np;
      else {
        const [lx, ly] = scrOf(strokeWorld(S.stroke, S.stroke.pts[S.stroke.pts.length - 1]));
        if (Math.hypot(lx - cur.x, ly - cur.y) > 3) S.stroke.pts.push(np);
      }
    }
  }
  const H2 = hands[1], h2Pinch = H2 && dst(H2[4], H2[8]) / (dst(H2[0], H2[9]) || 1) < .38;
  let twoScale = false;
  if (S.pinching && h2Pinch){
    const span = Math.max(30, dst([cur.x, cur.y], [(H2[4][0] + H2[8][0]) / 2, (H2[4][1] + H2[8][1]) / 2]));
    if (S.drag && S.drag.kind === 'panel') twoHandScale(span);
    else {
      const ap = (pend && pend.o) || (S.drag && S.drag.o) || panelAt(cur.x, cur.y);
      if (ap) scalePanel2(ap, span);
    }
    twoScale = true;
  } else { if (S.drag) S.drag.span0 = 0; resetScale2(); }
  if (S.drag && S.pinching) dragTo(cur.x, cur.y);
  if (!S.pinching) setHover(pick(cur.x, cur.y));
  const over = !S.pinching && S.mode === 'ui' && !hoverEl && panelAt(cur.x, cur.y);
  for (const o of S.panels) o.element.classList.toggle('aim', o === over || (S.drag && S.drag.o === o));

  // point-and-hold dwell click
  if (pointing && !S.pinching && hoverEl && hoverEl !== dwellDone){
    if (hoverEl === dwellEl) dwellT += dt; else { dwellEl = hoverEl; dwellT = 0; }
    if (dwellT > dwellNeed()){ run(hoverEl); dwellDone = hoverEl; dwellT = 0; }
  } else { dwellT = 0; if (hoverEl !== dwellDone) dwellDone = null; if (!hoverEl) dwellDone = null; }

  // fist (all four fingers curled) restores docked panels and closes overlays
  const isFist = Q => [[8, 6], [12, 10], [16, 14], [20, 18]].every(([t, p]) => dst(Q[0], Q[t]) < dst(Q[0], Q[p]) * 1.0);
  const fist = hands.some(isFist);
  if (fist){
    fistT += dt;
    if (fistT > .25 && (ringVisible() || !menuHidden() || S.docked.length)){ undockPanels(); blip(620, .1); hideRing(); toggleMenu(false); palmLockT = 1.2; fistT = -1; }
  } else fistT = 0;
  // open palm FACING the camera, held still -> app ring; keep holding -> dock all panels.
  // Deliberate-trigger recipe (Meta HIG + false-trigger postmortems):
  //   1. palm must face the camera (edge-on palms never trigger)
  //   2. stillness gate (tight)
  //   3. dwell with visible progress arc
  //   4. re-arm cooldown so a held palm can't chain-trigger after dock/close
  // RELAXED open palm: 3 of 4 fingers extended (fingers curl a little naturally),
  // thumb spread no longer required. The old all-4 + wide-thumb gate rejected real hands.
  const isOpen = Q => {
    const sz = dst(Q[0], Q[9]) || 1;
    const ext4 = [[8, 6], [12, 10], [16, 14], [20, 18]].filter(([t, p]) => dst(Q[0], Q[t]) > dst(Q[0], Q[p]) * 1.08).length;
    const spread = dst(Q[4], Q[8]) / sz;
    return ext4 >= 3 && (spread > .35 || ext4 === 4);
  };
  // palm facing camera: knuckle span vs wrist->middleMCP. Relaxed from .58 -> .46:
  // a palm 45 degrees off-axis still reads as facing you.
  const palmFacing = Q => { const knuck = dst(Q[5], Q[17]), w2m = dst(Q[0], Q[9]) || 1; return knuck / w2m > .46; };
  const facingHit = hands.find(h => h !== P && isOpen(h) && palmFacing(h)) ||
                    (isOpen(P) && palmFacing(P) && !S.pinching ? P : null);
  // fallback: even an edge-on or tilted open palm opens the ring, just with a longer dwell
  const palmCandidate = facingHit || (isOpen(P) && !S.pinching ? P : null);
  const palmDwellNow = facingHit ? S.palmDwell : Math.max(S.palmDwell, .95);
  if (palmLockT > 0){ palmLockT -= dt; if (palmCandidate) palmHoldT += dt; else palmHoldT = 0; }
  else if (palmCandidate){
    const psz = dst(palmCandidate[0], palmCandidate[9]) || 1;
    // stillness radius: proportionally smaller on small hands, but never under 26 px
    const stillR = Math.max(psz * .3, 26);
    if (palmPos && dst(palmPos, palmCandidate[9]) < stillR) palmT += dt; else { palmT = 0; palmPos = palmCandidate[9]; }
    if (!ringVisible() && palmT > palmDwellNow && !palmDockLock) showRing(palmPos[0], palmPos[1] - psz * .3);
    if (palmT > S.dockHold + (facingHit ? 0 : .5) && !palmDockLock){ hideRing(); dockPanels(); blip(340, .12); palmDockLock = true; palmLockT = 1.4; }
    if (ringVisible()){ ringAt(palmPos[0], palmPos[1] - psz * .3); ringKeepAlive(); }
    if (!ringVisible() && palmT > S.palmDwell && !palmDockLock) showRing(palmPos[0], palmPos[1] - psz * .3);
    if (palmT > S.dockHold && !palmDockLock){ hideRing(); dockPanels(); blip(340, .12); palmDockLock = true; palmLockT = 1.4; }
    if (ringVisible()){ ringAt(palmPos[0], palmPos[1] - psz * .3); ringKeepAlive(); }
  } else {
    if (ringVisible() && palmT === 0) ringTick(dt);   // ring lingers, then fades on its own
    if (palmDockLock){ palmDockLock = false; palmLockT = 1.4; }   // re-arm gate after dock
    palmT = 0; palmPos = null;
  }

  // ✌️ peace sign (index+middle up, ring+pinky folded), held 0.8s -> snapshot
  const isPeace = Q => {
    const sz = dst(Q[0], Q[9]) || 1;
    const up = (t, p) => dst(Q[0], Q[t]) > dst(Q[0], Q[p]) * 1.3;
    const down = (t, p) => dst(Q[0], Q[t]) < dst(Q[0], Q[p]) * 1.02;
    return up(8, 6) && up(12, 10) && down(16, 14) && down(20, 18);
  };
  const peace = hands.some(isPeace);
  if (peace && !S.pinching){
    peaceT += dt;
    if (peaceT > .8 && !peaceFired){
      peaceFired = true; palmLockT = Math.max(palmLockT, 1.2);
      try { const sb = document.querySelector('[data-act="snap"]'); if (sb) run(sb); } catch {}
    }
  } else { peaceT = 0; peaceFired = false; }

  // laser beam + reticle (raycast pointer)
  detectSwipe(now);
  const hot = !!hoverEl || S.pinching || !!over;
  if (!pointing) drawBeam(hx, P[0][0], P[0][1], cur.x, cur.y, hot, S.mode === 'draw' ? S.penColor : null);
  hx.beginPath(); hx.arc(cur.x, cur.y, S.pinching ? 9 : pointing ? 11 : 15, 0, 7);
  hx.lineWidth = 3; hx.strokeStyle = S.mode === 'draw' ? S.penColor : hot ? '#5ee0ff' : '#fff'; hx.stroke();
  if (S.pinching){ hx.fillStyle = S.mode === 'draw' ? S.penColor : '#5ee0ff'; hx.fill(); }
  if (dwellT > .03){
    hx.beginPath(); hx.arc(cur.x, cur.y, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, dwellT / dwellNeed()));
    hx.strokeStyle = '#5ee0ff'; hx.lineWidth = 5; hx.stroke();
  }
  if (palmT > .05 && palmPos && !palmDockLock){
    hx.beginPath(); hx.arc(palmPos[0], palmPos[1], size * .7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, palmT / Math.max(S.palmDwell, .95)));
    hx.strokeStyle = '#5ee0ff'; hx.lineWidth = 6; hx.stroke();
  }

  // explicit gesture state (for diagnostics / future bindings)
  S.gesture = twoScale ? 'two_hand_scale'
    : S.pinching ? (S.drag ? 'pinch_drag' : 'pinch')
    : fist ? 'fist'
    : PH ? 'open_palm_hold'
    : pointing ? 'point' : 'hover';

  return hands.map(h => h[8]);   // fingertips, for the pop game
}
function menuHidden(){ const m = document.getElementById('menu'); return !m || m.hidden; }

/* ---------- hands-related actions ---------- */
Object.assign(acts, {
  swapLR: () => { S.swapLR = !S.swapLR; resetHandTrack(); toast('Swapped. Your hands are now labelled the other way'); },
  skel: e => { S.showSkel = !S.showSkel; e.textContent = S.showSkel ? 'Hide hands' : 'Show hands'; },
  gameMode: e => {
    handsPaused = !handsPaused;
    if (handsPaused){ res = null; resetHandTrack(); }
    e.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-bolt"></use></svg>` + (handsPaused ? ' Game mode: ON' : ' Game mode');
    toast(handsPaused ? 'Hand tracking paused for less lag. Use finger taps' : 'Hand tracking back on');
  }
});

export {loadHands, track, filterHands, handle};
