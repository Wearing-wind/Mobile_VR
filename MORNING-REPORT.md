# Mobile VR — Overnight Build Report

**Live site:** https://waibhavmehta.dpdns.org/ — currently serving **v27** · **Backend:** https://waibhavmehta.dpdns.org/api/health is LIVE (every file md5-verified against the repo after deploy).
**Everything below is pushed to GitHub** (`Wearing-wind/Mobile_VR`, `main`) with one commit per milestone.

---

## What's new on your phone (how to try each)

### The ring menu is back — and it's glass now
- **Open palm, hold still ~½s** → the app ring blooms around your hand: 18 frosted glass bubbles with tinted inner glow, a center hub that **names the app you're pointing at**, springy pop-in, gentle breathing float.
- **Keep holding ~1.2s** → docks all panels (with a dock chip counter).
- **Fist** → restores everything.
- **Adaptive size**: the ring auto-shrinks on small viewports so no bubble ever clips — works in **both portrait and landscape** (the whole UI is now rotation-adaptive; no orientation lock).
- **It learns you**: apps you actually open drift toward the top of the ring (nearest where your palm opens). Usage memory persists in localStorage.

### 3D glass, two layers deep
- **WebGL glass slabs** behind every panel: fresnel rim that catches light, chromatic fringe (r/g/b at different radii), a slow drifting specular sheen.
- **CSS glass**: all panels/HUD/menu/toast use layered light gradients + `blur(22px) saturate(1.8)` + inset highlights — visionOS material grade.
- **Cinematic passthrough grade** in your room: warm key light + vignette that **breathes**, and the light color follows the time of day (cool gold morning → neutral day → amber golden hour → deep blue night).

### "My 360" — your space, drop-in ready
- Menu → **My 360** (or the ring bubble): pick any **360° photo or video** and it becomes your world, rendered strip-by-strip through the **same gyro-driven camera** as the panels — look around by moving your phone.
- It **persists in IndexedDB** — your panorama is still there tomorrow (loads silently; you start in your room until you enter it).
- 360 video loops muted; "Clear 360" returns you to the room.

### Scene presets — one-tap room transformations
Menu → **Presets**: **Movie night** (video front and center, rest docked) · **Work** (browser + notes + keyboard) · **Dashboard** (clock + weather + stocks) · **All**.

### New "alive" touches
- **Throw physics** (natuerlich-inspired): pinch-drag a 3D object and flick it — it keeps spinning with friction.
- **Vision-Pro panel lean**: panes tilt opposite to your drag motion and spring back on release.
- **Spatial sound**: every blip pans to where your hand is on screen; ring open/close/hover each have their own note.
- **Room tone**: menu → **Room tone** — a barely-there breathing ambience that makes the space feel inhabited (persists).
- **Living clock**: the clock panel now has a seconds arc that sweeps each minute.
- **First-run coach**: three glass cards teach palm-ring → point/pinch → drag/resize (shows once; opening the ring dismisses it).
- **Time-aware greeting** when your room loads.

### Dual-lens experiment (your ultrawide idea) — implemented
- Menu → **Dual lens**: enumerates your phone's back cameras, opens the **second lens at low res as the hand-tracking source** while the primary stays on screen, runs a **12-second trial** — if it sees hands, it keeps it; if not, it silently reverts to the main lens. Tap again to revert manually.
- iPhone Safari can't select lenses → graceful "not available" fallback. On your Android it should just work if Chrome exposes the ultrawide.

### ✌️ Peace-sign snapshot
Hold **index+middle up** (ring+pinky folded) for 0.8s → snapshot fires, with the same re-arm cooldown as the other gestures so it can't machine-gun.

### Photo frame
Menu → **Photo frame**: any photo becomes a **framed floating 3D picture** in your room — pinch to move, hold to spin.

### Performance protection (important for phones)
**Adaptive governor**: if fps stays under 24 for 6s windows, the app degrades in gentle, announced steps — ambience pauses → glass rims pause → render resolution drops to 1×. Never recovers mid-session (no oscillation), full quality returns next launch.

### Release glide — the physics story is complete
Let go of a moving pane and it **coasts briefly along its last motion, then settles** — objects throw-spin, panes lean while dragged and glide on release. The room feels physical.

### Voice commands — talk to your room
Menu → **Voice**: push-to-talk. Say "open youtube", "movie night", "work", "dashboard", "snapshot", "dock everything", "show weather", "space", "360"… — 17 phrases mapped to actions, with heard-phrase feedback. Needs Chrome (engine is built in).

### Photo frames persist now
A photo you place stays in your room across reloads (IndexedDB, same store as the panorama).

