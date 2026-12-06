# Gotchas : voxel channel blocks

Things that surprised us, or that will surprise the next person. Each entry says what happens, why, and what to do. Add to it when something bites. The design is in `VOXEL_CHANNEL_BLOCKS_DESIGN.md`, the task order in `VOXEL_CHANNEL_BLOCKS_PLAN.md`.

## Known and accepted

### Blocks that touch only along an edge (the diagonal, "saddle" case) get an opening at the shared edge

- **What:** two solid blocks diagonal to each other, with air in the two cells between them, touch only along the edge line. If both have troughs that exit through that edge (say a lip on the lower block, a trough going down the upper block's side), the troughs open onto the same edge line and just end there, with the background showing past the opening. The user expected either a ramp there, or no support for the case. ("Hole" here means that opening, not a gap in the mesh: the generator's meshes are closed.)
- **What the design says:** a saddle is "no connection" (design section 4, the unifying rule). Nothing connects the two blocks' troughs, and no ramp is built there: a ramp is carved from solid material, and a saddle has none (two cells are air).
- **Decided (2026-12-06): leave it as it is.** A diagonal pair with air in both cells between is expected to be rare in a generated world, so the opening is accepted. Leaving out the arms that exit through a saddle edge was considered and not chosen: an arm is a whole trough from the center to the edge and cannot be shortened, so that would remove the lip and the downward trough entirely. A ramp is not possible either, as there is no solid material at that corner. Found with the randomize keys. To see it: a lower block at (4, 0, 0) with an arm on its +Y face toward +X and an arm on its +X face toward +Y, and an upper block at (5, 1, 0) with an arm on its -X face toward -Y.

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
- **`SHOW_WIREFRAME` is a user toggle in `chunk_renderer.js`.** Do not commit it switched on by accident.
- **Large shell heredocs can fail.** Write the script with the editor tool and run it with node.
- **The Playwright browser can only save screenshots under the working directory's `.playwright-mcp` folder.**
