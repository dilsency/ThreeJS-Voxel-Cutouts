# TODO (future tasks)

Tasks that are decided or suggested but not started. Newest at the bottom; move a task to a plan/design doc when it is picked up.

## 1. Make the site a PWA (DONE)

- Done: `public/manifest.json`, `public/sw.js` (minimal, caches nothing, like the Planet project), the two icons copied from Planet, and the registration script in `index.html`. Still to confirm by installing from GitHub Pages on the Mac. Offline support / update handling (e.g. vite-plugin-pwa) is not done and would be a separate task.
- Needs a web app manifest, and (I think) a service worker.
- Goal: install the site as an "app" on the Mac.
- Notes to settle when picking this up: the site is served from GitHub Pages under `/ThreeJS-Voxel-Cutouts/`, so the manifest `start_url`, `scope` and the service worker scope must use that sub path; icons needed (192 and 512 px, plus a maskable one); decide what the worker caches (the app shell, the three.js files) and how updates are picked up.

## 2. Colours of the gutters, holes and tubes

- Gutters (the "chutes" / troughs, the arm channels) keep the nice colour they have now.
- Holes / tubes are leaning towards the same colour as the block's face, but still fading to black or a dark grey with depth.
- Open point: what the fade ends in (black or dark grey), and whether the tube-with-trough case (cylinder cut into the trough) follows the same rule.
