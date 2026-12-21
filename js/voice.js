/* Mobile VR — voice commands: push-to-talk via the Web Speech API.
   Tap Voice in the menu, say a command ("open youtube", "movie night",
   "dashboard", "snapshot"…), the room obeys. Chrome on Android ships the
   engine; unsupported browsers get a polite fallback. */
import {S, $, toast} from './state.js?v=27';
import {acts, blip} from './ui.js?v=27';

const PHRASES = [
  [/youtube|you tube|video/, 'ytHere'],
  [/browser|web|internet|search/, 'webHere'],
  [/notes?|note pad/, 'notesHere'],
  [/weather|temperature|forecast/, 'wxHere'],
  [/stocks?|market/, 'stHere'],
  [/movie|cinema|film|watch/, 'pMovie'],
  [/work|office|desk/, 'pWork'],
  [/dashboard|status|overview/, 'pDash'],
  [/photo frame|picture|my photo/, 'photo3d'],
  [/object|cube|planet|3 ?d/, 'obj'],
  [/snapshot|screenshot|selfie/, 'snap'],
  [/dock|hide everything|clean/, 'dockPanels'],
  [/restore|bring back|undock/, 'undockPanels'],
  [/room|passthrough/, 'room'],
  [/space|stars/, 'space'],
  [/three sixty|360|panorama/, 'pano360'],
  [/menu|settings/, 'menu'],
];

let rec = null, listening = false;
function supported(){ return !!(window.SpeechRecognition || window.webkitSpeechRecognition); }

export function voiceToggle(){
  if (!supported()){ toast('Voice needs Chrome (your browser here has no speech engine)'); return; }
  if (listening){ try { rec.stop(); } catch {} return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  rec = new SR();
  rec.lang = navigator.language || 'en-IN';
  rec.interimResults = false; rec.maxAlternatives = 3; rec.continuous = false;
  rec.onstart = () => {
    listening = true;
    const b = $('#bVoice'); if (b){ b.classList.add('sel'); b.textContent = 'Listening…'; }
    toast('Listening — say a command. "Open YouTube", "Movie night", "Snapshot"…');
    blip(880, .09);
  };
  rec.onresult = e => {
    const said = Array.from(e.results[0]).map(r => r.transcript.toLowerCase()).join(' / ');
    toast('Heard: ' + said);
    for (const [re, act] of PHRASES){
      if (re.test(said)){
        const btn = document.querySelector(`[data-act="${act}"]`);
        blip(980, .1);
        if (btn) btn.click(); else if (acts[act]) acts[act]();
        return;
      }
    }
    blip(300, .1);
    toast(`No command in "${said}" — try "movie night" or "open youtube"`);
  };
  rec.onerror = e => {
    if (e.error === 'not-allowed') toast('Microphone blocked — allow it in the address bar');
    else if (e.error === 'no-speech') toast('Heard nothing — tap Voice and try again');
  };
  rec.onend = () => {
    listening = false;
    const b = $('#bVoice'); if (b){ b.classList.remove('sel'); b.textContent = 'Voice'; }
  };
  try { rec.start(); } catch { toast('Voice could not start here'); }
}

Object.assign(acts, { voice: voiceToggle });
