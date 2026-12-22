/* Mobile VR — world/3D layer: space environment, 3D objects, air drawing,
   pop game, weather, clock, snapshot. */
import * as THREE from 'three';
import {S, $, ico, UP, glScene, gl, camera, cam, env, ex, fxg, scrOf, rayDir, fwd, place, dst, focal, toast} from './state.js?v=29';
import {acts, toggleMenu, hideRing, blip} from './ui.js?v=29';
import {saveKV, getKV} from './pano360.js?v=29';
import {onPanel} from './raycast.js?v=29';
import {q, NAMED, makePanel, getFlat, front, hidePanel, showPanel, panelVisible, layout} from './panels.js?v=29';
import {tickGlass} from './glass.js?v=29';


/* ---------- fireflies: living ambience, tinted by time of day ---------- */
const FLN = 150, fGeo = new THREE.BufferGeometry();
const fPos = new Float32Array(FLN * 3), fSeed = new Float32Array(FLN);
for (let i = 0; i < FLN; i++){
  fPos[i*3] = (Math.random() - .5) * 2600; fPos[i*3+1] = (Math.random() - .3) * 1500; fPos[i*3+2] = (Math.random() - .5) * 2600;
  fSeed[i] = Math.random() * Math.PI * 2;
}
fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
const hrNow = new Date().getHours();
const fMat = new THREE.PointsMaterial({
  color: hrNow >= 6 && hrNow < 17 ? 0x9fe9ff : hrNow < 20 ? 0xffd27a : 0x6fb6ff,
  size: 7, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true
});
const fliesPts = new THREE.Points(fGeo, fMat);
glScene.add(fliesPts);
export function setAmbience3d(v){ fliesPts.visible = v; }
export function tickFlies(t){
  for (let i = 0; i < FLN; i++){
    const a = fSeed[i];
    fPos[i*3+1] += Math.sin(t * .6 + a) * .35;
    fPos[i*3]   += Math.cos(t * .4 + a) * .3;
  }
  fGeo.attributes.position.needsUpdate = true;
}

/* ---------- clock + weather panels ---------- */
NAMED.clock = makePanel(`<div class="clk"><div class="clkTop"><b class="t">--:--</b>
  <svg class="clkRing" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="3"/>
  <circle class="clkArc" cx="20" cy="20" r="16" fill="none" stroke="#5ee0ff" stroke-width="3" stroke-linecap="round"
    stroke-dasharray="100.5" stroke-dashoffset="100.5" transform="rotate(-90 20 20)"/></svg></div>
  <span class="d"></span></div>`, 330, 'clockp');
NAMED.wx = makePanel(`<div class="wx"><div class="wxTop"><b class="wxT">--°</b><span class="wxI">${ico('i-cloud-sun')}</span></div>
  <div id="wxC" class="wxC">Getting weather…</div><div class="sub wxL"></div><div class="hrs wxH"></div></div>`, 380, 'wxp');

/* ---------- space world ---------- */
const stars = Array.from({length: 1400}, () => ({v: new THREE.Vector3().randomDirection().multiplyScalar(8000), s: Math.random() * 1.6 + .3, a: Math.random() * .7 + .3}));
const nebulas = [[0.6, 0.2, -1, '94,224,255'], [-1, 0.4, 0.2, '190,110,255'], [0.2, -0.3, 1, '255,120,170'], [0.3, 1, 0.2, '80,140,255']]
  .map(([x, y, z, c]) => ({v: new THREE.Vector3(x, y, z).normalize().multiplyScalar(8000), c}));
export function drawEnv(){
  ex.fillStyle = '#03050b'; ex.fillRect(0, 0, S.W, S.H);
  for (const n of nebulas){
    const [x, y, z] = scrOf(n.v);
    if (z > 1 || !isFinite(x) || !isFinite(y) || Math.abs(x) > S.W * 4 || Math.abs(y) > S.H * 4) continue;
    const g = ex.createRadialGradient(x, y, 0, x, y, Math.max(S.W, S.H) * .9);
    g.addColorStop(0, `rgba(${n.c},.32)`); g.addColorStop(1, `rgba(${n.c},0)`);
    ex.fillStyle = g; ex.fillRect(0, 0, S.W, S.H);
  }
  ex.fillStyle = '#fff';
  for (const s of stars){
    const [x, y, z] = scrOf(s.v);
    if (z > 1 || x < -5 || x > S.W + 5 || y < -5 || y > S.H + 5) continue;
    ex.globalAlpha = s.a; ex.fillRect(x, y, s.s, s.s);
  }
  ex.globalAlpha = 1;
}
export function setWorld(m){
  S.world = m; cam.style.opacity = m === 'room' ? 1 : 0; env.style.display = m === 'room' ? 'none' : 'block';
  $('#bRoom').classList.toggle('sel', m === 'room'); $('#bSpace').classList.toggle('sel', m === 'space');
  const bp = $('#bPano'); if (bp) bp.classList.toggle('sel', m === '360');
}

