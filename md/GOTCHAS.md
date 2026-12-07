# Gotchas : voxel channel blocks

Things that surprised us, or that will surprise the next person. Each entry says what happens, why, and what to do. Add to it when something bites. The design is in `VOXEL_CHANNEL_BLOCKS_DESIGN.md`, the task order in `VOXEL_CHANNEL_BLOCKS_PLAN.md`.

## Rules that were added after something looked wrong

### The convex lip : carve bit on an outside edge

- **What it is:** a free edge (the three other cells around it are air) with an arm toward it on both of its faces. The two troughs always joined in a mitre; the carve bit now asks the generator for a rounded bend (`lipRadius`, `lipSegments`), like the ramp of a concave corner. Decided and built 2026-12-07.
- **Why it is the carve bit:** the same bit means a ramp on an inside corner and a lip on an outside corner. The two never mix, because a block with solid neighbours at an edge has those faces covered, so it has no own arms there. The generator tells them apart by whether the faces have arms of their own.
- **What it costs:** every block with arms toward a free edge is a different shape in the cache than the same arms next to a solid block, one more variant.
- **Skipped when:** the profile has no wall (`troughWallFraction` 0), or `lipRadius` is 0. The bend is then the mitre it always was.
- **Not changed:** the faces, the notches and the arms. Only the inside of the bend.

### Blocks that touch only along an edge (the diagonal, "saddle" case)

