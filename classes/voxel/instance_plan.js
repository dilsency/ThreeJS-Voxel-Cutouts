import {computeCombinedMask} from "./combined_mask.js";
import {canonicalize} from "./rotations.js";

// what to draw for a chunk, as data : one entry per solid block, with the canonical key of its combined mask and the rotation that restores the mask
// air is omitted ; a block with combined mask 0n has key 0n, rotation 0
// the entries do not know about rounded edges : the renderer draws a block with an effective rounded edge as a mesh of its own (see ChunkRenderer)
export function planChunkInstances(world, cx, cy, cz)
{
    const entries = [];
    world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) =>
    {
        const mask = computeCombinedMask(world, x, y, z);
        if(mask === 0n)
        {
            entries.push({x, y, z, key: 0n, rotation: 0});
            return;
        }
        const {key, rotation} = canonicalize(mask);
        entries.push({x, y, z, key, rotation});
    });
    return entries;
}
