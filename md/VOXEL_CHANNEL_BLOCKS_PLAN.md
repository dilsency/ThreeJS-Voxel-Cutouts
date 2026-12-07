# Voxel channel blocks — Plan 1: channel core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A standalone Three.js prototype where voxel blocks carry gutters and tubes, neighbouring blocks connect correctly, and a channel graph can be queried.

**Architecture:** Pure-logic modules (bit layout, rotations, world storage, combined-mask derivation, graph) are developed test-first with no WebGL. Block meshes are generated lazily from the 42-bit combined mask, cached by rotation-canonical key, and drawn as instanced meshes per chunk.

**Tech Stack:** Plain JavaScript ES modules, Vite, Vitest, three (versions chosen at install time, at least two weeks old). No CSG library: the geometry is built procedurally.

**Spec:** `C:\Users\Nils\Syncthing\🗣️ claude conversations\threejs\VOXEL_CHANNEL_BLOCKS_DESIGN.md` (approved 2026-12-02)

**Not in this plan (separate plans later):** traversal and camera (spec 8b), multiplayer sync (8c), block materials and texture atlas (8d), level of detail (8e), chunk palette, run-length saves and worker meshing. This plan uses plain typed arrays and main-thread meshing. ECS integration has an outline further down ("Follow-up plan outline: ECS integration").

**Project:** a standalone project, `C:\Users\Nils\GitHub\silly\ThreeJS\ThreeJS-Voxel-Cutouts` (own git repo, branch `main`), not part of `ThreeJS-ECS-Planet`. All paths below are relative to that folder, and the folder layout mirrors the planet project: plain modules in `classes/voxel/` (snake_case file names), ECS components in `entity components/`, docs in `md/`, `index.html` and `main.js` at the root.

**Status (2026-12-04, updated):** the project folder was renamed from `ThreeJS-Voxel-Channels` to `ThreeJS-Voxel-Cutouts`, after the cutouts-plus-troughs approach (code names that say "channel" describe the game idea and stay). The scaffold exists and the work has gone beyond it. Every module listed under the tasks is present with its real name and signature. Each stub logs `console.error("[voxel-cutouts] not implemented: <name>")` and returns a neutral value, and never throws. When a body is implemented, it goes above those two lines and ends with its own `return`, leaving them as unreachable code.

Real so far: `mask.js` (with `getRandomBaseMask`) and `cube_topology.js` (with tests; `EDGES`, `getEdgeIndex` and `getArmIndexFor` are real now, `getOppositeFace` is still a stub), `edge_classification.js` (`classifyEdgeCells`, all 16 patterns tested), `affected_neighbours.js` (the 18 neighbours), `combined_mask.js` (Task 4, partly: the covered-face rule, where an arm on a face with a solid neighbour is left out so it is neither cut out nor drawn, on both blocks; and Task 5's concave carve: the corner block of an inside corner gets the carve bit of that edge when the floor and the wall both have an arm toward it and the diagonal cell is air; and Task 4's convex lip rule, done 2026-12-07: an outside edge with an arm toward it on both faces gets its carve bit, and the generator rounds the bend, see the design doc; the trough builder draws the carve bits, see below), `World` block storage plus base masks, `ChunkRenderer.rebuildChunk` (plain cubes as one instanced mesh, blocks with arms as their own mesh from `generateBlockGeometry`, drawn from the combined mask, with a wireframe overlay controlled by `SHOW_WIREFRAME`, now off; also `rebuildBlock`, `rebuildBlockAndNeighbours` and `onBlockChanged`), and `block_geometry.js` (Task 8, partly, see below). `rotations.js` (Task 2, done: the 24 rotations, `rotateMask`, `canonicalize`, `rotationMatrix`, tested). `mesh_cache.js` (Task 9, done: one geometry per canonical mask, the empty mask is a shared plain cube, not yet used by the renderer). `instance_plan.js` (`planChunkInstances`) and `chunk_renderer.js` now use the cache and the rotations (Task 10 without the demo scene: one InstancedMesh per shape per chunk, the cache key holds the effective rounded edges too, so rounded blocks are instances like any other, `dispose` is real; `rebuildAllChunks` and `MeshCache.clear` serve the lil-gui settings panel in `main.js`). Still stubs: `channel_graph.js`, and the four ECS init functions and ECS component files. Rounded edges are real too (`rounded_edges.js`, `World.getRoundedEdges`, the generator option `roundedEdges`, see the design doc section 5b). Tubes are real too, as a funnel entrance plus a short blind shaft (no core room), see `TUBES_DESIGN.md`; the Y key randomizes them. Tests: 11 files, 243 tests (`npm test`).

