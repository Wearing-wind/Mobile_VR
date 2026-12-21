/* Mobile VR — ambience: a barely-there spatial room tone (filtered noise with a
   slow breathing filter) that makes the space feel inhabited. Toggle + persist. */
import {S, toast} from './state.js?v=18';
import {acts, blip} from './ui.js?v=18';

let ctx = null, gain = null, filter = null, lfo = null, on = false;
const KEY = 'skv-ambience';

function build(){
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++){          // pink-ish via leaky integration
    const w = Math.random() * 2 - 1;
    last = last * .96 + w * .04; d[i] = last * 3.2;
  }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 320; filter.Q.value = .6;
  gain = ctx.createGain(); gain.gain.value = 0;
  lfo = ctx.createOscillator(); lfo.frequency.value = .07;
  const lg = ctx.createGain(); lg.gain.value = 110;
  lfo.connect(lg); lg.connect(filter.frequency);
  src.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
  src.start(); lfo.start();
}

export function ambienceToggle(){
  if (!on){
    try{
      if (!ctx) build();
      if (ctx.state === 'suspended') ctx.resume();
      gain.gain.setTargetAtTime(.014, ctx.currentTime, 1.2);
      on = true;
      try { localStorage.setItem(KEY, '1'); } catch {}
      toast('Room tone on — very quiet ambience');
      blip(600, .09);
    } catch { toast('Audio blocked until you tap again'); }
  } else {
    gain.gain.setTargetAtTime(0, ctx.currentTime, .4);
    on = false;
    try { localStorage.setItem(KEY, '0'); } catch {}
    toast('Room tone off');
    blip(380, .08);
  }
  const b = document.getElementById('bAmb'); if (b){ b.classList.toggle('sel', on); b.textContent = on ? 'Room tone: on' : 'Room tone'; }
}
export function ambienceRestore(){
  try { if (localStorage.getItem(KEY) === '1'){ setTimeout(() => ambienceToggle(), 4000); } } catch {}
}

Object.assign(acts, { ambience: ambienceToggle });
