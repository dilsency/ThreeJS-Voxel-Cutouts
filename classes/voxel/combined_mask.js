import {FACE_NORMALS} from "./cube_topology.js";
import {getArmBitIndex, getMaskWithBit} from "./mask.js";

// the block's base mask, combined with what its surroundings change : what is drawn, and what the channel graph reads
// returns 0n for air
// rules so far :
//   a covered face : when the neighbour in a face's direction is solid, that face's arms are left out, so nothing is cut out of it and nothing is drawn there
//   (this goes for every block on both sides of the touching faces, whether the neighbour has arms on that face or not)
//   the tube bits are copied unchanged
// not yet : the edge-carve bits (plan Task 5)
// the base mask itself is never modified, so removing the covering block brings the arms back
export function computeCombinedMask(world, x, y, z)
{
    if(!world.isSolid(x, y, z)){return 0n;}

    let mask = world.getBaseMask(x, y, z);
    for(let face = 0; face < 6; face++)
    {
        const [dx, dy, dz] = FACE_NORMALS[face];
        if(!world.isSolid(x + dx, y + dy, z + dz)){continue;}

        for(let arm = 0; arm < 4; arm++)
        {
            mask = getMaskWithBit(mask, getArmBitIndex(face, arm), false);
        }
    }
    return mask;

    // the stub lines below are now unreachable
    console.error("[voxel-cutouts] not implemented: computeCombinedMask");
    return 0n;
}