**Task 8 changed course while it was built** (details in the design doc, section 6, "Update 2026-12-04"): gutters are built as **cutouts plus troughs** (faces are the square minus the 2D opening shapes, computed with the `polygon-clipping` library, with a walled and sloped flat-floor trough under each opening), not as swept round rings. `generateBlockGeometry(mask, options)` takes `style: "trough"` (default), `"shell"` (open debug view) or `"swept"` (the old builder, kept, not expected to be used). It works for any arm combination: single arms, pairs, L, T, plus, pairs plus an arm on the face they exit through, and a ring of horizontal arms with mitered corners where two troughs meet. `DEFAULT_GEOMETRY_OPTIONS` is `{ gutterRadius: 0.1, tubeRadius: 0.25, segments: 4, pitFaces: [], style: "trough", troughWallFraction: 0.5, troughInsetFraction: 0.5 }`; the older defaults named in this plan (radius 0.25, segments 16) are passed explicitly where wanted. The centre pit is a disc in the opening, and `pitFaces` (temporary) requests a pit on a face with no arms. The carve (concave corner) bits are built too: a carve bit on the edge of faces A and B acts as a short arm (a slot reaching gutterRadius in from the edge, so the pocket is a gutterRadius by gutterRadius square; its inner end is a plain vertical wall) on A toward B and on B toward A, so the notches and the mitred corner come from the existing code; the three-block corner (floor, wall, corner block) shows the two gutters joining at the crease. The geometry has two groups, the cube faces (material 0) and the troughs (material 1), and `ChunkRenderer` takes an optional `gutterMaterial` (a mesh gets `[material, gutterMaterial]`), so gutters can be colored differently (orange in `main.js`); this is expected to carry into the full version. Still to do in Task 8: tubes and rounded corner pieces. `main.js` shows three blocks in the world: a plain cube at (0, 1, 0) above the first, and two touching blocks, at (0, 0, 0) with front and back pairs of arms, and at (1, 0, 0) with a single arm whose gutter lines up with the first block's; `window.voxel` (temporary) exposes the world and renderer to the browser console, with `voxel.randomizeBlock(x, y, z)` and `voxel.randomizeChunk(cx, cy, cz)`; the R key randomizes every block in chunk (0, 0, 0) (temporary). `generateLShapeSpikeGeometry` (a leftover experiment from the swept approach) is no longer shown in the scene.

## Global Constraints

- Brace style: Allman (opening brace and `else` on their own lines).
- One block = 1 unit on every axis; block-local mesh coordinates span [-0.5, 0.5] on each axis; block (x,y,z) is centred on integer coordinates.
- Face order: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z.
- Arm order on a face: take the two axes other than the face's axis in ascending axis order (u, v); arms are [+u, -u, +v, -v]. So face 0 arms point +Y,-Y,+Z,-Z; face 2 arms point +X,-X,+Z,-Z.
- Edge order (12, by face pair): (0,2),(0,3),(0,4),(0,5),(1,2),(1,3),(1,4),(1,5),(2,4),(2,5),(3,4),(3,5).
- Combined mask is a `bigint` of 42 bits: bits 0-5 tube per face; bits 6-29 arm = 6 + face*4 + arm; bits 30-41 edge-carve = 30 + edgeIndex. The base mask is bits 0-29 only.
- Air is block id 0. Every non-zero id is a full opaque cube. Chunk size 16.
- Defaults: `gutterRadius` 0.25, `tubeRadius` 0.25, `segments` 16 (tunable).
- Commit to `main`; no feature branches unless the user says so.