### VR hang — fixed properly (v10/v11 work, verified this night)
DPR capped at 2, CSS3D DOM hidden during XR sessions, 4s timeout race on headset detection so the VR toggle can never freeze.

---

## Two real bugs found by the night's automated testing
1. **`getFlat` was never imported in `fx.js`** — a silent ReferenceError inside the loop's try/catch killed the **entire 2D overlay every frame since v10** (air drawing, game HUD, room grade were all dead). Found by watching console errors instead of pageerrors. Fixed in v15.
2. **Ring bubbles lost their circle positioning in the v8 refactor** — the template computed angles but dropped the `left/top` styles, so all bubbles stacked at center. Restored (and upgraded) in v12.

## Deploy notes
- The 1Panel UI upload flow fought automation, so the night switched to **1Panel's own upload API driven through your logged-in session** — every milestone deployed and then **md5-verified live vs repo** (all OK, including a cache-busted check through your CDN).
- Final state: `index.html`, `sw.js`, `css/*.css`, all 12 `js/*.js` modules at **v21**, service-worker cache name bumped in lockstep (`mobile-vr-v21`), every asset URL version-queried — the caching proxy can never serve a stale mix.

## THE BACKEND IS REAL AND RUNNING (the big one)
You asked for a backend — it's **live on your own server right now**:
- **Zero-dependency Python REST server** (`backend/server.py` in the repo) running on the 1Panel host at port 8787, kept alive by a 1Panel cron job that checks `/api/health` every minute and restarts it if it ever dies.
- **Public API** through OpenResty: `https://waibhavmehta.dpdns.org/api/...` — tested live: health ✓, sync save/load ✓, media upload/list/delete ✓.
- **Endpoints:**
  - `GET /api/health` — liveness + visit counter
  - `PUT /api/sync/<key>` / `GET /api/sync/<key>` — JSON blob backup per room key
  - `GET /api/sync` — list all backups
  - `POST /api/media` (name+base64), `GET /api/media`, `DELETE /api/media/<name>` — media library, served statically at `/media/...`
- **Cloud layer in the app** (`js/cloud.js`): Menu → **Back up now** / **Restore from cloud** — backs up your entire room state (panel layout, notes, gesture tuning, ring usage memory, YouTube queue/history, game best, all settings) to the server under a private room key. **Auto-backup every 6 minutes + on exit.** Clearing browser data or switching phones no longer loses anything.
- **Server-backed 360 Gallery**: Menu → **Gallery** — upload a 360 photo/video once from any phone, stream it on every phone. (Upload → server → VR world verified end-to-end on the live site.)
- **Cast needs no backend**: it already uses PeerJS (WebRTC), so PC→phone casting works across the internet as-is.
- **PWA File Handling** (v27): install the app, then tap a 360 photo/video in your phone's Files or Gallery app — it opens **directly into the VR world**.
- Ops notes: the backend code + a setup section live in `backend/server.py`; the 1Panel cron job `mvr-backend-keepalive` restarts it automatically; nginx conf got `/api/` (proxy to 172.18.0.1:8787, 64 MB upload cap) and `/media/` locations. A test cron job `mvr-probe` exists from probing — safe to delete in the panel.

## End-to-end proof
Final checks ran against the **production site itself** (headless browser → https://waibhavmehta.dpdns.org): boot guard passes, Start completes, MediaPipe loads and inits from CDN on live, zero page/console errors, and all seven new actions (presets, 360, dual lens, voice, room tone, photo frame, snapshot) registered. **All 20 served files md5-verified against the repo.**

## What I couldn't test without your hands/phone
- Real MediaPipe gesture behavior (palm dwell feel, peace-sign reliability, two-hand scale) — logic is gated and cooled down per the Meta HIG research, but **feel** needs your hands.
- Dual-lens on your actual phone (needs real multi-camera enumeration).
- VR/stereo session on a headset.
- GPU glass shader on real mobile GPUs (headless SwiftShader gave one flaky compile warning that vanished on re-run; shader is standard GLSL with three.js precision headers).

## Ideas backlog (next night candidates)
- Photo frame persistence (IndexedDB like the panorama)
- Room-scale "anchors": pin panels to real-world positions via one-time corner calibration
- Voice commands ("open youtube") via Web Speech API — free, on-device Chrome
- Hand-pose "grab" for panels with weighted physics settle
- 360 video seek bar as a floating glass ring
- Multi-room profiles (Room / Space / Your 360 remembered separately)
- DONE this night: voice commands ✓, photo persistence ✓ (moved out of backlog)
