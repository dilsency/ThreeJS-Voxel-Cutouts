import {FACE_NORMALS, EDGES, getArmIndexFor} from "./cube_topology.js";
import {getArmBitIndex, getCarveBitIndex, getMaskWithBit} from "./mask.js";

// rounded edges : a block variant can ask for some of the cube's 12 edges to be rounded
// the request is stored per block as a number, bit e set for the edge EDGES[e] (see World.getRoundedEdges)
// what is drawn is the effective set, which a solid neighbour can reduce (see computeRoundedEdges)

// the edge indices of a stored request, ascending
export function getRoundedEdgeList(edgeBits)
{
    const edges = [];
    for(let edge = 0; edge < EDGES.length; edge++)
    {
        if((edgeBits >> edge) & 1){edges.push(edge);}
    }
    return edges;
}

// the edges that are really rounded : the block's requested edges, except the ones where a solid neighbour touches one of the edge's two faces
// the rounding would leave a groove against that neighbour's flat face, so it is undone ; the stored request is not changed, so removing the neighbour brings the rounding back
// a block that only touches along the edge line (the diagonal cell) does not undo it
// returns edge indices, ascending
export function computeRoundedEdges(world, x, y, z)
{
    if(!world.isSolid(x, y, z)){return [];}
    return getRoundedEdgeList(world.getRoundedEdges(x, y, z)).filter((edge) =>
    {
        return EDGES[edge].every((face) =>
        {
            const [dx, dy, dz] = FACE_NORMALS[face];
            return !world.isSolid(x + dx, y + dy, z + dz);
        });
    });
}

// the mask without what runs into a rounded edge : the arm on each of the edge's two faces that leads toward the other face (it would exit through the edge), and the carve bit of the edge
// every other arm is kept
export function getMaskWithoutRoundedEdgeBits(mask, roundedEdges)
{
    for(const edge of roundedEdges)
    {
        const [faceA, faceB] = EDGES[edge];
        mask = getMaskWithBit(mask, getArmBitIndex(faceA, getArmIndexFor(faceA, faceB)), false);
        mask = getMaskWithBit(mask, getArmBitIndex(faceB, getArmIndexFor(faceB, faceA)), false);
        mask = getMaskWithBit(mask, getCarveBitIndex(edge), false);
    }
    return mask;
}