## Review Focus

1. Blocks on chunk boundaries and at negative coordinates read their neighbours correctly (Tasks 3, 4).
2. Removing a covering block restores the hidden gutters, because the base mask is retained (Task 4).
3. Replacing a channeled block with air clears its mask, and a mask set on air is ignored (Task 3).
4. Two blocks touching only along an edge (the saddle) never link (Tasks 5, 7).
5. A world with no channels creates plain cubes only and never calls the mesh generator (Tasks 9, 10).

---

## First visible example (a fixed slice of Task 8, buildable early)

Before the full task order, a throwaway-free first slice: one unit cube in a Vite + three scene, camera at an angle (slightly above and to one side) so one side face is turned toward it and visible by default. That face carries a **straight half-pipe gutter** running horizontally across its middle, from the left edge to the right edge: an arm from the face centre to the left edge midpoint and an arm from the centre to the right edge midpoint (on the +Z face, face 4, arms 1 and 0). Because the gutter runs edge to edge, there is no elbow and no end cap: the face is just three strips (flat above, the groove, flat below). It is built with the real generator (`generateChannelCrossSection`, arm sweep, face triangulation) from a hardcoded base mask (`getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(4, 0), true), getArmBitIndex(4, 1), true)`), so nothing is replaced later. Gutter radius 0.25, segments 16. Deferred to later tasks: the L-shaped gutter and its elbow patch (the next step after this one), other faces, tubes, rotations and canonical key, cache, neighbour rules.

---

### Task 1: Project scaffold, cube topology and base-mask bit layout

**Files:**
- Create: `package.json` (scripts `dev`, `test`), `vite.config.js`, `index.html`
- Create: `classes/voxel/cube_topology.js`, `classes/voxel/mask.js`
- Test: `tests/voxel/cube_topology.test.js`, `tests/voxel/mask.test.js`

**Interfaces:**
- Produces (`cube_topology.js`): `FACE_NORMALS: [number,number,number][]`, `getOppositeFace(face: number): number`, `getArmDirection(face: number, arm: number): [number,number,number]`, `getArmTargetFace(face: number, arm: number): number`, `getArmIndexFor(face: number, targetFace: number): number`, `EDGES: [number,number][]` (12 entries), `getEdgeIndex(faceA: number, faceB: number): number` (order-insensitive).
- Produces (`mask.js`): `getTubeBitIndex(face)`, `getArmBitIndex(face, arm)`, `getCarveBitIndex(edge)` returning bit positions; `hasBit(mask: bigint, bit: number): boolean`; `getMaskWithBit(mask: bigint, bit: number, on: boolean): bigint`; `BASE_BITS = 30`.

- [ ] **Step 1: `git init`, scaffold Vite and Vitest, and write the failing tests**
  - `EDGES.length === 12`; `getEdgeIndex(0,2) === 0`, `getEdgeIndex(2,0) === 0`, `getEdgeIndex(3,5) === 11`.
  - `getArmTargetFace(0, 0) === 2`; `getArmTargetFace(2, 1) === 1`; `getArmIndexFor(0, 2) === 0`.
  - `getArmDirection(4, 3)` equals `[0,-1,0]` (face +Z arms: +X,-X,+Y,-Y, so arm 3 is -Y).
  - `getTubeBitIndex(5) === 5`, `getArmBitIndex(0,0) === 6`, `getArmBitIndex(5,3) === 29`, `getCarveBitIndex(11) === 41`.
  - `getMaskWithBit(0n, 7, true)` then `hasBit(..., 7)` is true and `getMaskWithBit(..., 7, false) === 0n`.
- [ ] **Step 2: Run `npm test`; expect FAIL (modules missing)**
- [ ] **Step 3: Implement `cube_topology.js` and `mask.js` with the signatures above**
- [ ] **Step 4: Run `npm test`; expect PASS**
- [ ] **Step 5: Commit** (`feat: cube topology and mask bit layout`)

### Task 2: The 24 rotations and the canonical key

**Files:**
- Create: `classes/voxel/rotations.js`
- Test: `tests/voxel/rotations.test.js`

