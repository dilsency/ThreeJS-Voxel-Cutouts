import {computeCombinedMask} from "./combined_mask.js";
import {computeRoundedEdges} from "./rounded_edges.js";
import {canonicalize, combineShape} from "./rotations.js";

// what to draw for a chunk, as data : one entry per solid block, with the canonical key of its shape (its combined mask and its effective rounded edges, see combineShape) and the rotation that restores the shape
// air is omitted ; a block with no channels and no rounded edge has key 0n, rotation 0
export function planChunkInstances(world, cx, cy, cz)
{
    const entries = [];
    world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) =>
    {
        const edgeBits = computeRoundedEdges(world, x, y, z).reduce((bits, edge) => bits | (1 << edge), 0);
        const shape = combineShape(computeCombinedMask(world, x, y, z), edgeBits);
        if(shape === 0n)
        {
            entries.push({x, y, z, key: 0n, rotation: 0});
            return;
        }
        const {key, rotation} = canonicalize(shape);
        entries.push({x, y, z, key, rotation});
    });
    return entries;
}
