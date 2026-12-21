/* Mobile VR — "My 360": equirect panorama world (photo or video), drawn strip-by-strip
   through the same gyro-driven camera the panels use, persisted in IndexedDB. */
import {S, $, cam, camera, rayDir, env, toast} from './state.js?v=24';
import {setWorld} from './fx.js?v=24';
import {acts, blip} from './ui.js?v=24';

let src = null;            // Image | HTMLVideoElement
let media = null;          // 'photo' | 'video'
let ready = false;

/* ---------- IndexedDB: keep the panorama across sessions ---------- */
function db(){
  return new Promise((res, rej) => {
    const r = indexedDB.open('mvr-pano', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('main');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export async function saveKV(key, blob){
  try{ const d = await db(); await new Promise((res, rej) => {
    const tx = d.transaction('main', 'readwrite');
    tx.objectStore('main').put(blob, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  }); }catch{}
}
export async function getKV(key){
  try{
    const d = await db();
    return await new Promise(res => {
      const r = d.transaction('main').objectStore('main').get(key);
      r.onsuccess = () => res(r.result || null); r.onerror = () => res(null);
    });
  } catch { return null; }
}
export async function savePanoBlob(blob){
  try{ const d = await db(); await new Promise((res, rej) => {
    const tx = d.transaction('main', 'readwrite');
    tx.objectStore('main').put(blob, 'pano'); tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  }); }catch{}
}
export async function loadSavedPano(){
  try{
    const d = await db();
    const blob = await new Promise(res => {
      const r = d.transaction('main').objectStore('main').get('pano');
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    });
    if (blob) applyBlob(blob, true);
  }catch{}
}

/* ---------- media application ---------- */
function applyBlob(blob, silent){
  const url = URL.createObjectURL(blob);
  if (blob.type.startsWith('video')){
    const v = document.createElement('video');
    v.src = url; v.loop = true; v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous';
    v.onloadeddata = () => {
      src = v; media = 'video'; ready = true;
      v.play().catch(() => {});
      if (!silent){ toast('360 video loaded. Look around with your phone'); setWorld('360'); blip(760, .1); }
    };
    v.onerror = () => toast('That video could not be read as 360 media');
  } else {
    const img = new Image();
    img.onload = () => {
      src = img; media = 'photo'; ready = true;
      if (!silent){ toast('360 photo loaded. Look around with your phone'); setWorld('360'); blip(760, .1); }
    };
    img.onerror = () => toast('That image could not be read as 360 media');
    img.src = url;
  }
}
export function pickPano(){
  let inp = document.getElementById('panoFile');
  if (!inp){
    inp = document.createElement('input');
    inp.type = 'file'; inp.id = 'panoFile'; inp.accept = 'image/*,video/*'; inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      applyBlob(f); savePanoBlob(f); inp.value = '';
    };
  }
  inp.click();
}
export function clearPano(){
  ready = false; src = null; media = null;
  db().then(d => d.transaction('main', 'readwrite').objectStore('main').delete('pano')).catch(() => {});
  setWorld('room'); toast('Back to your room');
}
export const panoReady = () => ready;

/* ---------- equirect strip renderer ---------- */
const D2R = Math.PI / 180;
export function drawPano(){
  if (!ready || !src) return;
  const ex = env.getContext('2d');
  if (!ex) return;
  const W = env.width / S.DPR, H = env.height / S.DPR;
  if (media === 'video' && src.readyState < 2) { ex.fillStyle = '#05070c'; ex.fillRect(0, 0, W, H); return; }
  const iw = src.videoWidth || src.naturalWidth, ih = src.videoHeight || src.naturalHeight;
  if (!iw || !ih) return;
  ex.fillStyle = '#05070c'; ex.fillRect(0, 0, W, H);
  const STRIP = 8;
  for (let px = 0; px < W; px += STRIP){
    const cx = px + STRIP / 2;
    // ray through the top and bottom edge of this strip -> yaw + elevation range
    const dirT = rayDir(cx, 0), dirB = rayDir(cx, H);
    const yawT = Math.atan2(dirT.x, -dirT.z), yawB = Math.atan2(dirB.x, -dirB.z);
    const elT = Math.asin(THREEclamp(dirT.y)), elB = Math.asin(THREEclamp(dirB.y));
    const yaw = Math.atan2((dirT.x + dirB.x) / 2, -(dirT.z + dirB.z) / 2);
    const u = ((yaw / (2 * Math.PI)) + .5) * iw;
    const sw = Math.max(1, Math.abs(yawT - yawB) / (2 * Math.PI) * iw * 1.02);
    const vT = ((.5 - elT / Math.PI)) * ih, vB = ((.5 - elB / Math.PI)) * ih;
    // wrap source x around the seam
    let sx = u - sw / 2;
    const dx = px, dw = STRIP + 1;
    sx = ((sx % iw) + iw) % iw;
    if (sx + sw <= iw){
      ex.drawImage(src, sx, Math.min(vT, vB), sw, Math.abs(vB - vT), dx, 0, dw, H);
    } else {
      const over = sx + sw - iw, w1 = sw - over;
      ex.drawImage(src, sx, Math.min(vT, vB), w1, Math.abs(vB - vT), dx, 0, dw * (w1 / sw), H);
      ex.drawImage(src, 0, Math.min(vT, vB), over, Math.abs(vB - vT), dx + dw * (w1 / sw), 0, dw * (over / sw), H);
    }
  }
}
const THREEclamp = v => Math.max(-.999, Math.min(.999, v));

/* ---------- actions ---------- */
if (new URLSearchParams(location.search).has('debug'))
  window.__MVR_PANO = {applyBlob, drawPano, state: () => ({ready, media})};
Object.assign(acts, {
  pano360: () => ready ? setWorld('360') : pickPano(),
  panoPick: () => pickPano(),
  panoClear: () => clearPano(),
  panoReplay: () => { if (media === 'video' && src){ src.currentTime = 0; src.play().catch(() => {}); } }
});