**Interfaces:**
- Consumes: `cube_topology.js` (`FACE_NORMALS`, `getArmDirection`, `getArmIndexFor`, `EDGES`, `getEdgeIndex`), `mask.js` (bit helpers).
- Produces: `ROTATION_COUNT = 24`; `rotateMask(mask: bigint, rotation: number): bigint` (rotation 0 is the identity); `canonicalize(mask: bigint): { key: bigint, rotation: number }` where `rotateMask(key, rotation) === mask` and `key` is the smallest value among the 24 rotations of `mask`; `rotationMatrix(rotation: number): number[]` (9 numbers, row-major, proper rotation matrix for the instance transform).

- [ ] **Step 1: Write the failing tests**
  - `canonicalize(rotateMask(m, r)).key === canonicalize(m).key` for several `m` (a tube-only mask, a single arm, an arm plus carve bit) and all `r` in 0..23.
  - `rotateMask(canonicalize(m).key, canonicalize(m).rotation) === m`.
  - Across all 64 tube-only masks (bits 0-5), exactly **10** distinct canonical keys.
  - Popcount is preserved by every rotation; `rotationMatrix(r)` has determinant 1 for all `r`.
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement.** Generate the 24 signed-permutation matrices with determinant +1; derive each rotation's permutation of faces, of (face, arm) pairs and of edges; apply to the bits.
- [ ] **Step 4: Run the tests; expect PASS**
- [ ] **Step 5: Commit** (`feat: cube rotations and canonical mask key`)

### Task 3: Voxel world storage

**Files:**
- Create: `classes/voxel/world.js`
- Test: `tests/voxel/world.test.js`

**Interfaces:**
- Produces: `class World` with `getBlock(x,y,z): number`, `setBlock(x,y,z,id): void`, `isSolid(x,y,z): boolean`, `getBaseMask(x,y,z): bigint` (`0n` when none), `setBaseMask(x,y,z,mask: bigint): boolean` (returns false and does nothing when the block is air), `chunkCoords(x,y,z): [number,number,number]`, `forEachBlockInChunk(cx,cy,cz, callback: (x,y,z,id)=>void): void`. Chunks are `Uint16Array(16*16*16)` in a `Map`; masks live in a sparse `Map` per chunk keyed by local index.

- [ ] **Step 1: Write the failing tests**
  - Block at `(-1,-1,-1)` and `(15,0,0)`/`(16,0,0)` round-trip through `setBlock`/`getBlock`; `chunkCoords(-1,-1,-1)` equals `[-1,-1,-1]`; `chunkCoords(16,0,0)` equals `[1,0,0]`. (Review Focus 1)
  - `setBaseMask` on a solid block then `getBaseMask` returns the same value.
  - `setBlock(x,y,z,0)` on a channeled block makes `getBaseMask` return `0n`. (Review Focus 3)
  - `setBaseMask` on air returns `false` and `getBaseMask` stays `0n`. (Review Focus 3)
  - `forEachBlockInChunk` visits only non-air blocks.
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement `World`**
- [ ] **Step 4: Run the tests; expect PASS**
- [ ] **Step 5: Commit** (`feat: voxel world storage`)

### Task 4: Combined mask, own-block rules

**Files:**
- Create: `classes/voxel/combined_mask.js`
- Test: `tests/voxel/combined_mask.test.js`

**Interfaces:**
- Consumes: `World`, `cube_topology.js`, `mask.js`.
- Produces: `computeCombinedMask(world: World, x: number, y: number, z: number): bigint` (`0n` for air). Rules in this task: tube bits copied unchanged; an arm bit on face `f` is cleared when the neighbour in direction `f` is solid; the convex carve bit for edge `(f,g)` is set when both arms (face `f` toward `g`, face `g` toward `f`) are in the base mask, both neighbours in directions `f` and `g` are air, and the diagonal cell (`f+g`) is air.

