# Mobile VR

Phone mixed reality in the browser: camera passthrough, MediaPipe hand tracking, floating YouTube screen, and screen casting.

## Run locally

From this folder, start a static server:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000/` on your phone or computer and allow camera access. Open `cast.html` from the same server for PS5 casting.

## Deploy

- These are static files: upload everything in this folder to any static host (GitHub Pages, Netlify, etc.). Keep `index.html` and `cast.html` at the root.
- **HTTPS is required** for camera access and for installing the PWA. `localhost` is the only exception, so local testing over `http://localhost:8000` works.
- `manifest.json`, `sw.js`, and the two icon PNGs make the app installable. No build step or server-side code is needed.
