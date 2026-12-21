/* Mobile VR — cloud layer: talks to the zero-dependency backend at /api/.
   Backs up and restores your whole room state (panel layout, notes, gesture
   tuning, ring usage, YouTube queue/history, game best) so nothing is lost
   when you clear browser data or switch phones. Auto-backs-up quietly. */
import {S, $, toast} from './state.js?v=26';
import {acts, blip} from './ui.js?v=26';

const KEYS = ['skv-layout-v1', 'skv-notes-v1', 'skv-tune-v1', 'skv-appuse-v1',
  'mobile_vr_yt_queue', 'mobile_vr_yt_hist', 'mobile_vr_yt_auto', 'mobile_vr_yt_loop',
  'skv-best', 'skv-keepdraw', 'skv-coached-v1', 'skv-ambience'];

const CKEY = 'skv-cloudkey-v1';
function deviceKey(){
  let k = null;
  try { k = localStorage.getItem(CKEY); } catch {}
  if (!k){
    k = 'mvr-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    try { localStorage.setItem(CKEY, k); } catch {}
  }
  return k;
}

const API = '/api';
let lastPush = 0, cloudOK = null;

async function jfetch(url, opts){
  const r = await fetch(API + url, {credentials: 'omit', ...opts});
  const t = await r.text();
  try { return JSON.parse(t); } catch { throw new Error('bad response ' + r.status); }
}

export function snapshot(){
  const data = {v: 1, ts: Date.now(), ua: navigator.userAgent.slice(0, 80)};
  for (const k of KEYS){
    try { const v = localStorage.getItem(k); if (v !== null) data[k] = v; } catch {}
  }
  return data;
}

export async function cloudSave(quiet){
  try{
    const res = await jfetch('/sync/' + deviceKey(), {
      method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(snapshot())
    });
    cloudOK = true; lastPush = Date.now();
    if (!quiet){ toast('Room backed up to the cloud'); blip(820, .1); }
    return res;
  } catch (e){
    cloudOK = false;
    if (!quiet) toast('Cloud save failed — is the backend running?');
    return null;
  }
}

export async function cloudLoad(){
  try{
    const res = await jfetch('/sync/' + deviceKey());
    if (!res || !res.v){ toast('No cloud backup found for this room yet'); return null; }
    let applied = 0;
    for (const k of KEYS){
      if (res[k] !== undefined){ try { localStorage.setItem(k, res[k]); applied++; } catch {} }
    }
    toast('Restored ' + applied + ' items from the cloud — reloading');
    blip(920, .12);
    setTimeout(() => location.reload(), 900);
    return res;
  } catch (e){
    toast('Cloud load failed — is the backend running?');
    return null;
  }
}

/* quiet auto-backup: every 6 minutes while open, plus on hide */
export function cloudAuto(){
  setInterval(() => { if (Date.now() - lastPush > 5.5 * 60 * 1000) cloudSave(true); }, 6 * 60 * 1000);
  addEventListener('pagehide', () => { try { navigator.sendBeacon && navigator.sendBeacon(API + '/sync/' + deviceKey(), new Blob([JSON.stringify(snapshot())], {type: 'application/json'})); } catch {} });
}

export async function cloudStatus(){
  try{
    const h = await jfetch('/health');
    cloudOK = true;
    return `Cloud OK · ${h.visits} visits`;
  } catch { cloudOK = false; return 'Cloud offline'; }
}

Object.assign(acts, {
  cloudSave: () => cloudSave(false),
  cloudLoad: () => cloudLoad()
});

/* ---------- media library (server-backed My 360 gallery) ---------- */
export async function mediaList(){
  try { return (await jfetch('/media')).items || []; } catch { return []; }
}
export async function mediaUpload(name, blob, onProgress){
  const b64 = await new Promise(res => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result.split(',')[1]);
    fr.readAsDataURL(blob);
  });
  return jfetch('/media', {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({name, type: blob.type, data: b64})});
}
