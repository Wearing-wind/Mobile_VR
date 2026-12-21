/* Mobile VR — floating panel manager: creation, layout, drag/scale, dock,
   touch-flat mode, and iframe pause/unmount so hidden panels never starve
   the camera/gesture FPS. */
import * as THREE from 'three';
import {CSS3DObject, $, S, UP, scene, css, fwd, flatFwd, place, rayDir, scrOf, toast} from './state.js?v=27';
import {toggleMenu, hideRing, acts, whoosh} from './ui.js?v=27';

export const q = (o, s) => o.element.querySelector(s);
export const NAMED = S.NAMED;

/* ---------- Hand controls help panel ---------- */
NAMED.info = makePanel(`
  <h2>Hand controls</h2>
  <p><b>Point</b> your index finger — a laser beam and reticle appear; hold still on a button to click it</p>
  <p><b>Pinch</b> thumb + index also clicks</p>
  <p><b>Pinch + hold</b> on a screen to move it, on a 3D object to spin it</p>
  <p><b>Both hands pinching</b>, pull apart to resize</p>
  <p><b>Swipe</b> the pointer fast left / right for queue Prev / Next</p>
  <p><b>Open palm, hold still</b> for the menu; keep holding to dock panels</p>
  <p><b>Fist</b> restores docked panels</p>`, 400, 'info');

export function makePanel(html, w, cls, dist){
  const el = document.createElement('div');
  el.className = 'panel spawn ' + (cls || ''); el.style.width = w + 'px'; el.innerHTML = html;
  const o = new CSS3DObject(el); o.userData.dist = dist || 1600; el._obj = o;
  scene.add(o); S.panels.push(o); return o;
}

export function front(o, yOff = 0, yaw = 0){
  showPanel(o); toggleMenu(false);
  const d = fwd().applyAxisAngle(UP, yaw); d.y += yOff;
  place(o, d.normalize(), o.userData.dist);
}

/* ---------- iframe lifecycle: unmount hidden panels, remount on show ---------- */
function ifr(o){ return o.element.querySelector('iframe'); }
export function pausePanel(o){
  const f = ifr(o); if (!f || o === NAMED.vid) return;   // YouTube pauses itself via postMessage
  if (f.src && f.src !== 'about:blank' && !f.dataset.src){ f.dataset.src = f.src; f.removeAttribute('src'); f.src = 'about:blank'; }
}
export function resumePanel(o){
  const f = ifr(o); if (f && f.dataset.src){ f.src = f.dataset.src; delete f.dataset.src; }
}
export function hidePanel(o){
  if (o.element.hidden) return;
  if (o === NAMED.vid){ if (S.onVidPause) S.onVidPause(); o.element.hidden = true; return; }
  o.element.classList.remove('spawn'); o.element.classList.add('docking');
  setTimeout(() => {
    o.element.classList.remove('docking'); o.element.hidden = true; pausePanel(o);
    if (o.element.classList.contains('held')) o.element.classList.remove('held');
  }, 230);
}
export function showPanel(o){
  if (!o.element.hidden) return;
  resumePanel(o); o.element.hidden = false;
  o.element.classList.remove('spawn'); void o.element.offsetWidth; o.element.classList.add('spawn');
}
export function panelVisible(o){ return !o.element.hidden && o.element.style.visibility !== 'hidden'; }

/* ---------- placement ---------- */
export function layout(){
  const f = flatFwd();
  place(NAMED.vid, fwd(), NAMED.vid.userData.dist);
  place(NAMED.info, f.clone().applyAxisAngle(UP, -1.3), NAMED.info.userData.dist);
  place(NAMED.web, f.clone().applyAxisAngle(UP, -0.7), NAMED.web.userData.dist);
  place(NAMED.notesPanel, f.clone().applyAxisAngle(UP, 0.9), NAMED.notesPanel.userData.dist);
  place(NAMED.clock, f.clone().applyAxisAngle(UP, 0.6).add(new THREE.Vector3(0, .22, 0)), NAMED.clock.userData.dist);
  place(NAMED.wx, f.clone().applyAxisAngle(UP, 0.6).add(new THREE.Vector3(0, -.2, 0)), NAMED.wx.userData.dist);
}
export function resizeP(o, k){
  o.userData.dist = THREE.MathUtils.clamp(o.userData.dist * k, 420, 3000);
  place(o, o.position.clone(), o.userData.dist);
}
export function focusToggle(o){
  if (o.userData.prev){
    const p = o.userData.prev; o.userData.dist = p.d; o.position.copy(p.pos); o.lookAt(0, 0, 0); o.userData.prev = null; toast('Sent back');
  } else {
    o.userData.prev = {pos: o.position.clone(), d: o.userData.dist};
    o.userData.dist = Math.min(o.userData.dist, 1050); front(o); toast('In front. Draw on it, or double-pinch again to send it back');
  }
}