- [ ] **Step 1: Write the failing tests**
  - A block with a +Y arm toward +X and a +X arm toward +Y, all neighbours air: combined mask has `getCarveBitIndex(getEdgeIndex(0,2))` set (convex lip).
  - Same block with the diagonal cell `(+1,+1,0)` solid: no carve bit (saddle).
  - Neighbour above (+Y) solid: the +Y face's arm bits are cleared, tube bits on that face are kept. Then `setBlock` that neighbour to air: the arm bits return. (Review Focus 2)
  - Base mask is never modified: `getBaseMask` is unchanged after both computations.
  - Block at chunk boundary `x=15` with solid neighbour at `x=16` clears the +X face arms; block at negative coordinates behaves the same. (Review Focus 1)
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement `computeCombinedMask`**
- [ ] **Step 4: Run the tests; expect PASS**
- [ ] **Step 5: Commit** (`feat: combined mask own-block rules`)

### Task 5: Edge classification and the concave carve

**Files:**
- Create: `classes/voxel/edge_classification.js`
- Modify: `classes/voxel/combined_mask.js`
- Test: `tests/voxel/edge_classification.test.js`; extend `combined_mask.test.js`

**Interfaces:**
- Produces: `classifyEdgeCells(cells: [boolean,boolean,boolean,boolean]): 'empty'|'solid'|'flush'|'convex'|'concave'|'saddle'`, where `cells` lists the four cells around an edge line in cyclic order and `true` is solid. Zero solid = `empty`; four = `solid`; one = `convex`; three = `concave`; two adjacent in the cycle = `flush`; two opposite = `saddle`.
- Modifies: `computeCombinedMask` gains the concave rule. For a solid block G at `p` and edge `(f,g)`: set `getCarveBitIndex(getEdgeIndex(f,g))` when the cell at `p+f+g` is air, the cell at `p+f` is solid and has an arm in its base mask on its face `g` pointing in direction `-f`, and the cell at `p+g` is solid and has an arm in its base mask on its face `f` pointing in direction `-g`. G's own arms are irrelevant.

- [ ] **Step 1: Write the failing tests**
  - `classifyEdgeCells` truth table covering all 16 patterns, for example `[true,false,false,false] → 'convex'`, `[true,true,false,false] → 'flush'`, `[true,false,true,false] → 'saddle'`, `[true,true,true,false] → 'concave'`.
  - Three blocks: floor X at `(0,0,0)` with a +Y arm toward +Z; corner G at `(0,0,1)`; wall F at `(0,1,1)` with a -Z-face arm toward -Y; cell `(0,1,0)` air. G's combined mask has the carve bit for edge `(2,5)` (+Y,-Z; the plan first said `(2,4)`, which was wrong: the floor lies along -Z of G). G has no gutters of its own.
  - Remove the wall block's arm: no carve bit. Place a block at `(0,1,0)`: no carve bit.
  - Saddle placement of two blocks touching only along an edge, each with arms toward it: no carve bits on either. (Review Focus 4)
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement `classifyEdgeCells` and the concave rule**
- [ ] **Step 4: Run the tests; expect PASS**
- [ ] **Step 5: Commit** (`feat: edge classification and concave carve`)

### Task 6: Affected-neighbour set

**Files:**
- Create: `classes/voxel/affected_neighbours.js`
- Test: `tests/voxel/affected_neighbours.test.js`

**Interfaces:**
- Produces: `affectedBlocks(x,y,z): [number,number,number][]`, the 6 face neighbours plus the 12 edge-diagonal neighbours (offsets with exactly one or exactly two non-zero components), excluding the block itself.
- Consumes: `World`, `computeCombinedMask`.

- [ ] **Step 1: Write the failing tests**
  - Exactly 18 entries, all unique, none with three non-zero offset components.
  - Property test (seeded random worlds in a 5x5x5 region, 200 trials): change one cell (solid/air or its base mask) and assert that every block whose combined mask changed is in `affectedBlocks` of the changed cell.
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement `affectedBlocks`**
- [ ] **Step 4: Run the tests; expect PASS** (if the property test fails, the rule set in Tasks 4-5 reads a cell outside the 18; fix the rule or the set)
- [ ] **Step 5: Commit** (`feat: affected-neighbour set`)

