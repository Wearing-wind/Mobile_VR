/* Mobile VR — raycast laser pointer: hit-testing and the glowing aim beam.
   The beam is drawn from the tracked palm to the smoothed cursor with a
   reticle at the target; hovering panels/buttons lights it cyan. */
import * as THREE from 'three';
import {S, camera, scrOf} from './state.js?v=12';

const ray = new THREE.Raycaster();

/* DOM pick: which [data-act] control is under the hand cursor */
export function pick(x, y){
  const el = document.elementFromPoint(x, y), b = el ? el.closest('[data-act]') : null;
  if (b && S.mode !== 'ui' && !b.closest('#hud')) return null;   // drawing/game: screens ignore your hand
  return b;
}

/* quad hit-test for tilted CSS3D panels */
function inQuad(x, y, qd){
  let s = 0;
  for (let i = 0; i < 4; i++){
    const a = qd[i], b = qd[(i + 1) % 4], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (c){ if (!s) s = Math.sign(c); else if (Math.sign(c) !== s) return false; }
  }
  return true;
}
export function panelAt(x, y){
  let best = null;
  for (const o of S.panels){
    const el = o.element; if (el.hidden) continue;
    const w = el.offsetWidth / 2 + 30, h = el.offsetHeight / 2 + 30; if (!w || !h) continue;
    const qd = [[-w, h], [w, h], [w, -h], [-w, -h]].map(([a, b]) => scrOf(o.localToWorld(new THREE.Vector3(a, b, 0))));
    if (qd.some(p => p[2] > 1 || !isFinite(p[0]))) continue;
    if (inQuad(x, y, qd)){ const c = scrOf(o.position), d = Math.hypot(c[0] - x, c[1] - y); if (!best || d < best.d) best = {o, d}; }
  }
  return best && best.o;
}
export function objAt(x, y){
  if (!S.objects.length) return null;
  ray.setFromCamera(new THREE.Vector2(x / S.W * 2 - 1, -(y / S.H) * 2 + 1), camera);
  const h = ray.intersectObjects(S.objects, true)[0]; if (!h) return null;
  let o = h.object; while (o && !o.userData.isRoot) o = o.parent; return o;
}
/* panel-local point under a screen position (for drawing on panels) */
export function onPanel(o, x, y){
  const d = rayDir(x, y), n = new THREE.Vector3(0, 0, 1).applyQuaternion(o.quaternion), den = n.dot(d);
  if (Math.abs(den) < 1e-4) return null;
  const hit = d.multiplyScalar(n.dot(o.position) / den), loc = o.worldToLocal(hit); loc.z = 3; return loc;
}

/* glowing laser beam + reticle at the target point */
export function drawBeam(gx, x0, y0, x1, y1, hot, color){
  const col = color || (hot ? '#5ee0ff' : '#ffffff');
  const g = gx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, 'rgba(94,224,255,0)');
  g.addColorStop(.55, hot ? 'rgba(94,224,255,.28)' : 'rgba(255,255,255,.18)');
  g.addColorStop(1, hot ? 'rgba(94,224,255,.9)' : 'rgba(255,255,255,.7)');
  gx.lineCap = 'round';
  // soft outer glow pass
  gx.globalAlpha = .5; gx.strokeStyle = g; gx.lineWidth = 6;
  gx.beginPath(); gx.moveTo(x0, y0); gx.lineTo(x1, y1); gx.stroke();
  // crisp core
  gx.globalAlpha = 1; gx.lineWidth = 2.2;
  gx.beginPath(); gx.moveTo(x0, y0); gx.lineTo(x1, y1); gx.stroke();
  // reticle
  gx.globalAlpha = 1; gx.strokeStyle = col; gx.lineWidth = 2.4;
  gx.beginPath(); gx.arc(x1, y1, hot ? 16 : 11, 0, 7); gx.stroke();
  gx.beginPath(); gx.arc(x1, y1, 2.6, 0, 7); gx.fillStyle = col; gx.fill();
  if (hot){
    for (let i = 0; i < 4; i++){
      const a = i * Math.PI / 2 + Math.PI / 4;
      gx.beginPath();
      gx.moveTo(x1 + Math.cos(a) * 22, y1 + Math.sin(a) * 22);
      gx.lineTo(x1 + Math.cos(a) * 30, y1 + Math.sin(a) * 30);
      gx.stroke();
    }
  }
}