- **What looked wrong:** two solid blocks diagonal to each other, with air in the two cells between them, touch only along the edge line. A trough that exits through that edge (say a lip on the lower block or a trough going down the upper block's side) opens a see-through gap along the line, with the background showing in it, even when the other block is plain. Found with the randomize keys.
- **The rule (decided 2026-12-06):** each block of a saddle leaves out the arms that exit through the shared edge, whatever the diagonal block has. These are the two arms through the edge, the same ones a rounded edge leaves out. See `computeCombinedMask` in `combined_mask.js`.
- **What it costs:** an arm is a whole trough from the center to the edge and cannot be shortened, so leaving it out removes that trough from the face entirely. The base masks are not changed, so the troughs come back when the diagonal block goes.
- **Why not a ramp:** a ramp is carved from solid material at an inside corner, where three of the four cells around the edge are solid. A saddle has two air cells, so there is nothing to cut into. With a solid block in one of the two cells between, it is not a saddle: the edge is concave or flush, and the other rules apply.
- **To see it:** a block at (4, 0, 0) with an arm on its +Y face toward +X, and a block at (5, 1, 0), plain or not. The arm disappears while the diagonal block is there.

## Geometry

- **The segment count of a rounded edge is made even** (1 becomes 2, 3 becomes 4). Three rounded edges at one corner meet at the middle of the arc, which has to be a vertex. An odd count left holes, found by trying every set of edges.
- **A face's triangulation can contain one zero-area sliver triangle.** The outline of a face with a slot has collinear points, and the ear-clipping triangulation can clip one of them as a triangle of no area. It is invisible, but it leaves 3 edges that do not pair up when edges are counted by position. About 5 percent of random masks with several arms and carve bits do this. The mesh tests count edge uses on chosen masks, not on random carve bits, so they do not see it.
- **Closedness is checked by position, not by index.** `addTriangle` skips triangles with coincident corners and fixes winding from the vertex normals. A mesh is closed when every position-keyed edge is used exactly twice.
- **The ramp's faces are separate material groups**, one per face (group 2 and up), so each can be shaded differently. A new material list must have `max(1, rampSegments)` entries after the first two.

## Rounded edges

- **What is stored is a request, what is drawn is the effective set.** `World.getRoundedEdges` is what the block asks for. `computeRoundedEdges` drops an edge when a solid block touches either of its two faces. The request is never changed, so removing the neighbour brings the rounding back.
- **A block that touches only along the edge line (the diagonal cell) does not undo the rounding.** Deliberate, and easy to change.
- **The arms that run into a rounded edge are left out of the combined mask**, not the base mask. Both the combined-mask code and the generator apply the same filter, so the two agree.
- **Collision is unchanged.** A rounded block is still a full cube to walk on.

## Cache and rotations

- **The cache key is a shape**: the 42-bit combined mask plus 12 bits for the effective rounded edges (bit 42 + e for `EDGES[e]`). Use `combineShape` and `splitShape`, not a raw shift.
- **The cache relies on the generator being rotation-equivariant**: the geometry for a mask must equal the geometry for its canonical key, turned by the returned rotation. A test in `mesh_cache.test.js` checks this for random shapes. If a change to the generator breaks it, rotated blocks will look different from freshly generated ones.
- **Cached geometries are shared. Never dispose one.** The renderer frees only what it owns (the instance buffers).
- **`rebuildChunk` redraws only that chunk.** A block at a chunk border looks at its neighbour in the next chunk. Use `onBlockChanged` (it rebuilds every chunk the change can touch), or rebuild the six surrounding chunks after filling a chunk in bulk, as the randomize keys do.

## Tubes

- **A tube bit is a request, like an arm.** It means "a tube on this face" for the channel graph. The block mesh only draws its entrance. A face with a tube and nothing else cut into it gets a straight cylinder of the tube radius from the face down to a flat cap (`shaftDepth` below the gutter radius, default 0.3, stopped 0.02 short of the other shafts). A face with a tube and arms gets the same cylinder (radius `funnelRadiusFactor` x gutter, 1 by default) cut out of its trough: the face's trough triangles are captured, the cylinder is subtracted (`cutCylinderOutOfTrough`, polygon-clipping per triangle, walls partitioned), and the cylinder wall is built under every edge where the trough now ends at the ring. Arms are kept, so things can leave a tube along an arm. There is no core room, so shafts never meet.
- **Tubes taper** (`tubeTaper`, 0.55 by default, slider in the Tubes folder): the cylinder keeps its radius at the mouth and narrows to (1 - taper) of it at the cap. In a trough the wall starts on the cut ring at the trough surface and narrows from there, so the columns of the wall depend only on their own top point.
- **Tubes darken with depth through a vertex color attribute.** Every generated geometry has a `color` attribute (1 everywhere except inside tubes: the cylinder wall falls off squared over 6 bands, the cap is 0). Only the gutter material has `vertexColors: true`; the cube-face material and the plain cube have no such attribute, so never turn it on for them (a missing attribute reads as black).
- **Tube radius is the gutter radius times a factor**: `tubeRadiusFactor` for a tube alone on its face (the cylinder), `funnelRadiusFactor` for a tube on a face that also has arms (the funnel), 1 by default, two sliders for testing, capped at `0.5 - 2*radius` so funnels cannot collide. `roundRadius` is clamped by `0.5 - 1.5*max(radius, tubeRadius)`; larger values made polygon-clipping fail on coincident edges and blanked the whole chunk.
- **Extreme `troughInsetFraction` (about 0.8 and up) with tubes can leave open edges.** Known limitation of the per-corner inset; keep the slider at 0.7 or below.
- **The x-ray tunnel overlay (`tunnel_overlay.js`) is separate from the blocks and the mesh cache.** One 6-sided cylinder per tube bit (face center to just past the block center, thinner than the hole, each capped by a flat lighter disc of the hole's radius just inside its face (`capRadius`, `capThickness`; no cap, and the pipe runs on to the face, where the face touches another solid block); the `sides` option changes the count, a sphere at the block center would round the bends) for the chunk the orbit target is in (not the camera itself, which crosses chunk borders while orbiting), switched on by the "show tunnels (x-ray)" checkbox in the Tubes folder (off by default). It lives in its own scene, drawn as a second pass after `clearDepth()` (`autoClear` is switched off just for that pass), so it is on top of the blocks but still hides itself correctly. `rebuildChunkAndBorders` calls `refresh()`; direct world edits from the console need `voxel.tunnelOverlay.refresh()`. Later: neighbouring chunks, colouring by connection.
- **A tube on a covered face is not drawn** (the covered-face rule drops it like an arm).
- **The randomize functions are buttons in the settings panel ("Randomize chunk" folder), not keys (moved 2026-12-07, so they work on a phone).** blocks (3x3x3 random), blocks (layers, growing up), arms on the sides (`randomizeChunkSideArms`: faces +X, -X, +Z, -Z), arms on the tops (`randomizeChunkTopArms`: +Y; the bottoms are not randomized, for now; both keep every other bit of the mask, so press both and tubes stay), rounded edges and tubes act on chunk (0, 0, 0); the layered one (`randomizeChunkLayers`, 8x8 footprint, 8 slices) grows its lowest slice in rings from the center (innermost ring solid; a cell is solid with 0.9 next to a solid neighbour toward the center, 0.5 next to air), has chance 0.5 on the second slice, then drops 0.05 per slice, and only lets a cell be solid when the cell under it is solid; press one of the "blocks" buttons first. Two CLEAR buttons (`clearChunkArms` removes all 24 arm bits, `clearChunkTubes` the 6 tube bits) each keep the other kind, the world starts empty. They are also on `window.voxel` (`randomizeChunkSolidity`, `randomizeChunk`, `randomizeChunkRoundedEdges`, `randomizeChunkTubes`).

## Tools and setup

- **The dev server can miss edits made with `sed -i`.** Vite's file watcher ignores some in-place writes, so the page shows stale geometry. `touch` the file afterwards.
- **The settings panel (lil-gui, from `three/addons/libs/lil-gui.module.min.js`) changes the generator settings live.** In `main.js`, `geometrySettings` feeds the mesh cache's generator. A slider calls `MeshCache.clear()` (disposes the geometries) and `ChunkRenderer.rebuildAllChunks()`. Anything that holds a cached geometry must be rebuilt after a clear, or it draws freed buffers.
- **`SHOW_WIREFRAME` is a user toggle in `chunk_renderer.js`.** Do not commit it switched on by accident.
- **Large shell heredocs can fail.** Write the script with the editor tool and run it with node.
- **The Playwright browser can only save screenshots under the working directory's `.playwright-mcp` folder.**