### Task 7: Channel graph

**Files:**
- Create: `classes/voxel/channel_graph.js`
- Test: `tests/voxel/channel_graph.test.js`

**Interfaces:**
- Consumes: `computeCombinedMask`, `classifyEdgeCells`, `cube_topology.js`.
- Produces: `coreId(x,y,z): string`, `facePortId(x,y,z,face): string`, `edgeNodeId(x,y,z,edge): string` (world edge midpoint in doubled coordinates `2*(x,y,z) + normal(f) + normal(g)`, so every cell around an edge line yields the same id); `buildGraph(world: World, bounds: {min: number[], max: number[]}): ChannelGraph`; `ChannelGraph#hasNode(id): boolean`, `#neighbors(id): string[]`, `#connected(a: string, b: string): boolean`.
- Links: each tube bit joins `coreId` to `facePortId`; each arm of the combined mask joins `facePortId` to `edgeNodeId`, except when the edge classifies as `saddle`; two adjacent blocks both with a tube toward each other join their face ports.

- [ ] **Step 1: Write the failing tests**
  - Two adjacent blocks with opposing tubes: `connected(coreId(A), coreId(B))` is true; a tube against a neighbour without a tube: the far core is not reachable.
  - Opposite tubes on one block make a straight pipe; adjacent tubes make an "L"; all six make a cross, all reachable from `coreId`.
  - Flush: two blocks side by side with arms toward the shared edge: their face ports are connected.
  - Convex: top arm toward front edge plus front arm toward top edge on one block: connected.
  - Concave: the three-block floor/corner/wall setup from Task 5: floor face port and wall face port connected.
  - Covered face: gutter arms on a face with a solid neighbour: not connected. Gutter arms on a face where the tube also exists: the face port is shared by the tube and the gutter.
  - Saddle: not connected. (Review Focus 4)
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement `buildGraph`**
- [ ] **Step 4: Run the tests; expect PASS**
- [ ] **Step 5: Commit** (`feat: channel graph`)

### Task 8: Block geometry generator

**Files:**
- Create: `classes/voxel/block_geometry.js`
- Test: `tests/voxel/block_geometry.test.js`

**Interfaces:**
- Consumes: `mask.js`, `cube_topology.js`.
- Produces: `DEFAULT_GEOMETRY_OPTIONS = { gutterRadius: 0.25, tubeRadius: 0.25, segments: 16 }`; `generateBlockGeometry(mask: bigint, options?: Partial<typeof DEFAULT_GEOMETRY_OPTIONS>): THREE.BufferGeometry` (position, normal, index; unit cube spanning [-0.5,0.5]).
- Also produces: `generateChannelCrossSection(radius: number, segments: number, kind: 'gutter'|'tube'): Array<[number, number]>`, the ring of 2D points describing a channel sliced across (half-circle for a gutter, full circle for a tube). Every arm, tube and carve piece takes its ring from this one function.
- **Update 2026-12-04:** the shape rules below describe the original swept-ring plan. Gutters (arm bits) are now built as cutouts plus troughs, see the status note at the top and the design doc, section 6. Tubes and carve bits still follow the rules below until they are built, and may be reconsidered with the same cutout idea.
- Shape rules: each tube bit sweeps the tube ring from the face centre to the core; each arm bit sweeps the gutter ring (axis in the face plane) from the face centre to the edge midpoint, so only the notch lies inside the cube; arms on one face meet at the face centre in a sphere patch of `gutterRadius`; each carve bit adds one sphere octant of `gutterRadius` at the edge midpoint; the flat face regions are triangulated around the groove outlines. Boolean CSG is not used.

