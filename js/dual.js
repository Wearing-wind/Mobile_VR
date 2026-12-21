/* Mobile VR — dual-lens experiment: try the phone's second back camera
   (ultrawide on most Androids) as the hand-tracking source while the main
   lens stays on screen. Auto-reverts if the lens can't deliver hands.
   iPhone Safari can't select lenses: falls back gracefully. */
import {S, $, toast, camTrack} from './state.js?v=21';
import {acts, blip} from './ui.js?v=21';
import {setHandsSource, resetHandTrack, detectHits} from './hands.js?v=21';

let trial = null;   // {stream, video, until, hits0, dev}

function stopTrial(){
  if (!trial) return;
  setHandsSource(null);                    // back to the main lens
  resetHandTrack();
  trial.stream.getTracks().forEach(t => t.stop());
  trial.video.srcObject = null;
  trial = null;
}

async function listCams(){
  try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch { return []; }
}
function currentDeviceId(){
  const t = camTrack;
  return t && t.getSettings ? (t.getSettings().deviceId || null) : null;
}

export async function dualLens(){
  if (trial){ stopTrial(); setDualBtn('off'); toast('Back to the main lens for hands'); blip(420, .08); return; }
  setDualBtn('try');
  toast('Looking for a second back camera…');
  const cams = await listCams();
  const cur = currentDeviceId();
  const others = cams.filter(d => d.deviceId && d.deviceId !== cur);
  if (!others.length){
    setDualBtn('off');
    toast('No second lens exposed by this browser — main camera stays');
    return;
  }
  for (const d of others.slice(0, 3)){
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {deviceId: {exact: d.deviceId}, width: {ideal: 640}, height: {ideal: 480}}, audio: false
      });
    } catch (e) { continue; }
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.style.display = 'none';
    v.srcObject = stream;
    document.body.appendChild(v);
    try { await v.play(); } catch {}
    // 12 s trial: run hand detection on this lens and count hits
    trial = {stream, video: v, until: performance.now() + 12000, hits0: detectHits(), dev: d};
    setHandsSource(v);
    resetHandTrack();
    setDualBtn('on');
    toast('Testing the second lens for 12s — show a hand to it');
    setTimeout(trialVerdict, 12200);
    return;
  }
  setDualBtn('off');
  toast('Second lens could not start (iOS blocks it) — main camera stays');
}

function trialVerdict(){
  if (!trial) return;
  const hits = detectHits() - trial.hits0;
  const label = trial.dev.label || 'second lens';
  if (hits >= 3){
    toast(label + ' is now tracking your hands. Tap Dual lens again to revert');
    blip(880, .12);
  } else {
    stopTrial();
    setDualBtn('off');
    toast('No hands seen on that lens — back to the main camera');
    blip(420, .08);
  }
}

function setDualBtn(mode){
  const b = $('#bDual'); if (!b) return;
  b.textContent = mode === 'try' ? 'Dual lens…' : mode === 'on' ? 'Dual lens: ON' : 'Dual lens';
  b.classList.toggle('sel', mode === 'on');
}

Object.assign(acts, { dualLens });