/* ---------- 3D objects ---------- */
const std = (color, o = {}) => new THREE.MeshStandardMaterial({color, roughness: .35, metalness: .2, ...o});
const MAKERS = [
  ['Planet', () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), std(0x3d7cff, {roughness: .6})));
    const ring = new THREE.Mesh(new THREE.RingGeometry(140, 205, 72), std(0xffc46b, {side: THREE.DoubleSide, transparent: true, opacity: .75}));
    ring.rotation.x = -1.2; g.add(ring);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(22, 24, 16), std(0xdddddd));
    moon.userData.orbit = 260; g.add(moon); g.userData.moon = moon; return g;
  }],
  ['Rocket', () => {
    const g = new THREE.Group(), red = std(0xff3b4e);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 190, 32), std(0xf2f4f8, {metalness: .4})));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(42, 95, 32), red); nose.position.y = 142; g.add(nose);
    const win = new THREE.Mesh(new THREE.SphereGeometry(17, 20, 14), std(0x5ee0ff, {metalness: .6, roughness: .1}));
    win.position.set(0, 40, 36); g.add(win);
    for (let i = 0; i < 3; i++){
      const fin = new THREE.Mesh(new THREE.BoxGeometry(6, 70, 55), red);
      const a = i * Math.PI * 2 / 3; fin.position.set(Math.sin(a) * 52, -80, Math.cos(a) * 52); fin.rotation.y = a; g.add(fin);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(30, 80, 24), new THREE.MeshBasicMaterial({color: 0xffa531}));
    flame.position.y = -135; flame.rotation.x = Math.PI; g.add(flame); g.userData.flame = flame; return g;
  }],
  ['Knot', () => new THREE.Group().add(new THREE.Mesh(new THREE.TorusKnotGeometry(85, 26, 180, 24), std(0xff4fd8, {metalness: .7, roughness: .2})))],
  ['Crystal', () => new THREE.Group().add(new THREE.Mesh(new THREE.IcosahedronGeometry(115, 0), std(0x5ee0ff, {flatShading: true, metalness: .3, roughness: .1, transparent: true, opacity: .9})))],
  ['Donut', () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusGeometry(90, 45, 32, 64), std(0xc98a4b, {roughness: .8})));
    const icing = new THREE.Mesh(new THREE.TorusGeometry(90, 47, 32, 64, Math.PI * 2), std(0xff7eb8, {roughness: .4}));
    icing.scale.z = .55; icing.position.z = 14; g.add(icing); return g;
  }]
];
let nextObj = 0;
export function addObject(kind){
  const k = kind === undefined ? nextObj++ % MAKERS.length : kind, [name, make] = MAKERS[k];
  const g = make(); g.userData.isRoot = true; g.userData.spin = true; g.userData.kind = k;
  if (kind !== undefined){ glScene.add(g); S.objects.push(g); return g; }
  const n = S.objects.length, dir = rayDir(S.W / 2, S.H / 2).applyAxisAngle(UP, ((n % 3) - 1) * .12);
  g.position.copy(dir.normalize()).multiplyScalar(850); g.scale.setScalar(.7); g.rotation.set(.3, 0, 0);
  glScene.add(g); S.objects.push(g); toast(`${name} added. Pinch + hold to spin it`);
}
export function animObjects(dt, t){
  tickFlies(t);
  for (const o of S.objects){
    const sv = o.userData.spinVel;
    if (sv && (Math.abs(sv.y) > .0015 || Math.abs(sv.x) > .0015)){
      o.rotation.y += sv.y; o.rotation.x += sv.x;
      sv.y *= .965; sv.x *= .955;
    } else if (o.userData.spin) o.rotation.y += dt * .5;
    const m = o.userData.moon; if (m) m.position.set(Math.cos(t * .8) * 260, Math.sin(t * .8) * 40, Math.sin(t * .8) * 260);
    const f = o.userData.flame; if (f) f.scale.y = .8 + Math.sin(t * 30) * .2;
  }
}

