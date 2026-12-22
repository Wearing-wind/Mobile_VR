/* Mobile VR — shared state, render pipeline, camera math, tiny helpers.
   All mutable cross-module state lives in S. Native ES modules, no bundler. */
import * as THREE from 'three';
import {CSS3DRenderer, CSS3DObject} from 'three/addons/renderers/CSS3DRenderer.js';
import {VRButton} from 'three/addons/webxr/VRButton.js';

export {THREE, CSS3DObject};

export const $ = s => document.querySelector(s);
export const ico = id => `<svg class="ic" aria-hidden="true"><use href="#${id}"></use></svg>`;
export const dst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const S = {
  W: innerWidth, H: innerHeight, DPR: Math.min(devicePixelRatio || 1, 2),
  mode: 'ui', world: 'room', showSkel: true, swapLR: false, handsPaused: false,
  palmDwell: .55, dockHold: 1.25, sfxVol: 1, grade: true,
  keepDraw: false, motionOK: false, loopOn: false, camStarted: false,
  penColor: '#5ee0ff', penLine: false, stroke: null,
  pinching: false, drag: null, docked: [],
  gesture: 'idle', lastHandError: '', homeYaw: 0,
  frames: 0, fps: 0, rafCount: 0, handCount: 0, sides: '',
  touchTip: null,
  panels: [], NAMED: {}, objects: [],
  webHist: [], webIdx: -1,
  notes: null, noteIdx: 0,
  ytId: '', qIdx: -1,
  onUserAction: null,          // set by app.js: fires on every button action
};

/* DOM handles + 2D contexts */
export const cam = $('#cam'), env = $('#env'), hc = $('#hands'), fxc = $('#fx');
export let camTrack = null;
export function setCamTrack(t){ camTrack = t; }
export const hx = hc.getContext('2d'), ex = env.getContext('2d'), fxg = fxc.getContext('2d');
export const UP = new THREE.Vector3(0, 1, 0);

/* ---------- renderers: CSS3D for screens, WebGL for 3D objects ---------- */
export const camera = new THREE.PerspectiveCamera(66, S.W / S.H, 1, 20000);
export const scene = new THREE.Scene();
export const glScene = new THREE.Scene();
glScene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(800, 1600, 900); glScene.add(sun);

export const css = new CSS3DRenderer();
$('#world').appendChild(css.domElement);
export const gl = new THREE.WebGLRenderer({canvas: $('#gl'), alpha: true, antialias: true});
if (S.DPR > 2) S.DPR = 2;                 // cap: 3x DPR stereo is a phone-killer
gl.setPixelRatio(S.DPR); gl.setClearColor(0x000000, 0);
gl.xr.enabled = true; gl.xr.setReferenceSpaceType('local-floor');
export const xrBtn = VRButton.createButton(gl);
xrBtn.id = 'xrBtn'; xrBtn.style.display = 'none'; document.body.appendChild(xrBtn);

export function syncVrButtons(){
  const on = gl.xr.isPresenting;
  for (const id of ['vrBtn', 'menuVr']){
    const b = document.getElementById(id);
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}
gl.xr.addEventListener('sessionstart', () => {
  gl.setPixelRatio(1);                       // one-eye pixel budget during XR
  const w = document.getElementById('world'), h = document.getElementById('hands');
  if (w) w.style.display = 'none';           // CSS3D DOM is dead weight inside XR
  if (h) h.style.display = 'none';
  syncVrButtons();
});
gl.xr.addEventListener('sessionend', () => {
  gl.setPixelRatio(S.DPR);
  const w = document.getElementById('world'), h = document.getElementById('hands');
  if (w) w.style.display = ''; if (h) h.style.display = '';
  syncVrButtons();
});

export function resize(){
  S.W = innerWidth; S.H = innerHeight;
  camera.aspect = S.W / S.H; camera.updateProjectionMatrix();
  css.setSize(S.W, S.H); gl.setSize(S.W, S.H, false);
  for (const c of [hc, env, fxc]){ c.width = S.W * S.DPR; c.height = S.H * S.DPR; }
  for (const x of [hx, ex, fxg]) x.setTransform(S.DPR, 0, 0, S.DPR, 0, 0);
}
addEventListener('resize', resize); resize();

export const focal = () => (S.H / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

/* ---------- phone motion -> camera direction ---------- */
let ori = null;
addEventListener('deviceorientation', e => { if (e.alpha != null) ori = e; });
export const hasOri = () => !!ori;
const qT = new THREE.Quaternion(), qz = new THREE.Quaternion(), E = new THREE.Euler();
const q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), Z = new THREE.Vector3(0, 0, 1);
export function updCam(){
  if (ori){
    const d = Math.PI / 180, so = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * d;
    E.set(ori.beta * d, ori.alpha * d, -ori.gamma * d, 'YXZ');
    qT.setFromEuler(E); qT.multiply(q1); qT.multiply(qz.setFromAxisAngle(Z, -so));
    if (camera.quaternion.angleTo(qT) > 0.004) camera.quaternion.slerp(qT, 0.4);
  }
  camera.updateMatrixWorld();
}
const tv = new THREE.Vector3();
export function scrOf(v){ tv.copy(v).project(camera); return [(tv.x + 1) / 2 * S.W, (1 - tv.y) / 2 * S.H, tv.z]; }
export function rayDir(x, y){ return new THREE.Vector3(x / S.W * 2 - 1, -(y / S.H) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize(); }
export function fwd(){ return new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); }
export function flatFwd(){ const f = fwd(); f.y *= 0.5; return f.normalize(); }
export function place(o, dir, d){ o.position.copy(dir).normalize().multiplyScalar(d); o.lookAt(0, 0, 0); }
export function toScr(p){
  const vw = cam.videoWidth, vh = cam.videoHeight;
  if (!vw || !vh) return [S.W / 2, S.H / 2];
  const s = Math.max(S.W / vw, S.H / vh);
  return [p.x * vw * s + (S.W - vw * s) / 2, p.y * vh * s + (S.H - vh * s) / 2];
}

let toastT;
export function toast(t){
  const el = $('#toast'); el.textContent = t; el.style.opacity = 1;
  clearTimeout(toastT); toastT = setTimeout(() => el.style.opacity = 0, 2200);
}
