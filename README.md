# Mobile VR

Mobile VR turns a phone into a small mixed-reality headset using only the browser. It overlays floating glass screens, 3D objects, drawings, and hand-tracking feedback on the live camera feed, so you can interact with YouTube, a browser, Spotify, stocks, and a desktop screen stream without wearing a headset.

Everything is static: there is no build step and no backend. The app loads a few libraries and widgets from public CDNs at runtime, so an internet connection is needed for the full experience.

## Project layout (v8)

- `index.html` — semantic shell only (HUD, dock, left rail, start screen, session modal)
- `cast.html` — desktop cast OTP screen (unchanged flow)
- `css/spatial.css` — glass base, HUD, dock, rail, start screen, modal
- `css/panels.css` — floating windows, transport bar, keyboard, radial ring
- `js/state.js` — shared state, renderers, camera math
- `js/app.js` — lifecycle, main loop, session restore, PWA install
- `js/hands.js` — MediaPipe tracking, One Euro smoothing, gesture state machine
- `js/raycast.js` — laser-pointer beam, reticle, panel/object hit-testing
- `js/panels.js` — panel manager: drag/scale/dock, iframe pause/unmount
- `js/youtube.js` — embed + transport HUD, queue/history (`window.VR_API_BASE` optional sync hook)
- `js/screens.js` — browser, AR notes, keyboard, Spotify, markets, desktop cast
- `js/fx.js` — space world, 3D objects, air draw, game, weather, clock, snapshot
- `sw.js` — network-first service worker (cache `mobile-vr-v8`)

## What you get

- **Camera passthrough** or a starfield "space" world.
- **Two-hand tracking** with MediaPipe: point-and-hold to click, pinch to click, pinch-and-hold to move screens/objects, and two hands to resize.
- **Floating panels:** YouTube, a general web browser, Spotify, TradingView charts, weather, clock, on-screen keyboard, and desktop screen cast.
- **Palm launcher:** hold an open palm still to bring up a ring of app icons; make a fist to close it.
- **Extras:** air drawing, a 60-second balloon pop game, 3D objects, snapshots, and a layout that is remembered in the browser.
- **Installable PWA** with a standalone window and an offline shell for the two HTML pages.

## Requirements

- A modern mobile browser with camera, WebGL, and WebRTC support (recent iOS/Android browsers are good options).
- **HTTPS** (or `localhost`) for camera access, screen sharing, and PWA installation.
- Internet access for three.js, MediaPipe, PeerJS, Spotify, TradingView, weather, and YouTube embeds.
- For casting: a computer running Chrome (or another browser that supports screen sharing), and both devices on the same Wi-Fi.

## Quick start

### On a computer

From this folder, start a simple static server:

```bash
python -m http.server 8000
```

If `python` is not available on your machine (some systems only provide `python3`), use:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/> and click **Start**. Allow camera access when prompted. `localhost` is treated as a secure origin, so it works over plain HTTP.

### On a phone

A phone cannot use your computer's `localhost`. Use one of these instead:

1. **Deploy the folder to any HTTPS static host** (GitHub Pages, Netlify, Cloudflare Pages, etc.), then open that URL in your phone browser.
2. Or expose your local server with an HTTPS tunnel, for example:

   ```bash
   cloudflared tunnel --url http://localhost:8000
   ```

   Open the generated `https://...trycloudflare.com` address on your phone.

When the app opens:

1. Tap **Start**.
2. Allow **camera**, **motion/orientation**, and **location** (location is only used to show local weather).
3. Hold the phone in one hand and keep your other hand in front of the **rear camera**. Good lighting makes tracking much more reliable.

Hand tracking downloads about 8 MB on first start; finger taps work even if it fails to load.

## Controls

| Action | What to do |
| --- | --- |
| Click a button | Point your index finger at it and hold still, or pinch thumb + index |
| Move a screen or 3D object | Pinch and hold it, then move your hand |
| Resize | Pinch and hold with both hands, then pull apart or move together |
| Bring a screen closer / send it back | Double-pinch or double-tap the screen |
| Open the app ring | Hold an open palm still for a moment |
| Close the ring or menu | Make a fist |
| Open settings | Tap **Menu** in the bottom-right corner |
| Use a player with your finger | Tap **Touch** on that panel; the panel lays flat, then tap **Done** when finished |