- [ ] **Step 1: Write the failing tests**
  - Mask `0n`: bounding box exactly [-0.5,0.5] on all axes and exactly 12 triangles.
  - One tube bit and one arm bit each give more than 12 triangles, same bounding box, and every normal has length 1 within 1e-3 and no NaN.
  - A carve-bit-only mask gives more than 12 triangles.
  - **Seam test:** block A with face +Y arm toward +X (`getArmBitIndex(2,0)`) and block B with face +Y arm toward -X (`getArmBitIndex(2,1)`). The set of `(y,z)` pairs of A's vertices at `x = 0.5`, rounded to 1e-4, equals the set of `(y,z)` pairs of B's vertices at `x = -0.5`.
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement `generateChannelCrossSection` and `generateBlockGeometry` procedurally** (swept rings, sphere patches, face triangulation; spec section 6). Additional tests: the mesh for the straight left-right gutter mask (see "First visible example") is closed (every edge shared by exactly two triangles) with outward-facing normals. When the L shape and its elbow patch are added, extend the closed-mesh test to the L mask and add a test that the arm rings meet the elbow patch with coincident vertices.
- [ ] **Step 4: Run the tests; expect PASS**
- [ ] **Step 5: Commit** (`feat: block geometry generator`)

### Task 9: Mesh cache

**Files:**
- Create: `classes/voxel/mesh_cache.js`
- Test: `tests/voxel/mesh_cache.test.js`

**Interfaces:**
- Consumes: `canonicalize`, `generateBlockGeometry`.
- Produces: `class MeshCache` with `constructor(generator = generateBlockGeometry)`, `get(mask: bigint): { geometry: THREE.BufferGeometry, rotation: number }` (geometry of the canonical key, plus the rotation that restores `mask`), `size: number`.

- [ ] **Step 1: Write the failing tests** (inject a counting fake generator)
  - Two masks related by a rotation share the same geometry object and the generator is called once.
  - Two unrelated masks call the generator twice; `size` is 2.
  - Mask `0n` returns a geometry without calling the generator (it is the shared plain cube). (Review Focus 5)
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement `MeshCache`**
- [ ] **Step 4: Run the tests; expect PASS**
- [ ] **Step 5: Commit** (`feat: mesh cache keyed by canonical mask`)

### Task 10: Chunk instancing, renderer and demo scene

**Files:**
- Create: `classes/voxel/instance_plan.js`, `classes/voxel/chunk_renderer.js`, `main.js`
- Test: `tests/voxel/instance_plan.test.js`

**Interfaces:**
- Consumes: `World`, `computeCombinedMask`, `affectedBlocks`, `MeshCache`, `rotationMatrix`.
- Produces: `planChunkInstances(world: World, cx,cy,cz): { x:number, y:number, z:number, key: bigint, rotation: number }[]` (air omitted; a block with combined mask `0n` has `key 0n`, rotation 0); `class ChunkRenderer` with `constructor(scene: THREE.Scene, world: World, cache: MeshCache, material: THREE.Material)`, `rebuildChunk(cx,cy,cz): void`, `onBlockChanged(x,y,z): void` (rebuilds every chunk containing the block or any of its 18 affected neighbours), `dispose(): void`.

- [ ] **Step 1: Write the failing tests for `planChunkInstances`**
  - Empty chunk: no entries. A plain solid block: one entry with `key === 0n`.
  - A block with a tube bit: `key` equals `canonicalize(mask).key` and `rotation` equals `canonicalize(mask).rotation`.
  - A world of only plain blocks never invokes the generator when run through a `MeshCache` with a counting fake. (Review Focus 5)
- [ ] **Step 2: Run the tests; expect FAIL**
- [ ] **Step 3: Implement `planChunkInstances`, then `ChunkRenderer`** (one `InstancedMesh` per distinct key per chunk; instance matrix = rotation then translation) and `main.js`, a demo world containing: a 3-block tower whose middle block has horizontal gutters, a flush pair (Case A), a convex lip (Case B), a covered pair (Case C) and a concave floor/corner/wall (the three-block setup from Task 5). Add orbit controls.
- [ ] **Step 4: Run `npm test`; expect PASS. Then run `npm run dev` and look at the demo**
  - Expected: no cracks or shading breaks at the flush seam; the convex lip is rounded; covered gutters are invisible; the concave corner is carved smoothly with no sharp kink.
- [ ] **Step 5: Commit** (`feat: chunk renderer and demo scene`)

---

## Follow-up plan outline: ECS integration (Plan 2, to be written in full after Plan 1 lands)

