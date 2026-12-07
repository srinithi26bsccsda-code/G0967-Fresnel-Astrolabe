# Fresnel Astrolabe

A small, dependency-free browser game about tuning lighthouse astrolabes to their star bearings before dawn.

## Run locally

Serve this folder over HTTP so the browser can load the JavaScript modules:

```powershell
py -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). No build step or package install is required. Google Fonts are optional; system fallbacks are included.

## Run regression checks

Open `tests.html` in the same browser to run the dependency-free gameplay regression checks. A passing run updates the page title and reports all cases as passed.

## Controls

- **WASD / arrow keys:** move along the catwalk.
- **Q / E:** rotate the nearby active astrolabe; hold **Shift** for finer adjustment. Arrow keys remain dedicated to movement.
- **Space:** select the nearest astrolabe.
- **Tab:** select the next astrolabe.
- On touch screens, use the on-screen pad to move, rotate, select rings, and pause.
- **Mouse:** click and drag a ring to rotate it directly.
- **Esc / P:** pause or resume.
- Switching away from the tab pauses the watch; resume it when you return.
- **R:** retry the current watch while paused or after a hit/timeout.
- **M:** toggle procedural audio on or off.
- **L:** open level select; use **1–5** to launch an unlocked watch.
- **Enter:** start, continue after a clear, retry after a failure, or replay.
- **~:** toggle coordinate, angle, dawn, and path-buffer telemetry.

Hold each ray inside its star's tolerance for 0.8 seconds. Fog bends sightlines, the trailing shadow replays your position from three seconds earlier, and each watch has its own dawn limit. Clear a watch to unlock the next one.

## Progress

Unlocked watches and each watch's best remaining dawn time are stored in browser `localStorage` under `fresnel-astrolabe.progress`.

The game uses a logical 960 × 540 canvas and scales to the available display size and device pixel ratio.