/* ---------- modes: ui / draw / game ---------- */
export function setMode(m){
  if (S.mode === 'game' && m !== 'game') endGame();
  S.mode = m; $('#drawBar').hidden = m !== 'draw'; $('#gameBar').hidden = m !== 'game';
  toggleMenu(false);
}

/* ---------- air drawing: strokes live in 3D, hand size sets depth ---------- */
export const strokes = [];
export function penPoint(x, y, size){
  const d = THREE.MathUtils.clamp(110000 / Math.max(size, 40), 450, 1700);
  return rayDir(x, y).multiplyScalar(d);
}
function strokeWorld(s, v){ return s.panel ? s.panel.localToWorld(v.clone()) : v; }
export function drawFx(dt){
  fxg.clearRect(0, 0, S.W, S.H);
  if (S.world === 'room' && S.grade !== false && !getFlat?.()){
    // cinematic passthrough grade: key light tinted by time of day + vignette, breathing slowly
    const t = performance.now() / 1000, breathe = .5 + .5 * Math.sin(t * .13);
    const hr = new Date().getHours();
    // morning 6-10 cool gold · day 10-16 neutral warm · golden 16-20 amber · night deep blue
    const KC = hr < 6 ? [96, 130, 220] : hr < 10 ? [255, 205, 130] : hr < 16 ? [255, 196, 128] : hr < 20 ? [255, 158, 84] : [110, 140, 230];
    const KI = hr < 6 ? .05 : hr < 10 ? .06 : hr < 16 ? .055 : hr < 20 ? .085 : .05;
    const warm = fxg.createRadialGradient(S.W * .22, -S.H * .1, 0, S.W * .22, -S.H * .1, Math.max(S.W, S.H) * .95);
    warm.addColorStop(0, `rgba(${KC[0]},${KC[1]},${KC[2]},${KI + .02 * breathe})`);
    warm.addColorStop(1, `rgba(${KC[0]},${KC[1]},${KC[2]},0)`);
    fxg.fillStyle = warm; fxg.fillRect(0, 0, S.W, S.H);
    const vig = fxg.createRadialGradient(S.W / 2, S.H / 2, Math.min(S.W, S.H) * .42, S.W / 2, S.H / 2, Math.max(S.W, S.H) * .78);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(2,4,10,.30)');
    fxg.fillStyle = vig; fxg.fillRect(0, 0, S.W, S.H);
  }
  fxg.lineCap = fxg.lineJoin = 'round';
  for (const s of strokes){
    if (s.pts.length < 2) continue;
    if (s.panel && s.panel.element.hidden) continue;
    const w = (s.panel ? 6 : 9) * 1000 / strokeWorld(s, s.pts[0]).length();
    for (const [lw, alpha, col] of [[w * 2.6, .25, s.c], [w, 1, s.c], [w * .35, .9, '#fff']]){
      fxg.globalAlpha = alpha; fxg.strokeStyle = col; fxg.lineWidth = lw; fxg.beginPath();
      let pen = false;
      for (const v of s.pts){
        const [x, y, z] = scrOf(strokeWorld(s, v));
        if (z > 1){ pen = false; continue; }
        pen ? fxg.lineTo(x, y) : fxg.moveTo(x, y); pen = true;
      }
      fxg.stroke();
    }
  }
  fxg.globalAlpha = 1;
  for (let i = parts.length - 1; i >= 0; i--){
    const p = parts[i]; p.l -= dt; if (p.l <= 0){ parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt;
    fxg.globalAlpha = p.l / .6; fxg.fillStyle = p.c; fxg.beginPath(); fxg.arc(p.x, p.y, 6, 0, 7); fxg.fill();
  }
  fxg.globalAlpha = 1;
}

/* ---------- pop game ---------- */
const balloons = [], parts = [];
let game = null;
function startGame(){
  setMode('game'); balloons.forEach(b => glScene.remove(b)); balloons.length = 0;
  game = {t: 60, score: 0, spawn: 0, f: (() => { const f = rayDir(S.W / 2, S.H / 2); f.y *= .5; return f.normalize(); })()};
  toast('Touch balloons with your fingertip!');
}
function spawnBalloon(){
  const g = new THREE.Group(), col = new THREE.Color().setHSL(Math.random(), .85, .58);
  const b = new THREE.Mesh(new THREE.SphereGeometry(60, 28, 20), std(col, {roughness: .25, metalness: .1})); b.scale.y = 1.15; g.add(b);
  const knot = new THREE.Mesh(new THREE.ConeGeometry(9, 14, 10), std(col)); knot.position.y = -72; knot.rotation.x = Math.PI; g.add(knot);
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -78, 0), new THREE.Vector3(8, -150, 0), new THREE.Vector3(-4, -220, 0)]), new THREE.LineBasicMaterial({color: 0xffffff})));
  const dir = game.f.clone().applyAxisAngle(UP, (Math.random() - .5) * 2.2); dir.y += Math.random() * .3 - .3; dir.normalize();
  g.position.copy(dir).multiplyScalar(900 + Math.random() * 500);
  g.userData = {vy: 45 + Math.random() * 50, life: 0, col: '#' + col.getHexString(), ph: Math.random() * 6};
  glScene.add(g); balloons.push(g);
}
export function updGame(dt, tips){
  if (!game) return;
  game.t -= dt; game.spawn -= dt;
  if (game.spawn <= 0){ spawnBalloon(); game.spawn = Math.max(.45, .95 - (60 - game.t) * .008); }
  const fl = focal();
  for (let i = balloons.length - 1; i >= 0; i--){
    const b = balloons[i], u = b.userData; u.life += dt;
    b.position.y += u.vy * dt; b.position.x += Math.sin(u.life * 2 + u.ph) * 12 * dt;
    if (u.life > 10){ glScene.remove(b); balloons.splice(i, 1); continue; }
    const [x, y, z] = scrOf(b.position); if (z > 1) continue;
    const depth = -b.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
    const r = 70 * fl / depth;
    if (tips.some(p => Math.hypot(p[0] - x, p[1] - y) < r * 1.15)){
      game.score++; glScene.remove(b); balloons.splice(i, 1);
      for (let k = 0; k < 16; k++){ const a = Math.random() * 7, s = 120 + Math.random() * 260; parts.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: .6, c: u.col}); }
    }
  }
  $('#score').textContent = `${game.score} popped · ${Math.ceil(game.t)}s`;
  if (game.t <= 0) setMode('ui');
}
export function endGame(){
  if (!game) return;
  let best = 0; try { best = Math.max(+localStorage.getItem('skv-best') || 0, game.score); localStorage.setItem('skv-best', best); } catch { best = game.score; }
  toast(`Game over! ${game.score} popped · Best ${best}`);
  balloons.forEach(b => glScene.remove(b)); balloons.length = 0; game = null;
}