**Goal:** wrap the Plan 1 modules in the existing hand-rolled ECS, so the ECS stays responsible for moving parts
(player, enemies) while blocks stay plain data. Blocks are never entities.

**Where it lives (unresolved):** Plan 1 is framework-free, so it works either as a standalone project or inside
`ThreeJS-ECS-Planet`. The user has not chosen. Recommendation: build Plan 1 standalone, then move or copy the modules
into the ECS project for Plan 2, so its tests do not depend on the ECS.

**Mapping to existing patterns** (names follow the project's naming conventions; verify them against
`NAMING_CONVENTIONS.md` before writing Plan 2):

- `SingletonContextVoxelWorld` in `entity components/context/singleton/`: holds a `World`; `setBlock` and
  `setBaseMask` broadcast a `world.blockChanged` message. Other components look it up (Pattern A).
- `SingletonContextBlockMeshCache` in the same folder: holds a `MeshCache`, memoized for the session like
  `SingletonContextModelCache`; never disposed per world.
- `SingletonContextChannelGraph`: derived Context that rebuilds incrementally on `world.blockChanged` (only the 18
  affected blocks).
- `EntityComponentVoxelChunkRenderer` in `entity components/environment/`: the scene object, wrapping
  `ChunkRenderer`; created from world JSON, disposed on return-to-menu. Follows the project's lazy-load init pattern
  (early return, resolve, dependent gets, independent gets, work, flag).
- Registry: add the new class names to `classes/loading-from-json/registry.js`; declare the voxel world as an entity
  in the world preset JSON with parameters (for example a generator seed).
- Moving parts: player and enemies query `isSolid` and the graph through the Contexts. Channel riding becomes new
  states (Walking, GutterRiding, TubeRiding) in the existing state machine; the camera swap uses a self-attaching
  sibling. Those belong to the traversal plan, not Plan 2.

**Outline of tasks** (each to get the full test-first treatment later):
1. `SingletonContextVoxelWorld` with the `world.blockChanged` broadcast.
2. `SingletonContextBlockMeshCache`.
3. `EntityComponentVoxelChunkRenderer`, with dispose on return-to-menu.
4. `SingletonContextChannelGraph` with incremental rebuild.
5. Registry entries and a world preset JSON that spawns the voxel world.
6. Browser check: the Plan 1 demo scene, now loaded through a world preset, with the existing player entity moving in it.

## Pending thought: cube-style gravity (not decided, not part of any task)

A user thought, recorded for later. The icosahedron planet gravity from `ThreeJS-ECS-Planet` does not apply to a
voxel world, and the user is fine with that. They are curious about **cube-style gravity** instead, because it suits
a voxel grid.

- Plan 1 needs no changes for it. The world stays an axis-aligned grid, and the channel rules, graph and meshes never
  refer to which way is "up". Gravity only affects the player and other moving things.
- Possible rule: from the world's centre, take the axis along which the player's offset is largest; the nearest face is
  that axis and sign, and "up" points away from the centre along it. A gravity Context would answer "what is up here?"
  for any position.
- Open difficulty: near the cube's edges and corners two axes are almost equal, so "up" could flicker. It would need
  stickiness (switch only after clearly crossing over) and a camera and orientation transition when walking over an
  edge. `REORIENTABLE_GRAVITY_THREEJS.md` in this folder covers related ground.
- Channels work in every orientation, since the 24 rotations in Task 2 treat all six faces alike.

## Self-review notes

- **Spec coverage:** section 4 (Tasks 1-2), section 5 (Tasks 4-5, graph Task 7), section 6 (Tasks 8-9), section 7 (Task 3, reduced to plain typed arrays; palette, run-length saves and workers deferred), section 8 graph (Task 7). Sections 8b-8e are covered by the separate plans listed at the top.
- **Types:** `canonicalize` returns `{key, rotation}` in Tasks 2, 9 and 10; edge helpers use `getEdgeIndex(f,g)` everywhere; node ids all come from the three id helpers in Task 7.
- **Proportion:** plan is code-light (signatures, test names and assertions only).
