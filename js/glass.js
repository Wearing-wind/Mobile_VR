/* Mobile VR — 3D glass layer: a fresnel "glass slab" rendered in WebGL for each
   CSS3D panel. The DOM panel keeps content + backdrop blur; the slab adds what
   CSS physically cannot: a bright fresnel rim that catches the light, a slow
   specular sheen that drifts across the surface, and edge chromatic fringe.
   One shared ShaderMaterial, N quads — trivially cheap on a phone. */
import * as THREE from 'three';
import {S, glScene, camera} from './state.js?v=29';
import {panelVisible} from './panels.js?v=29';

const VERT = `
varying vec2 vUv;
varying vec3 vView;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

/* rounded-rect SDF mask, fresnel-weighted rim, drifting sheen band,
   faint chromatic fringe on the rim (r/g/b sampled at slightly different radii) */
const FRAG = `
varying vec2 vUv;
varying vec3 vView;
uniform float uTime;
uniform float uAspect;
uniform float uOpacity;
uniform vec3 uTint;

float sdRound(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
void main(){
  vec2 p = (vUv - 0.5) * vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0));
  vec2 b = vec2(max(uAspect, 1.0) * 0.5, max(1.0 / uAspect, 1.0) * 0.5);
  float d = sdRound(p, b - 0.012, 0.045);
  float body = 1.0 - smoothstep(-0.012, 0.004, d);
  float fres = pow(1.0 - abs(dot(normalize(vView), vec3(0.0, 0.0, 1.0))), 2.2);
  // rim: fresnel-boosted, sampled at three radii for chromatic fringe
  float rR = smoothstep(-0.004, 0.002, d) * (1.0 - smoothstep(0.002, 0.016, d));
  float rG = smoothstep(-0.002, 0.004, d) * (1.0 - smoothstep(0.004, 0.018, d));
  float rB = smoothstep(0.000, 0.006, d) * (1.0 - smoothstep(0.006, 0.020, d));
  vec3 rim = vec3(rR, rG, rB) * (0.55 + 1.3 * fres);
  // drifting specular sheen
  float sheenX = fract(p.x * 0.5 - uTime * 0.045 + p.y * 0.18);
  float sheen = smoothstep(0.62, 0.72, sheenX) * smoothstep(0.86, 0.74, sheenX) * 0.10;
  // faint cool fill so the slab reads as a pane, not a hole
  float fill = body * 0.045 + sheen * body;
  vec3 col = uTint * rim * uOpacity + vec3(0.75, 0.9, 1.0) * fill;
  float a = clamp(rim * uOpacity + fill, 0.0, 1.0) * body;
  if (a < 0.008) discard;
  gl_FragColor = vec4(col, a);
}`;

const mat = new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: FRAG,
  uniforms: {uTime: {value: 0}, uAspect: {value: 1.6}, uOpacity: {value: 1}, uTint: {value: new THREE.Color(0x9fd8ff)}},
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
});

const slabs = new Map();   // CSS3DObject -> {mesh, w, h}
let glassOn = true;
export function setGlassEnabled(v){
  glassOn = v;
  for (const s of slabs.values()) s.mesh.visible = v;
}

const SLAB_CAP = 6;
function slabFor(o){
  let s = slabs.get(o);
  if (!s){
    if (slabs.size >= SLAB_CAP) return null;   // perf cap: slabs only on the first 6 panels
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.renderOrder = -1;
    glScene.add(mesh);
    s = {mesh, w: 0, h: 0};
    slabs.set(o, s);
  }
  return s;
}

export function tickGlass(dt, t){
  mat.uniforms.uTime.value = t;
  const camPos = camera.position;
  for (const o of S.panels){
    const visible = panelVisible(o);
    const s = slabFor(o);
    if (!s) continue;
    s.mesh.visible = visible;
    if (!visible) continue;
    const el = o.element;
    const w = el.offsetWidth || 300, h = el.offsetHeight || 200;
    if (w !== s.w || h !== s.h){
      s.w = w; s.h = h;
      s.mesh.scale.set(w * 1.03, h * 1.03, 1);          // slab sits just proud of the panel edge
      s.mesh.material.uniforms.uAspect.value = w / h;   // shared uniform: last writer wins, fine (all slabs same aspect path)
    }
    // follow the panel, pulled ~1.5% toward the eye so the rim reads as a bezel in front
    s.mesh.position.copy(o.position).lerp(camPos, 0.015);
    // face the camera on yaw only — keeps a touch of fresnel variation top/bottom
    s.mesh.quaternion.copy(camera.quaternion);
  }
  // drop slabs of removed panels
  for (const [o, s] of slabs){
    if (!S.panels.includes(o)){ glScene.remove(s.mesh); s.mesh.geometry.dispose(); slabs.delete(o); }
  }
}