/* ---------- weather (Open-Meteo, no key) ---------- */
const WMO = c => c === 0 ? [ico('i-sun'), 'Clear'] : c <= 2 ? [ico('i-cloud-sun'), 'Partly cloudy'] : c === 3 ? [ico('i-cloud'), 'Cloudy'] : c <= 48 ? [ico('i-fog'), 'Fog'] :
  c <= 57 ? [ico('i-rain'), 'Drizzle'] : c <= 67 ? [ico('i-rain'), 'Rain'] : c <= 77 ? [ico('i-snow'), 'Snow'] : c <= 82 ? [ico('i-rain'), 'Showers'] : [ico('i-storm'), 'Thunderstorm'];
export function loadWeather(){
  (async () => {
    const wx = NAMED.wx;
    let lat = 11.0168, lon = 76.9558, name = 'Coimbatore';
    try {
      const p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, {timeout: 8000, maximumAge: 600000}));
      lat = p.coords.latitude; lon = p.coords.longitude; name = '';
    } catch {}
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&hourly=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=2&timezone=auto`);
      const d = await r.json(), c = d.current, [ic, txt] = WMO(c.weather_code);
      q(wx, '.wxT').textContent = Math.round(c.temperature_2m) + '°';
      q(wx, '.wxI').innerHTML = ic;
      q(wx, '.wxC').textContent = `${txt} · H ${Math.round(d.daily.temperature_2m_max[0])}° L ${Math.round(d.daily.temperature_2m_min[0])}°`;
      const i0 = Math.max(0, d.hourly.time.findIndex(t => t >= c.time.slice(0, 13)));
      q(wx, '.wxH').innerHTML = [1, 2, 3, 4, 5].map(k => {
        const i = i0 + k, t = d.hourly.time[i]; if (!t) return '';
        return `<div>${t.slice(11, 13)}h<i>${WMO(d.hourly.weather_code[i])[0]}</i>${Math.round(d.hourly.temperature_2m[i])}°</div>`;
      }).join('');
      if (!name){
        try {
          const g = await (await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`)).json();
          name = g.city || g.locality || g.principalSubdivision || 'Your location';
        } catch { name = 'Your location'; }
      }
      q(wx, '.wxL').textContent = `${name} · Humidity ${c.relative_humidity_2m}% · Wind ${Math.round(c.wind_speed_10m)} km/h`;
    } catch { q(wx, '.wxC').textContent = 'Weather unavailable right now'; }
  })();
}

