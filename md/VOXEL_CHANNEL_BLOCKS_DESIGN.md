# Voxel channel blocks — design (Three.js)

> Status: **approved by the user, 2026-12-02.** Feasibility question answered: **yes, this is doable in
> Three.js**, and no hand-authored mesh variants are needed. "Decided" items are the user's; "Call" items are
> the brainstorming assistant's proposals, marked so they can be overruled.
>
> **Update 2026-12-04:** the standalone prototype exists, and the block geometry generator was built and changed course while
> building. Gutters are now built as **cutouts plus troughs** (section 6, "Update 2026-12-04"), not as swept round rings.
> The rest of this document is the original plan; where the two differ, the update note wins.

## 1. Intent

A game world made entirely of voxel blocks. Each block can carry **channels** cut into it. The main gameplay loop
revolves around the channels:

- The player **transports abstracted resources** through them (water is only an example; liquid physics is
  explicitly *not* the point).
- The player **traverses along the channels** as a mobility option.

The question that started this: can the channels be done without an unmanageable number of hand-made block
variants, and is Three.js a sane tool, or would an engine such as Godot be better?

## 2. Goals, non-goals, anti-goals

**Goals**
- Every channel configuration renders correctly, including where blocks meet.
- Channels connect visually and logically across block boundaries.
- Any number of channel combinations without per-case art.
- Fits the existing stack (Three.js, ECS, browser PWA, PeerJS multiplayer).

**Non-goals**
- Fluid simulation (stated by the user: not the intent).
- Hand-authored mesh variants.
- Choosing a different engine (see section 9).

**Anti-goals** (failure even if it technically works)
- A visible seam, crack or shading break where two blocks' channels meet.
- Gameplay logic that depends on reading rendered geometry.

## 3. Scale (user's description, with an inference)

The user described a tower of 3 blocks whose centre block has horizontal channels at the block's mid-height, and
said that line reaches the player's chest height (solar plexus).

- **Units (decided):** a block is **1 unit** on every axis; real-world metres do not matter. Pick whatever is easiest
  to store and calculate with.
- **Inference (a call, please confirm):** mid-height of the second block is 1.5 units above the floor. If that is
  chest height, the player is roughly **2 units tall** (chest about 1.5). A tube is therefore human-hand scale,
  not walk-through scale, if the radius is a fraction of a unit.
- Consequence: the player stands in a 2-block-high space; chest-height channels live in the second block above
  their feet. The channel network inside a block sits on the horizontal mid-plane (side-face gutters are
  "vertically centred", tubes run centre-of-face to core).

## 4. The block model (decided)

A block carries two kinds of channel, both the same primitive: a **circle of fixed radius swept along a path**.

- **Type A, gutter (open channel):** path lies in a face's plane, so half the circle is cut away; open to the
  outside. Lives on a face. Up to **4 arms per face**, from the face centre to each of the face's 4 edge
  midpoints. Any subset: opposite arms form a straight gutter, adjacent arms an "L", three or four a branch.
  A single arm alone is allowed. (Straight edge-to-edge and an L are the user's examples; the 4-arm generalization
  covers them.)
- **Type B, tube (enclosed channel):** a tube runs from a face's centre to the block's **core**. Any subset of
  the 6 faces can have one, simultaneously. The core is a hub, so two opposite tubes make a straight pipe, two
  adjacent an "L", more make T and cross junctions. The tube's end is always visible as a round opening at the face
  centre. There are no fully hidden tubes.
