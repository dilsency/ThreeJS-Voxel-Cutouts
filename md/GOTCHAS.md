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

## Tools and setup

- **The dev server can miss edits made with `sed -i`.** Vite's file watcher ignores some in-place writes, so the page shows stale geometry. `touch` the file afterwards.
- **The settings panel (lil-gui, from `three/addons/libs/lil-gui.module.min.js`) changes the generator settings live.** In `main.js`, `geometrySettings` feeds the mesh cache's generator. A slider calls `MeshCache.clear()` (disposes the geometries) and `ChunkRenderer.rebuildAllChunks()`. Anything that holds a cached geometry must be rebuilt after a clear, or it draws freed buffers.
- **`SHOW_WIREFRAME` is a user toggle in `chunk_renderer.js`.** Do not commit it switched on by accident.
- **Large shell heredocs can fail.** Write the script with the editor tool and run it with node.
- **The Playwright browser can only save screenshots under the working directory's `.playwright-mcp` folder.**