The **Menu** contains air draw, the pop game, 3D objects, stocks, world switching, the desktop cast code field, a browser address bar, screen controls, drawing options, and a YouTube link field. The two small buttons on the bottom-left are **Snapshot** and **Sound**.

Your screen positions, world choice, and drawings are saved locally in the browser. **Menu → Reset layout** restores the default arrangement.

## YouTube

- A demo video loads when you press **Start**. To play your own, paste a YouTube link into **Menu → Play a YouTube link**, or type/paste one in the keyboard panel and choose **Play YT link**.
- The player uses the standard embed API with `enablejsapi=1` and `origin` set to the current page origin, so it works both on `localhost` and on a deployed domain.
- Browsers block autoplay with sound, so videos start muted. Press **Play** to start, then **Sound on** to unmute. If the browser still keeps it silent, tap **Touch** and use the speaker/unmute control inside the video itself.
- If a video is private, removed, or has embedding disabled, the panel shows a clear message with an **Open on YouTube** link.

## Desktop screen casting

1. On your computer, open **cast.html** from this same project in Chrome. On the deployed version this is `https://<your-site>/cast.html`.
2. Open the screen, window, or app you want to share.
3. On the cast page, click **Start casting** and share the screen, window, or tab. In Chrome, enable system audio if you want sound on your phone.
4. The page shows a four-digit code. On your phone, open **Menu → Desktop cast**, type that code, and tap **Connect**.
5. Keep the computer tab open while casting. Video travels directly over your Wi-Fi; the free PeerJS server is only used to introduce the two devices.

If it fails to connect, check that both devices are on the same Wi-Fi and that the code is still valid.

## Install as an app

- **iOS (Safari):** open the HTTPS URL → **Share** → **Add to Home Screen**.
- **Android/Chrome:** open the HTTPS URL → **⋮** → **Install app**.

`manifest.json` defines the name `Mobile_VR`, standalone display, the `#5ee0ff` theme, and 192/512 px icons. `sw.js` caches `index.html` and `cast.html` so the shell opens offline; live camera, hand tracking, and embedded services still require a network connection.

## Deployment

- Upload every file in this folder to a static host. Keep `index.html` and `cast.html` at the root of the published directory.
- No compilation, environment variables, or server-side code are required.
- **HTTPS is required** for camera access, screen sharing, and installation. `localhost` is the only HTTP exception.
- For GitHub Pages: push to `main`, then go to **Settings → Pages → Deploy from a branch**, select `main` / `root`. The included `.nojekyll` file prevents static assets from being filtered.
- If you publish into a subfolder, keep `manifest.json`, `sw.js`, both HTML files, and both icon PNGs together — all references are relative.

## Project files

| File | Purpose |
| --- | --- |
| `index.html` | Main app: UI, camera, hand tracking, panels, 3D scene, games, PWA registration |
| `cast.html` | Computer sender page for desktop screen casting |
| `manifest.json` | PWA name, display mode, theme colour, and icons |
| `sw.js` | Minimal service worker caching the two HTML pages |
| `icon-192.png`, `icon-512.png` | Install icons |
| `.nojekyll` | GitHub Pages static-file marker |
| `LICENSE` | MIT licence |

## Troubleshooting

- **`python` not found:** use `python3 -m http.server 8000`, or select/install a Python version in your version manager (ServBay, pyenv, Homebrew, etc.).
- **Camera blocked:** use HTTPS (or `localhost`) and allow camera access in the browser settings.
- **Hands not detected:** use the rear camera, add light, keep your hand in view, and check **Menu → Show hands**. **Game mode** intentionally pauses hand tracking for lower lag.
- **No sound:** tap **Sound on**, then tap **Touch** and use the unmute control inside the video. Check the phone's volume and silent switch.
- **Cast page shows no code:** keep the tab open and wait for PeerJS to connect; reload the page if the code never appears.
- **Video cannot be embedded:** use the **Open on YouTube** link shown in the player.
- **Layout looks wrong:** use **Menu → Reset layout**.

## License

MIT. See [LICENSE](LICENSE).