/* ---------- grabbing panels and 3D objects ---------- */
export function startDrag(kind, o, x, y){
  if (kind === 'panel'){ const c = scrOf(o.position); S.drag = {kind, o, ox: c[0] - x, oy: c[1] - y, span0: 0}; o.element.classList.add('held'); }
  else { S.drag = {kind, o, x0: x, y0: y, ry: o.rotation.y, rx: o.rotation.x, span0: 0}; o.userData.spin = false; }
}
export function endDrag(){
  if (!S.drag) return;
  if (S.drag.kind === 'panel'){
    const o = S.drag.o;
    o.element.classList.remove('held');
    // release glide: the pane coasts briefly along its last motion, decaying to rest
    if (S.drag.dx !== undefined){
      const sp = Math.hypot(S.drag.dx, S.drag.dy);
      if (sp > 3){
        const sx = S.drag.px + S.drag.ox, sy = S.drag.py + S.drag.oy;
        o.userData.glide = {x: sx, y: sy, nx: S.drag.dx / sp, ny: S.drag.dy / sp, v: Math.min(sp, 24)};
      }
    }
  }
  else {
    const o = S.drag.o;
    o.userData.spinVel = {y: THREE.MathUtils.clamp(S.drag.vy || 0, -.25, .25), x: THREE.MathUtils.clamp(S.drag.vx || 0, -.2, .2)};
    setTimeout(((o) => () => o.userData.spin = true)(o), 2500);
  }
  S.drag = null;
}
export function dragTo(x, y){
  if (S.drag.kind === 'panel'){
    const o = S.drag.o;
    place(o, rayDir(x + S.drag.ox, y + S.drag.oy), o.userData.dist);
    // visionOS-style lean: the pane tilts opposite to its motion, then springs back
    const vx = x - (S.drag.px ?? x), vy = y - (S.drag.py ?? y);
    S.drag.px = x; S.drag.py = y; S.drag.dx = vx; S.drag.dy = vy;
    const u = o.userData;
    u.tilt = u.tilt || {x: 0, z: 0};
    u.tilt.z = THREE.MathUtils.clamp(u.tilt.z * .7 - vx * .0022, -.14, .14);
    u.tilt.x = THREE.MathUtils.clamp(u.tilt.x * .7 + vy * .0022, -.12, .12);
    u.baseRX = o.rotation.x; u.baseRZ = o.rotation.z;
    o.rotation.x = u.baseRX + u.tilt.x; o.rotation.z = u.baseRZ + u.tilt.z;
  }
  else {
    const o = S.drag.o;
    o.rotation.y = S.drag.ry + (x - S.drag.x0) * .012; o.rotation.x = S.drag.rx + (y - S.drag.y0) * .012;
    // remember the last flick so release can throw the object with inertia
    S.drag.vy = (x - (S.drag.px ?? x)) * .012; S.drag.vx = (y - (S.drag.py ?? y)) * .012;
    S.drag.px = x; S.drag.py = y;
  }
}
export function twoHandScale(span){
  if (!S.drag.span0){ S.drag.span0 = span; S.drag.d0 = S.drag.kind === 'panel' ? S.drag.o.userData.dist : S.drag.o.scale.x; }
  const k = span / S.drag.span0;
  if (S.drag.kind === 'panel') S.drag.o.userData.dist = THREE.MathUtils.clamp(S.drag.d0 / k, 420, 3000);
  else S.drag.o.scale.setScalar(THREE.MathUtils.clamp(S.drag.d0 * k, .3, 4));
}
let scale2 = null;
export function scalePanel2(o, span){
  if (!scale2 || scale2.o !== o) scale2 = {o, span0: span, d0: o.userData.dist};
  o.userData.dist = THREE.MathUtils.clamp(scale2.d0 / (span / scale2.span0), 420, 3000);
}
export function resetScale2(){ scale2 = null; }