- Tubes and gutters are independent: a face can have a tube opening with no gutter arms at all.
- A gutter and a tube can share a face: a gutter ending at the face centre is where a tube opens into it (the
  user's second example: gutter from the left edge to the centre, then a tube into the core).

**Base mask:** 6 tube bits + 6 faces x 4 arm bits = **30 bits** per block, never changed by neighbours.
Stored sparsely (most blocks have none).

## 5. Neighbour-dependent behaviour (decided)

Rendering and flow use a **combined mask**: the block's own base mask, combined with bits derived from the surrounding blocks.

- **Covered face (user's Case C):** if the neighbour in a face's direction is solid, that face's gutter arms are
  ignored for rendering and flow. They stay in the base data, so removing the covering block brings them
  back. (Assumes every block is a full cube.)
- **Flush neighbours (Case A):** two blocks with flush faces whose gutter arms end at the shared edge
  midpoint connect seamlessly.
- **Convex corner (Case B):** a block's two faces sharing an edge both have an arm to that edge: the gutters
  connect around the lip with a rounded corner.
  **Convex lip, built 2026-12-07:** `computeCombinedMask` sets the carve bit of an edge when the three other cells around it
  are air (`classifyEdgeCells` says convex) and the face has an arm toward the other face and the other face toward it. The two
  troughs always met in a mitre there; with the carve bit (and an arm on one of its faces, so it is not a ramp) the generator
  rounds the bend instead. The solid left between the troughs (`da >= h` and `db >= h`, the depths below the two faces) gets its
  corner cut by a quarter circle of `lipRadius` (default 0.1, `lipSegments` 4 flat pieces) around `(h + lipRadius, h + lipRadius)`,
  tangent to both floors, for each depth `h` of the trough profile; so both troughs stop `lipRadius` further out than the mitre plane
  and `addLipFillets` fills in between: quads between the arcs of two profile points, and a fan in the plane of each wall. The faces
  and the notches are not changed. It needs a wall in the profile (`troughWallFraction` above 0). It is akin to the ramp of a
  concave corner, which rounds the inside of an inside corner.
- **Concave corner (new, decided):** a floor face and a wall face meeting in an inside corner (three solid
  cells around an edge) connect, and **resources travel uphill across it**. Visually the channel is carved through
  the solid corner block (section 6).
- **Unifying rule (call):** every gutter link happens at an edge line shared by 4 cells; classify by which of
  the 4 are solid. Flat pair = flush link, 1 solid = convex, 3 solid = concave, 0 or 4 = nothing. Two cells
  solid on a diagonal (blocks touching only along an edge, "saddle") = **no connection (call)**.
  **Update 2026-12-06 (decided by the user):** a notch that exits through the shared edge of a saddle opens a see-through
  gap along the line. So each block of a saddle leaves out the arms that exit through that edge (the two arms through the
  edge, the same ones a rounded edge leaves out), whatever the diagonal block has, even when it is plain. A ramp is not possible there: it is carved from solid material, and a
  saddle has two air cells. With a solid block in one of the two cells between, it is not a saddle (the edge is concave or flush).
- **Tube on a covered face (call):** joins the neighbour's tube if it also has one; otherwise it is a dead end.

## 5b. Rounded block variants (decided with the user; first version built)

Blocks come in variants, mostly colours and textures. One kind is a **rounded block**: some of the cube's 12 edges are
rounded for aesthetic variety.

- **Requested and effective edges (decided).** Like the two masks, there are two sets. A block's variant stores the
  edges it **asks** to have rounded (`World.getRoundedEdges` / `setRoundedEdges`, a sparse per-block number with bit e
  for `EDGES[e]`, next to the base masks, cleared when the block becomes air). The **effective** set
  (`computeRoundedEdges`, in `rounded_edges.js`) is what is drawn: a requested edge is **undone when a solid
  neighbour touches either of the edge's two faces**, since the rounding would leave a groove against that
  neighbour's flat face. This holds whether or not the neighbour is rounded itself. The stored request never
  changes, so removing the neighbour brings the rounding back, as removing a covering block brings the arms back.
  A block that only touches along the edge line (the diagonal cell) does not undo it (call, easy to change).
- **Arms and rounding (decided).** Only an arm that runs into a rounded edge conflicts with it: the arm on each of
  the edge's two faces that leads toward the other face (it would exit through the edge), and the carve bit of that
  edge. These are left out of the combined mask (`getMaskWithoutRoundedEdgeBits`), and the generator applies the same
  rule to the edges it is given. Every other arm is kept. Because the effective set is used, an arm that was left out
  comes back when a neighbour undoes the rounding. The rounding radius is kept under 0.5 minus the gutter radius, so
  the rounding stays clear of the arms and the pit.
- **The base mask is untouched.** It keeps whatever arms were set.
- **The rounding lives in the block variant**, next to colour and texture, never in the 30-bit mask, which stays
  purely about channels. The rounding style can change without touching channel data.
- **Consequences:** the channel graph reads the combined mask, so it sees no arm into a rounded edge. A neighbour's
  arm that exits toward a rounded block would end in a notch against its face, a dead end, but a touching neighbour
  undoes the rounding on the touching faces anyway. Collision is unchanged (section 8b2): a rounded block is still a
  full cube to walk on.
- **Built so far:** the generator option `roundedEdges` (with `roundRadius`, default 0.2, and `roundSegments`,
  default 4), the world storage, the neighbour rule, the arm filter, and the renderer plumbing (a block with an
  effective rounded edge gets its own mesh), rounded edges that meet at a corner (below), and the mesh cache and rotations for rounded blocks (below). **Not built:**
  variants in general (colours, textures).

### How one rounded edge is built (call, discussed with the user)

Example: the edge shared by the +Y face and the -X face (the pair of faces 1 and 2 in `EDGES`), which runs along Z.

- **The shape:** the sharp 90 degree corner is replaced by a quarter circle of some radius (say 0.1), centred that far in from both faces. The +Y face and the -X face each lose a strip of that width along the edge, and a curved strip of a few narrow flat faces goes between them, as the ramp's polyline does.
- **In the generator:** faces are already squares with shapes cut out by polygon clipping. The rounding is one more cut shape: the strip along the edge on the two faces it touches, and the corner region outside the arc on the two end faces (+Z and -Z), whose outline gets the quarter circle instead of a sharp point.
- **Closedness:** the arc's vertices must come from one formula, shared by the end faces and the curved strip, so the mesh stays closed (the same care as at the ramps).
- **Shading:** the ramp is faceted on purpose so its angles show. A rounded edge should look smooth, so the strip's vertices get normals that follow the circle. With three or four segments that reads as a true round edge.
- **Where it is stored:** the block variant holds a set of rounded edges, indexed like `EDGES`. It is passed to the generator as an extra input and is part of the mesh cache key, so a rounded and a plain block never share a mesh. With the rotation system, one canonical rounded edge could be rotated into the other positions instead of generating each.
- **Interactions:** see the list above: arms that run into the edge are left out, a solid neighbour on either face undoes the rounding, and collision is unchanged (section 8b2).
- **Edges that meet at a corner (built):** each strip is cut at the end by the other rounded edge, so that the two strips meet along a mitre line instead of both running to the end of the block. At a corner with two rounded edges, a strip stops where the other edge's rounding begins: the radius in from the end on the side of the face they share, all the way out on the other side. With three rounded edges at one corner, each strip stops at the nearer of the two others, so the three meet on three mitre lines at one point, a rounded corner without a sphere. No separate patch is needed, which keeps the mesh closed with no extra vertices: every mitre line runs from arc point to arc point of the same index on both strips.
- **Cache and rotations (built):** a shape is the combined mask (42 bits) with the block's effective rounded edges (12 more bits, bit 42 + e for the edge `EDGES[e]`), in one number (`combineShape` and `splitShape` in `rotations.js`). The 24 rotations turn the edge bits the way they turn the carve bits, so a rounded edge on the upper x- edge and one on the upper z+ edge are the same shape, rotated. `MeshCache.get(mask, roundedEdgeBits)` generates one geometry per canonical shape, and `ChunkRenderer` draws every block, rounded or not, as an instance of its shape with the rotation that restores it. The key holds the *effective* edges, so a block whose rounding a neighbour undoes joins the instances of its plain shape. This rests on the generator being rotation-equivariant (the geometry of a mask equals the geometry of its key, turned): a test checks it for random shapes with arms and rounded edges.
- **Even segment count:** the three-edge corner needs the middle of the arc to be a point, so the segment count is rounded up to an even number, at least 2 (1 becomes 2, 3 becomes 4). An odd count left holes at three-edge corners, found by checking every set of edges. Every set of 12 edges stays closed for 2, 4, 6 and 8 segments.

## 6. Geometry (call, except where noted)

Generate block meshes lazily from the combined mask and cache them. Never hand-author.

- **Method (changed after discussion):** a procedural builder that sweeps a cross-section ring along each arm
  and tube, joins arms with sphere patches, and triangulates the remaining flat faces around the groove outlines.
  All of it uses one shared function, `generateChannelCrossSection(radius, segments)`, which returns the ring of points
  describing the channel sliced across (a half-circle for a gutter, a full circle for a tube). Results are cached
  per combined mask canonicalised under the 24 cube rotations. Plain cubes stay plain cubes. Instance or merge
  per chunk. Boolean CSG is not the foundation (see section 10); at most it is a reference to compare against.
- **Update 2026-12-04, gutters as cutouts plus troughs (decided by the user, replaces the swept rings for gutters):**
  the swept builder could do a single arm or a straight pair of opposite arms per face, but an L, a T or a plus
  needed a crossing, and a face with arms that is also notched by another face's arms needed the groove and the
  notch merged into one outline. Both were hard. The interior of a gutter only has to look decent, so it is
  approximated, and that makes all of it simple:
  - **Cutouts:** each face is the unit square minus the 2D shapes of its openings (polygon union and difference with
    the `polygon-clipping` library). An arm is a slot of half-width `gutterRadius` from the face centre out past its exit
    edge, a face with arms also gets the centre pit's disc, and an arm's exit face gets a notch at the shared edge.
    Any combination of arms works, because the shapes may overlap freely.
  - **Troughs:** the openings of a face, as one outline cut to the square, get a profile below them : a vertical wall
    down to `troughWallFraction` of the depth, a slope in to a flat floor that is `troughInsetFraction` of the radius
    narrower on each side, at the full depth (the radius). The floor is the outline pulled inward, so junctions need no
    special case. The mesh is closed. An outline edge on the cube boundary has no wall; the notch on the exit face has
    the same profile, so the seam to the next block matches.
  - **Where two troughs meet at a cube edge** (both faces have an arm exiting through the other), each trough stops
    where the other one's removed volume begins : the walls, slopes and floors meet along the diagonal through
    the edge, like the bend of a pipe. This relies on both troughs having the same profile, which holds because every arm has
    the same width.
  - **Styles** (`style` option of `generateBlockGeometry`) : `"trough"` is the default and the main way, `"shell"` is
    an open debug view (cutouts only), `"swept"` is the old round builder, kept but not expected to be used in the
    future. Swept falls back to the trough for masks it cannot build.
  - **Not built yet:** tubes and their openings, rounded convex-corner pieces,
    (the convex lip rule is done, see "Convex lip" below). The covered-face rule and the concave carve bit (edge classification, plan Task 5) are done in the combined mask, which the renderer uses; the trough builder cuts a carve bit's two slots out of the faces (a slot reaching gutterRadius in from the edge) and, when neither face has an arm of its own, builds the pocket as a ramp: the triangle da + db <= gutterRadius under the crease (da, db the depths below the two faces), whose quarter circle around the crease, drawn as rampSegments flat faces (2 by default, each at its own angle), runs from the floor trough's floor up to the wall trough's floor, split by the mitre line da = db into two halves, each the continuation of one trough with that trough's own cross-section at its entrance, and the faces are cut with the notch shapes only, no rectangular slot (`addRampPockets`); with an arm on either face the carve is drawn as short arms instead (a gutterRadius square pocket, reusing the notches and the mitre). The cross-section tessellation rule in "Seam hygiene"
    now means the trough profile points, which must match at every port. A real round interior may come back as a close-up
    level of detail tier that shares the trough's cross-section at the port, or never.
  - **Level of detail idea, discussed:** far = flat shapes with no depth, mid = the trough, close = real round geometry.
    All tiers must share the same cross-section at the cube edge to avoid seams.
- **Shared radius (call):** every gutter and tube end uses the same cross-section at its port, so adjacent blocks'
  channels line up. Tube radius may be smaller than gutter radius if it looks better; both must match their
  neighbour's.
- **Convex corner piece:** a sphere of the gutter radius centred on the edge midpoint.
- **Concave carve (decided that it is carved through; method is a call):** the corner block G, diagonally across
  the edge from the air cell, carves **one octant of the same sphere** centred at the crease point. Its
  cross-sections equal both channel profiles exactly, so the join is seamless, and it adds nothing inside the
  floor and wall blocks (it already lies within their grooves). G has no gutters itself; its combined mask gets
  a derived "carve this edge" bit when the floor neighbour and wall neighbour both have arms to that edge and the
  diagonal cell is air.
- **Seam hygiene:** identical tessellation (segment count and vertex positions) from the same
  `generateChannelCrossSection` at every port, in every block, and analytic cylinder normals so shading does not break at block boundaries.
- **Combined mask size:** 6 tube + 24 arm + 12 edge-carve bits = **42 bits**, so a 64-bit or two-integer cache
  key.
- **Updates:** placing, removing or editing a block recomputes the 6 face neighbours and 12 edge-diagonal
  neighbours (18 blocks).
- **Levels of detail (optional):** a dark disc or decal for tube openings at distance. A raymarched
  signed-distance-field shader on a plain cube is possible but not recommended as the foundation: silhouette,
  shadows and cost problems, and it does not remove the data work.
- **Smooth-union (later, optional):** a signed-distance-field mesh of each block would give rounded junctions
  everywhere, at the cost of seam care.

## 7. Storage (call)

Chunks (16 cubed or 32 cubed) of typed arrays of block ids, a palette per chunk, run-length encoding for saves,
chunk meshing in a web worker. Channel masks in a sparse map from block index to 30-bit base mask.

## 8. Gameplay logic (call)

Derive a **graph** from the combined masks: nodes for block cores, face-centre ports and edge-midpoint ports;
edges for tube arms and gutter arms and for the links in section 5. Resource transport and player traversal run
on this graph, never on rendered geometry. Because resources can go uphill, flow is a rule-driven transport
network (pumps, pressure, demand, whatever the game decides), not height-based physics.

## 8b. Traversal and camera (decided by the user)

- **Outside, along gutters:** the player holds a magnetic sci-fi object that attaches to the gutters. The object
  moves along the gutter and the player, holding it, moves with it. The camera simply follows the player, much
  like ordinary walking.
- **Inside, through tubes:** the player magically shrinks into a shadow that travels inside the tube. The real
  player model is hidden (it would be underground). A **silhouette** representing the player is drawn
  **on top of everything, always visible**. The camera becomes third-person (if it was not already), zooms out,
  defaults to an angle looking down from above, and the player can rotate it.
- **Calls:**
  - The path followed is the graph from section 8 (a rail along the channel centreline), not collision against
    the carved geometry.
  - The outside-to-inside switch happens at a tube opening (a face-centre port). A tube opening can exist with
    **no gutter arms on that face at all** (decided by the user); with a gutter the magnetic object can glide
    straight into it. **Decided by the user:** at a gutterless opening, the same button that uses the magnetic
    object simply enters the tube.
  - **Junctions (decided by the user):** inside a tube the player comes to a natural stop at the block's core, and
    arrows or button icons appear showing which button to press for each available direction.
  - The silhouette is drawn in its own pass without depth testing. Tube interiors do not need close-up quality
    because the camera is zoomed out.
  - The camera looks down through solid blocks, so the route has to stay readable. **Decided by the user:**
    tubes near the player are shown as an **outline or silhouette, always drawn on top**, like the player's own
    silhouette. Cutting away or ghosting blocks is no longer needed for this. How far "nearby" reaches, and
    whether it follows the player or the camera, is left to the builder.

## 8b2. Walking on the blocks: collision (call, discussed with the user)

A character walking on top of the blocks collides with **plain unit cubes**, never with the carved mesh.

- Collision reads the voxel grid (`world.isSolid(x, y, z)`): a solid cell is a full cube. Every top face is then a flat
  plane, however deep the gutter in it is, and the character walks straight over gutters, ramps and notches.
- The render mesh (`generateBlockGeometry`, the troughs, the ramp pockets) is cosmetic as far as physics goes, so
  changing `gutterRadius`, `rampSegments` or the trough profile never changes how the world feels to walk on.
- Visual consequence: the character floats up to one gutter radius (0.1) above a gutter floor. That is the size of the groove,
  so it should read as walking over it; feet or a shadow can be adjusted if it does not.
- Anything that does use the gutters (resources, the magnetic object of section 8b) reads the channel graph of section 8,
  not collision. The two stay separate.
- Not built yet: the project has no character or physics.

## 8c. Multiplayer (call; the user was open to it)

**Host-authoritative:** one player holds the world and the others send their edits to that player, who validates,
applies and broadcasts them. This is easier than every player keeping their own copy because there is no
conflict resolution, and it matches the host/client roles in the project's existing PeerJS notes.

- Sync only base data: block ids and 30-bit channel masks. Each client derives combined masks, the graph and
  meshes locally and deterministically.
- Resource state and traversal positions are simulated on the host and sent as snapshots (details left to the
  builder).
- Cost: if the host leaves the session ends unless host migration is built, and edits feel delayed unless
  clients apply them optimistically.

## 8d. Materials (variety decided, specifics not important yet)

Blocks come in many types: dirt, gravel, stone, grass-top-with-dirt-bottom and more. **Call:** block type is a
per-instance or per-vertex attribute that selects a texture-atlas tile per face direction. Cached channel meshes
are keyed by the combined mask only. Cut surfaces use a per-type channel tile or tint, with texture coordinates
computed from world position so they match across seams.

## 8e. Level of detail (direction decided by the user)

Drastic level of detail with distance is welcome: far away, channels need not be drawn at all, and a plain cube or
an indistinct shape is fine. Billboards (flat textured quads facing the camera) are encouraged. The one hard
requirement: **the blocks closest to the player on a mobile PWA are fully rendered.**

**Call, as tiers:** near = full carved meshes; mid = plain cube plus a simple opening decal or reduced
tessellation; far = plain cubes merged per chunk with no channels; very far = billboard impostors. Distances and
the number of tiers are left to the builder. The gameplay graph is independent of how anything is drawn.

## 9. Three.js versus Godot

Not decided by this feature. Godot has no built-in voxel support either; the common option is a C++ module,
and a web export of a custom module needs a custom build. The project already has a browser PWA with WebRTC
multiplayer. Stay in Three.js unless a physics engine, editor, or non-web targets become hard requirements.

## 10. Approaches considered

1. **Generated real geometry, built procedurally by swept rings, cached by mask (chosen).** Real silhouettes and
   shadows, simple shaders, one generator to write. Seams match by construction because every block uses the same
   `generateChannelCrossSection`. Chosen over boolean CSG (mesh booleans do not guarantee matching seam vertices, can
   leave sliver triangles where cuts lie exactly on face planes, need extra dependencies, and need normal repair)
   and over a displaced-grid variant (approximates the groove rim and needs edge skirts). The first fixed example
   is built with this generator, so nothing has to be replaced later.
2. **Signed-distance-field mesh per block.** Smoothest junctions, more seam work. Kept as a later polish.
3. **Raymarched shader on a plain cube.** Tiny geometry but poor silhouettes and shadows, expensive, and the
   gameplay data model is still needed. Not recommended as the foundation.
4. **Texture or normal-map trick.** Only as a distance fallback.
5. **Hand-authored variants.** Rejected: the combinations number in the tens of millions.

**Added 2026-12-04, approach 1b: cutouts plus troughs (chosen for gutters, replaces the swept rings there).** Faces
are polygon differences, the gutter interior is a walled and sloped flat-floored trough. Exact openings for any
combination of arms, closed meshes, small triangle counts, and corners where troughs meet are a plain miter. The cost
is a gutter interior that is a rough polygon profile and not round. Considered along the way: a dark flat inset
that fakes depth (no real depth, so rejected for close range), and a depth-map fallback for far distances (kept as an idea).

## 11. Open questions

- Host migration, if the host leaves.
- Exact draw distance in blocks and the mobile frame-rate target (only "nearest blocks fully rendered on mobile"
  is fixed).
- Which resources exist and how rules direct flow (explicitly out of scope for this document).

## 11b. Calls added after an independent read (change freely)

- **Full cubes only (call):** every block is a full opaque cube for now. Slopes, half-blocks or transparent blocks
  would change the covered-face and concave rules and the 18-neighbour update radius.
- **Carve bits are independent of the block's own gutters (call):** the corner block G keeps its edge-carve bit
  even if all its own faces are covered or have no arms. The "covered face ignores gutters" rule applies to
  arm bits only, never to carve bits. A single edge line is exactly one of flush, convex, concave, saddle or empty,
  so convex and concave candidates cannot both apply to it.
- **Pumps, valves and sources (call):** these are separate block types or entities, not extra bits in the
  channel mask. The mask only describes channel shape.
- **Generator (decided):** the mesh generator is written procedurally with the single shared
  `generateChannelCrossSection` function, so adjacent blocks get identical vertices at shared ports. Boolean CSG is not
  used as a foundation because it does not guarantee matching vertices. First-seen masks are generated in a worker, with a placeholder cube
  shown for a frame or two.
- **Materials (call):** see section 8d. The cache key stays the 42-bit combined mask. If per-block-type meshes are
  ever needed, the block type joins the key.
- **Collision (call):** if the player ever moves physically through channels, build a separate analytic collider
  from the same mask; never raycast rendered geometry.

## 12. Left to the builder

Chunk size, the exact radius ratios, instancing versus chunk-merged
meshing, canonical-rotation implementation, worker architecture, save format, and the traversal and camera
design once the open questions above are answered.