/* ---------- clock ---------- */
export function tickClock(){
  const d = new Date(), clk = NAMED.clock;
  q(clk, '.t').textContent = d.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
  q(clk, '.d').textContent = d.toLocaleDateString([], {weekday: 'long', day: 'numeric', month: 'short'});
  // seconds arc: the clock breathes through each minute
  const s = d.getSeconds() + d.getMilliseconds() / 1000;
  q(clk, '.clkArc').style.strokeDashoffset = (100.5 * (1 - s / 60)).toFixed(2);
}

/* ---------- snapshot: room + screens + 3D + drawings in one picture ---------- */
const PNAME = {vid: 'YouTube', info: 'Hand controls', clock: '', wx: '', web: 'Browser', kb: 'Keyboard', stocks: 'Stocks', sp: 'Spotify', ps: 'Desktop'};
function snapshot(){
  const c = document.createElement('canvas'); c.width = S.W * S.DPR; c.height = S.H * S.DPR;
  const x = c.getContext('2d'); x.scale(S.DPR, S.DPR);
  if (S.world === 'room' && cam.videoWidth){ const vw = cam.videoWidth, vh = cam.videoHeight, s = Math.max(S.W / vw, S.H / vh); x.drawImage(cam, (S.W - vw * s) / 2, (S.H - vh * s) / 2, vw * s, vh * s); }
  else { x.drawImage(env, 0, 0, S.W, S.H); }
  for (const [k, o] of Object.entries(NAMED)){
    const el = o.element; if (el.hidden) continue;
    const w = el.offsetWidth / 2, h = el.offsetHeight / 2;
    const qd = [[-w, h], [w, h], [w, -h], [-w, -h]].map(([a, b]) => scrOf(o.localToWorld(new THREE.Vector3(a, b, 0))));
    if (qd.some(p => p[2] > 1 || !isFinite(p[0]))) continue;
    x.beginPath(); qd.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath();
    x.fillStyle = 'rgba(18,20,28,.82)'; x.fill(); x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 1.5; x.stroke();
    const cx = qd.reduce((a, p) => a + p[0], 0) / 4, cy = qd.reduce((a, p) => a + p[1], 0) / 4, pw = Math.hypot(qd[1][0] - qd[0][0], qd[1][1] - qd[0][1]);
    const label = k === 'clock' ? q(NAMED.clock, '.t').textContent : k === 'wx' ? `${q(NAMED.wx, '.wxC').textContent.split(' · ')[0]} ${q(NAMED.wx, '.wxT').textContent}` : PNAME[k];
    x.fillStyle = '#fff'; x.font = `700 ${Math.max(12, Math.min(40, pw / 9))}px -apple-system,system-ui,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(label, cx, cy);
  }
  gl.render(glScene, camera); x.drawImage($('#gl'), 0, 0, S.W, S.H);
  x.drawImage($('#fx'), 0, 0, S.W, S.H); x.drawImage($('#hands'), 0, 0, S.W, S.H);
  x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(S.W - 128, S.H - 40, 116, 28);
  x.fillStyle = '#5ee0ff'; x.font = '700 15px -apple-system,system-ui,sans-serif'; x.textAlign = 'center'; x.fillText('Mobile VR', S.W - 70, S.H - 25);
  const url = c.toDataURL('image/jpeg', .9);
  $('#shotImg').src = url; $('#shot').hidden = false; hideRing(); toggleMenu(false);
  $('#shareB').onclick = async () => {
    try { const blob = await (await fetch(url)).blob(), f = new File([blob], 'mobile-vr.jpg', {type: 'image/jpeg'});
      if (navigator.canShare && navigator.canShare({files: [f]})) await navigator.share({files: [f], title: 'Mobile VR'}); else toast('Long-press the picture to save it');
    } catch {}
  };
}

/* ---------- photo frame: any photo becomes a floating 3D picture ---------- */
function buildPhotoFrame(img){
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
        const H = 260, W = H * (img.naturalWidth / img.naturalHeight);
        const g = new THREE.Group();
        const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 16, H + 16, 8), std(0x1a2030, {roughness: .5, metalness: .3}));
        frame.position.z = -5; g.add(frame);
        const pic = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({map: tex}));
        g.add(pic);
        g.userData.isRoot = true; g.userData.spin = false;
        const n = S.objects.length, dir = rayDir(S.W / 2, S.H / 2).applyAxisAngle(UP, ((n % 3) - 1) * .12);
        g.position.copy(dir.normalize()).multiplyScalar(850);
        glScene.add(g); S.objects.push(g);
        return g;
}
export async function restorePhoto(){
  try{
    const blob = await getKV('photoframe');
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { buildPhotoFrame(img); URL.revokeObjectURL(url); };
    img.src = url;
  } catch {}
}
export function photo3d(){
  let inp = document.getElementById('photoFile');
  if (!inp){
    inp = document.createElement('input');
    inp.type = 'file'; inp.id = 'photoFile'; inp.accept = 'image/*'; inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = () => {
      const file = inp.files && inp.files[0]; inp.value = '';
      if (!file) return;
      saveKV('photoframe', file);
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        buildPhotoFrame(img);
        URL.revokeObjectURL(url);
        toast('Photo placed in your room. Pinch + hold to move it');
        blip(760, .1);
      };
      img.onerror = () => toast('Could not read that image');
      img.src = url;
    };
  }
  inp.click();
}

/* ---------- scene presets: one-tap room transformations ---------- */
function only(names){
  for (const [k, o] of Object.entries(NAMED)){
    if (!o || !o.element) continue;
    if (names.includes(k)) showPanel(o); else hidePanel(o);
  }
}
const PRESETS = {
  movie: () => {
    only(['vid', 'info']);
    front(NAMED.vid); NAMED.vid.userData.dist = 1500;
    place(NAMED.vid, fwd(), 1500);
    toast('Movie night — pinch Play, tap Sound');
  },
  work: () => {
    only(['web', 'notesPanel', 'kb', 'info']);
    layout();
    front(NAMED.web, .05); front(NAMED.notesPanel, -.02, .55);
    toast('Work setup ready');
  },
  dash: () => {
    only(['clock', 'wx', 'stocks', 'info']);
    layout();
    front(NAMED.stocks, .1, -.6);
    toast('Dashboard up');
  },
  all: () => {
    for (const o of Object.values(NAMED)) if (o && o.element) showPanel(o);
    layout();
    toast('Everything back in front of you');
  }
};

/* ---------- world / play actions ---------- */
Object.assign(acts, {
  room: () => setWorld('room'), space: () => setWorld('space'), pMovie: PRESETS.movie, pWork: PRESETS.work,
  pDash: PRESETS.dash, pAll: PRESETS.all, photo3d,
  worldT: () => setWorld(S.world === 'room' ? 'space' : 'room'),
  wxHere: () => { NAMED.wx.element.hidden = false; $('#bWx').textContent = 'Hide weather'; },
  wx: e => { NAMED.wx.element.hidden = !NAMED.wx.element.hidden; e.textContent = NAMED.wx.element.hidden ? 'Show weather' : 'Hide weather'; },
  draw: () => { setMode('draw'); toast('Pinch and move to draw. Hand closer = nearer'); },
  game: () => startGame(),
  obj: () => { addObject(); toggleMenu(false); },
  clearObj: () => { S.objects.forEach(o => glScene.remove(o)); S.objects.length = 0; },
  col: e => { S.penColor = e.dataset.c; document.querySelectorAll('.sw').forEach(b => b.classList.toggle('sel', b === e)); },
  keepDraw: e => { S.keepDraw = !S.keepDraw; try { localStorage.setItem('skv-keepdraw', S.keepDraw ? '1' : ''); } catch {} e.textContent = 'Keep drawings: ' + (S.keepDraw ? 'On' : 'Off'); },
  penMode: e => { S.penLine = !S.penLine; e.innerHTML = ico('i-pen') + (S.penLine ? ' Line' : ' Free'); toast(S.penLine ? 'Line: pinch at start, move, let go at end' : 'Free drawing'); },
  undo: () => strokes.pop(),
  clearDraw: () => { strokes.length = 0; toast('Drawings cleared'); },
  exitMode: () => setMode('ui'),
  snap: () => snapshot(), shotClose: () => { $('#shot').hidden = true; }
});