/* per-frame: decay drag tilt back to rest + release glide */
export function tickPanels(){
  for (const o of S.panels){
    const u = o.userData;
    if (u && u.glide){
      const g = u.glide;
      g.x += g.nx * g.v; g.y += g.ny * g.v; g.v *= .82;
      if (g.v < .6) u.glide = null;
      else place(o, rayDir(g.x, g.y), o.userData.dist);
    }
    if (!u || !u.tilt) continue;
    u.tilt.x *= .86; u.tilt.z *= .86;
    if (Math.abs(u.tilt.x) < .0015 && Math.abs(u.tilt.z) < .0015){ u.tilt = null; continue; }
    if (u.baseRX !== undefined){ o.rotation.x = u.baseRX + u.tilt.x; o.rotation.z = u.baseRZ + u.tilt.z; }
  }
}

/* ---------- dock / undock ---------- */
function dockChip(n){
  const el = document.getElementById('dockChip'); if (!el) return;
  if (n > 0){ el.textContent = `${n} docked — fist to restore`; el.hidden = false; }
  else el.hidden = true;
}
export function dockPanels(){
  if (S.docked.length) return;
  S.docked = S.panels.filter(o => !o.element.hidden);
  S.docked.forEach(o => hidePanel(o));
  if (S.drag) endDrag(); S.pinching = false;
  dockChip(S.docked.length);
  whoosh(false);
  toast('Panels docked. Make a fist to restore');
}
export function undockPanels(){
  if (!S.docked.length) return;
  S.docked.forEach(o => showPanel(o)); S.docked = [];
  dockChip(0);
  whoosh(true);
  toast('Panels restored');
}

/* ---------- touch mode: lay one screen flat so finger taps reach it ---------- */
let flatO = null, flatSaved = null;
export const getFlat = () => flatO;
export function flatOn(o){
  if (flatO) flatOff();
  flatO = o; showPanel(o); hideRing(); toggleMenu(false);
  const camEl = css.domElement.firstChild.firstChild, el = o.element;
  flatSaved = {camT: camEl.style.transform, camS: camEl.style.transformStyle, elT: el.style.transform};
  camEl.style.transform = 'none'; camEl.style.transformStyle = 'flat';
  for (const p of S.panels) if (p !== o) p.element.style.visibility = 'hidden';
  $('#gl').style.visibility = 'hidden';
  const w = el.offsetWidth, h = el.offsetHeight, k = Math.min(S.W * .96 / w, (S.H - 220) / h);
  el.style.transform = `translate(${S.W / 2 - w / 2}px, ${S.H / 2 - h / 2 + 20}px) scale(${k})`;
  $('#flatBar').hidden = false;
}
export function flatOff(){
  if (!flatO) return;
  const camEl = css.domElement.firstChild.firstChild, el = flatO.element;
  camEl.style.transform = flatSaved.camT; camEl.style.transformStyle = flatSaved.camS || 'preserve-3d'; el.style.transform = flatSaved.elT;
  for (const p of S.panels) p.element.style.visibility = '';
  $('#gl').style.visibility = '';
  flatO.position.x += .01;   // make the 3D renderer redraw this screen
  flatO = null; $('#flatBar').hidden = true;
}

/* ---------- layout persistence ---------- */
export const LKEY = 'skv-layout-v1';
Object.assign(acts, {
  resetLayout: () => { try { localStorage.removeItem(LKEY); } catch {} layout(); toast('Layout reset'); },
  closer: () => resizeP(NAMED.vid, 0.82), farther: () => resizeP(NAMED.vid, 1.22),
  pBig: e => resizeP(e.closest('.panel')._obj, 0.85), pSmall: e => resizeP(e.closest('.panel')._obj, 1.18),
  flat: e => { const o = NAMED[e.dataset.p]; if (o) flatOn(o); },
  flatOff: () => flatOff()
});
