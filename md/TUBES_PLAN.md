# Tubes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Blocks with tube bits show an evident round entrance on those faces, with a short blind shaft behind it. The world starts empty: the keys build the first configuration (T makes blocks, R arms, E rounded edges, and the new Y tubes).

**Architecture:** In `generateShellGeometry`, a tube face's pit disc becomes a polygon of `tubeRadius`, which the existing trough builder turns into a funnel (wall, slope, flat floor). The funnel's flat floor then gets a smaller hole with a prism and a flat cap going down. No core room: the tube bits keep their channel-graph meaning only.

**Tech Stack:** JavaScript (ES modules), three.js, polygon-clipping, vitest (`npx vitest run`), Vite dev server.

**Spec:** `md/TUBES_DESIGN.md` (approved 2026-12-07).

**Status (2026-12-07): all tasks built, 243 tests.**

**Later, not in this plan (decided 2026-12-07):** drawing all tubes of a chunk on top of everything is a separate overlay, independent of the blocks and of the mesh cache: one object per chunk, built from the tube bits (later from the channel graph), with a material that has `depthTest: false` and a high `renderOrder`. The tube shaft in the block mesh stays an ordinary part of the gutter group, so nothing here prepares for it.

## Global Constraints

- Tube bits are bits 0-5, bit = face index (faces 0:+X 1:-X 2:+Y 3:-Y 4:+Z 5:-Z). Bit layout of the other bits does not change.
- `DEFAULT_GEOMETRY_OPTIONS.tubeRadiusFactor` is 1: the tube radius is the gutter radius times it (changed 2026-12-07, was `tubeRadius` 0.25); the panel keeps the factor for testing. New option `shaftDepth`, default 0.3 (changed 2026-12-07 with the cylinder).
- Tube radius kept two gutter radii short of the edge and never below the gutter radius. Entrance polygon: `settings.segments * 2` corners, the same cut as the pit disc. `shaftRadius = 0.6 * tubeRadius`, clamped to stay inside the flat floor.
- Interior uses the gutter group (material 1, after `builder.markGutterStart()`).
- The tubes are randomized by their own button in the panel (first the `Y` key, moved to the "Randomize chunk" folder). The arms button keeps randomizing arms only and never touches tube bits.
- Style: Allman braces (opening brace and `else` on their own lines). Existing code and comments style as in `block_geometry.js`.
- Cache and canonical key code does not change. `getRandomBaseMask(armChance, random)` callers keep working (new parameter goes last, default 0).
- Dev setup: edit with the Edit/Write tools (not `sed -i`, see `md/GOTCHAS.md`). Docs in `md/` are copied to the Syncthing `threejs` folder after every edit.

## Review Focus

- Every one of the 64 tube subsets, alone and with arms on the same faces, closes (every edge used twice).
- A tube face with arms, a carve bit, a lip or a rounded edge next to it still closes.
- `roundRadius` large enough to reach a tube face's funnel does not throw (polygon-clipping on coincident edges, see `md/GOTCHAS.md`).
- A large `troughInsetFraction` (floor nearly gone) or a large `gutterRadius` does not push the shaft outside the flat floor.
- The 24 rotations of a tube mask share one canonical key and the cache gives one geometry for them.

---

### Task 0: Start with an empty world

**Files:**
- Modify: `main.js` (`initWorld`, `initChunkRenderer`, the comments that mention the removed blocks, imports that become unused)

**Interfaces:**
- Consumes: `World` (an empty `new World()`), `randomizeChunkSolidity`, `randomizeChunk`, `randomizeChunkRoundedEdges` and the keys `T`, `R`, `E` (all exist).
- Produces: `initWorld` creates `world = new World()` and places no block (no arm pair at (0, 0, 0), no block at (1, 0, 0), no cube at (0, 1, 0), no rounded test block at (-2, 0, 0)); `initChunkRenderer` does not rebuild chunks (0, 0, 0) and (-1, 0, 0) at start (rebuilding an empty chunk is harmless, but there is nothing to draw).

