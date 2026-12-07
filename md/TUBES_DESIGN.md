# Tubes: short design (2026-12-07)

Status: built (2026-12-07): straight cylinder entrance (also cut into troughs where arms share the face), depth shading to black, two radius sliders, panel, Y key. Background: `VOXEL_CHANNEL_BLOCKS_DESIGN.md`, "Type B, tube".

## Intent

A tube is an enclosed channel from a face's centre to the block's core. What the player must see is the **entrance on
the block's face**: it has to be evident that there is a tube there (said by the user). The camera never follows the
player into a tube, so nothing inside is ever inspected. **Simplify as much as is feasible** (said by the user).

## Goals

- Any subset of the 6 tube bits (bits 0-5, bit = face) makes a closed mesh, with every rotation (the bits already rotate).
- A tube entrance is evident on the face: a funnel with a dark-looking hole, like the gutters' pit but bigger and deeper.
- Gutter arms on a tube face run into the entrance, with no special cases.
- The cache and the canonical key need no change (the tube bits are in the mask already).

## Non-goals

- A modelled inside: no core room, no junctions, no smooth round pipes. The tube bits keep their meaning for the
  channel graph (they join at the core there); the mesh does not draw that.
- Joining neighbouring blocks' tubes visually (a covered face is hidden, so the two entrances simply meet).
- The channel graph (a separate task).
- A second material for the inside (it uses the gutter material for now).

## Approaches

1. **Funnel entrance with a short blind shaft (chosen).** Each tube is its own funnel plus a shaft that ends in a flat
   cap. The tubes of one block never touch each other, so any subset works with no extra geometry.
2. Funnel plus shaft into a boxy core room (this design's first version). Rejected after the user's clarification:
   the room is never seen, and it adds the junction geometry for nothing.
3. Smooth cylinders into a spherical core. Rejected: the same reason, and the most work.

## Design

For each tube bit, `generateShellGeometry` adds two things. The sizes are the builder's to tune.

1. **Entrance (funnel).** On the tube's face the pit disc is replaced by a regular polygon of `tubeRadius` (the gutter radius times the option `tubeRadiusFactor`, 1 by default,
   `segments * 2` corners, the same cut as the pit). The existing trough builder gives it the vertical wall, the slope and
   a flat floor, and gutter arms on that face merge into it as they already do with the pit.
2. **Blind shaft.** The flat floor gets a hole: a polygon of `shaftRadius`, smaller than the flat floor so a ring of floor
   is left (`shaftRadius = 0.6 * tubeRadius`, clamped to stay inside the flat floor when `troughInsetFraction` is large).
   A prism of that polygon goes straight down along the face's axis for `shaftDepth` (about 0.15, so its cap stays
   well short of the middle and the shafts of two faces never meet), ending in a flat cap. Walls and cap face into the shaft.

The inside is the gutter group (material 1). Covered faces still get the funnel (the neighbour hides it).

Other changes:
- `getTubeBitIndex(face)` becomes real (returns `face`).
- `getRandomBaseMask` gets an optional `tubeChance` (default 0, so nothing changes for existing callers), and a key
  (for example `Y`) in `main.js` randomizes the tube bits, so they can be looked at.
- `roundRadius` is kept clear of a tube face's funnel the same way it is kept clear of the arms.
- Settings panel: a "Tubes" folder with `tubeRadiusFactor` (1 to 4, a multiple of the gutter radius, kept for testing) and `shaftDepth` sliders (built 2026-12-07).

## Left to the builder

Exact `shaftRadius` and `shaftDepth`, how many corners the shaft has, and whether the floor with its hole is triangulated
with `ShapeUtils` (as the floors already are) or by hand.

## How to check

- Closed mesh (every edge used twice) for all 64 tube subsets, alone and together with arms, carves and rounded edges.
- Unit normals, bounding box in the unit cube, and the 24 rotations of a tube mask give the same canonical key.
- Look at it in the browser: the entrance on the face, arms running into it, and the shaft seen from an angle.

## My calls (not yours, check them)

- The shaft starts at the floor of the funnel, not at the face, so the entrance has the same look as the pit.
- The inside is the gutter material.
- The tube radius is the gutter radius by default, with a multiplier in the panel for testing (changed 2026-12-07 on the user's say: the main design says gutters and tubes share one radius ; the first draft took 0.25 from the old plan defaults). The funnel has the same profile as the gutters.
- The shaft is blind and short: it does not reach the core, because nothing draws the core.