- [x] **Step 1: Check what the keys do on an empty world** in the browser (dev server on port 5199): `window.voxel.world` has no solid block; press `R` and `E` (nothing happens, no error); press `T` (a random 3x3x3 cube of blocks appears in chunk (0, 0, 0)), then `R` (arms appear), then `E` (rounded edges appear).
- [x] **Step 2: Implement**: remove the block placements and the TEMPORARY rounded-block code from `initWorld`, and the two `rebuildChunk` calls and their comment from `initChunkRenderer`. Remove imports (`EDGES`, `getArmIndexFor`, `getArmBitIndex`, `getMaskWithBit`) only where nothing else in the file uses them (search first). Rewrite the console-hint comments that name removed blocks (for example the one using (-2, 1, 0)) to use blocks that exist after `T`, or delete them.
- [x] **Step 3: Verify in the browser** (reload): the scene is empty, the console shows only the four "not implemented" errors; `T`, `R`, `E` then build and decorate blocks as in step 1. Take a screenshot after `T`, `R`, `E`.
- [x] **Step 4: Run** `npx vitest run`. Expected: all PASS (nothing in the tests uses `main.js`).
- [x] **Step 5: Commit** `git add main.js && git commit -m "Start with an empty world: T, R and E build the first configuration"`.

### Task 1: Tube bits in the mask helpers

**Files:**
- Modify: `classes/voxel/mask.js` (`getTubeBitIndex`, `getRandomBaseMask`)
- Test: `tests/voxel/mask.test.js`

**Interfaces:**
- Consumes: `getMaskWithBit(mask, bit, on)`.
- Produces: `getTubeBitIndex(face: number): number` (returns `face`); `getRandomBaseMask(armChance = 0.2, random = Math.random, tubeChance = 0): bigint` (each of the 6 tube bits on with chance `tubeChance`, drawn after the arm bits so a given seed gives the same arms as before).

- [x] **Step 1: Write the failing tests** in `tests/voxel/mask.test.js`:
  - `getTubeBitIndex(f) === f` for f in 0..5.
  - `getRandomBaseMask(0, rand, 1)` equals `0b111111n`; `getRandomBaseMask(0.2, seeded, 0)` equals the same call without the third argument.
  - `getRandomBaseMask(0.3, seeded(5), 0.5)` has the same arm bits (bits 6-29) as `getRandomBaseMask(0.3, seeded(5))`.
  - Keep the existing "only ever sets arm bits" test (it uses the default, so it still holds).
- [x] **Step 2: Run** `npx vitest run tests/voxel/mask.test.js`. Expected: FAIL (stub returns 0).
- [x] **Step 3: Implement** `getTubeBitIndex` and the `tubeChance` loop in `mask.js` (remove the stub console.error). Update the comment "tubes are not built yet, so no tube bit is set".
- [x] **Step 4: Run** the same command. Expected: PASS.
- [x] **Step 5: Commit** `git add classes/voxel/mask.js tests/voxel/mask.test.js && git commit -m "Tubes: getTubeBitIndex, tubeChance in getRandomBaseMask"`.

### Task 2: The funnel entrance

**Files:**
- Modify: `classes/voxel/block_geometry.js` (the pit disc code in `generateShellGeometry`, the `roundRadius` clamp)
- Test: `tests/voxel/block_geometry.test.js`

**Interfaces:**
- Consumes: `getTubeBitIndex(face)` from Task 1; `hasBit`; `settings.tubeRadius`.
- Produces: for a face whose tube bit is set, `shapesByFace[face]` and `openingsByFace[face]` get a regular polygon of `settings.segments * 2` corners and radius `tubeRadius` (at angle offset 0, so its corners match what the pit disc uses) in place of the gutter-radius disc. The pit disc is not added on that face. `roundRadius` is clamped to `0.5 - 1.5 * max(gutterRadius, hasAnyTube ? tubeRadius : 0)`.

- [x] **Step 1: Write the failing tests** (a `describe("generateBlockGeometry with trough : tubes, the funnel")`):
  - A mask with only tube bit 4 (+Z) gives a mesh that is closed (every edge count 2, helper `getEdgeUseCounts`), has unit normals and unit-cube bounds.
  - Its vertices include ones on the +Z floor depth (`z = 0.5 - gutterRadius`) at distance `tubeRadius - floorInset` from the face centre axis (the funnel's flat floor corners), and none at the old pit radius only.
  - A mask with tube 4 plus an arm on face 4 is closed.
  - All 6 tube bits together is closed.
  - `roundedEdges: [0]`, `roundRadius: 0.4`, tube bit on face 0 and 2 does not throw and is closed.
- [x] **Step 2: Run** `npx vitest run tests/voxel/block_geometry.test.js -t "tubes, the funnel"`. Expected: FAIL.
- [x] **Step 3: Implement** in `generateShellGeometry`: where the pit disc is created (`if(hasArm || settings.pitFaces.includes(face))`), build the disc with `tubeRadius` when `hasBit(mask, getTubeBitIndex(face))`, and make the condition also true for a tube face. Apply the clamp change next to `const roundRadius`. Check `generateBlockGeometry`'s early paths so a tube-only mask goes through `generateShellGeometry` (a mask of only tube bits must not return the plain cube).
- [x] **Step 4: Run** the full file. Expected: PASS, and no earlier test changes.
- [x] **Step 5: Commit** `git commit -m "Tubes: funnel entrance on tube faces"`.

### Task 3: The blind shaft

**Files:**
- Modify: `classes/voxel/block_geometry.js` (`DEFAULT_GEOMETRY_OPTIONS`, the floor code in the troughs region, a new `addTubeShafts` function)
- Test: `tests/voxel/block_geometry.test.js`

**Interfaces:**
- Consumes: the funnel from Task 2; `troughRing`, `floorInset`, `radius` (gutter radius), `builder`.
- Produces: option `shaftDepth` (default 0.15) in `DEFAULT_GEOMETRY_OPTIONS`; for each tube face, the polygon of `shaftRadius = min(0.6 * tubeRadius, 0.8 * flatFloorApothem)` (flat floor apothem = `tubeRadius * cos(pi / corners) - floorInset`) is a hole in that face's floor polygon (the floor polygon containing the face centre), and `addTubeShafts(builder, tubeFaces, ...)` adds a prism from the floor depth down `shaftDepth` along the face's axis plus a flat cap, all facing into the shaft.

- [x] **Step 1: Write the failing tests** (`describe("... tubes, the shaft")`):
  - Single tube (face 4): closed; vertices exist at `z = 0.5 - gutterRadius - shaftDepth` (the cap); the cap's vertices are all within `shaftRadius` of the axis; bounds are inside the unit cube.
  - Closed for all 64 tube subsets, alone (`options` with defaults).
  - Closed for every subset of faces 0..5 in a sample of 64 random masks that mix tube bits, arms, and carve bits, with `roundedEdges` chosen at random (seeded random, `createSeededRandom`).
  - Closed with `troughInsetFraction: 0.9`, with `gutterRadius: 0.2`, with `troughWallFraction: 1` and `troughInsetFraction: 0`.
  - Two opposite tubes (faces 0 and 1): the +X and -X shafts do not overlap (every cap vertex at least 0.2 from the centre plane).
- [x] **Step 2: Run** `npx vitest run tests/voxel/block_geometry.test.js -t "tubes, the shaft"`. Expected: FAIL.
- [x] **Step 3: Implement**: in the floor loop, when the floor polygon contains a tube face's centre (face centre at (0,0) in the face's (u, v) plane, inside the floor contour), push the shaft polygon (reversed to the hole's orientation as the existing `floorHoles` need) into `floorHoles`. Then `addTubeShafts` builds the wall quads between the ring at floor depth and the ring at `radius + shaftDepth` depth, with normals pointing at the axis, and a cap triangulated with `THREE.ShapeUtils.triangulateShape`, normal pointing out of the cube's inside (toward the face). Use the same `getPosition` mapping as the floor so the ring vertices are identical positions.
- [x] **Step 4: Run** the full test file and `npx vitest run`. Expected: all PASS.
- [x] **Step 5: Commit** `git commit -m "Tubes: blind shaft behind the funnel"`.

### Task 4: Rotations, key, panel, docs

**Files:**
- Modify: `main.js` (Y key, `randomizeChunkTubes`, `window.voxel`, panel sliders), `md/VOXEL_CHANNEL_BLOCKS_DESIGN.md`, `md/VOXEL_CHANNEL_BLOCKS_PLAN.md`, `md/GOTCHAS.md`, `md/TUBES_DESIGN.md` (status line)
- Test: `tests/voxel/rotations.test.js`, `tests/voxel/mesh_cache.test.js`

**Interfaces:**
- Consumes: `getRandomBaseMask(armChance, random, tubeChance)`, `geometrySettings`, the existing `initSettingsPanel`.
- Produces: `randomizeChunkTubes(cx, cy, cz, tubeChance = 0.3)` in `main.js` (adds tube bits to the solid blocks of a chunk, keeping their arms, then `rebuildChunkAndBorders`), bound to its own key `KeyY` (separate from `R`; it acts on blocks that exist, so press `T` first); sliders `tubeRadiusFactor` (1 to 4, step 0.1) and `shaftDepth` (0.05 to 0.3, step 0.01), already built 2026-12-07 and `shaftDepth` (0.05 to 0.3, step 0.01) in a "Tubes" folder.

- [x] **Step 1: Write the failing tests**: in `rotations.test.js` the 24 rotations of a mask with tube bits 0 and 2 plus one arm all canonicalize to the same key (this should already pass: if it does, keep it as a guard); in `mesh_cache.test.js` two rotations of a tube mask give the same geometry object and the generator is called once.
- [x] **Step 2: Run** `npx vitest run tests/voxel/rotations.test.js tests/voxel/mesh_cache.test.js`. Expected: PASS (guards).
- [x] **Step 3: Implement** the `main.js` changes. Update `window.voxel` with `randomizeChunkTubes`.
- [x] **Step 4: Verify in the browser** (Vite dev server on port 5199): press `Y`, look at the entrances from an angle, open the panel and move the new sliders; the console shows only the four "not implemented" errors; the earlier blocks still draw. Take a screenshot to share.
- [x] **Step 5: Docs**: design doc (tube section: built, funnel + blind shaft, options), plan status line and test count, `GOTCHAS.md` entry (the same bit meaning vs mesh, tube radius and rounded edges, shaft clamp), `TUBES_DESIGN.md` status "built"; copy the changed docs to the Syncthing `threejs` folder.
- [x] **Step 6: Run** `npx vitest run`. Expected: all PASS.
- [x] **Step 7: Commit** `git commit -m "Tubes: Y key, panel sliders, docs"`.

---

## Self-review

- **Spec coverage:** funnel (Task 2), shaft (Task 3), `getTubeBitIndex` and `tubeChance` (Task 1), `Y` key, sliders, `roundRadius` clamp (Tasks 2 and 4), checks (closed for 64 subsets, rotations, browser) all have a task.
- **Types:** `getRandomBaseMask(armChance, random, tubeChance)` is used the same way in Tasks 1 and 4. `shaftDepth` and `tubeRadius` names match across tasks.
- **Open risk:** Task 3 step 3 (the floor hole) depends on how the floor polygon and `floorHoles` are built; if the polygon containing the centre cannot take the hole robustly, fall back to building that floor by hand and note it in `GOTCHAS.md`.
