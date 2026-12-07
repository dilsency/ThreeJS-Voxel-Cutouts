import {FACE_NORMALS, EDGES, getArmIndexFor} from "./cube_topology.js";
import {getArmBitIndex, getCarveBitIndex, getMaskWithBit, hasBit} from "./mask.js";
import {classifyEdgeCells} from "./edge_classification.js";
import {computeRoundedEdges, getMaskWithoutRoundedEdgeBits} from "./rounded_edges.js";

// the block's base mask, combined with what its surroundings change : what is drawn, and what the channel graph reads
// returns 0n for air
// rules so far :
//   a covered face : when the neighbour in a face's direction is solid, that face's arms are left out, so nothing is cut out of it and nothing is drawn there
//   (this goes for every block on both sides of the touching faces, whether the neighbour has arms on that face or not)
//   the tube bits are copied unchanged
//   a rounded edge : the arms that run into one of the block's rounded edges, and the carve bit of that edge, are left out (see computeRoundedEdges for which edges are rounded)
//   a concave carve : the corner block of an inside corner gets the carve bit of that edge, when the floor and the wall both have an arm toward it (see below)
//   a convex lip : an outside edge (no solid block beside it, in front of it or diagonal to it) where both faces have an arm toward it gets the carve bit of that edge, which rounds the bend where the two troughs meet (see below)
//   a saddle : a block that touches another only along an edge, with air in the two cells between them, leaves out the arms that exit through that edge, since the notch would open onto a line that something touches but cannot connect to (see below)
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

    // the concave carve : for each edge of this block, with faces f and g
    // the four cells around the edge line are this block, the neighbour along f, the diagonal cell and the neighbour along g
    // when three are solid (this block, and both neighbours) and the diagonal is air, the floor and the wall meet in an inside corner
    // the carve bit is set when the two neighbours both have an arm toward the edge : the one along f on its face g pointing back along f, the one along g on its face f pointing back along g
    // this block's own arms are irrelevant, and the neighbours' arms are read from their base masks (their faces toward the air cell are never covered)
    for(let edge = 0; edge < EDGES.length; edge++)
    {
        const [faceF, faceG] = EDGES[edge];
        const [fx, fy, fz] = FACE_NORMALS[faceF];
        const [gx, gy, gz] = FACE_NORMALS[faceG];
        const cells = [
            true,
            world.isSolid(x + fx, y + fy, z + fz),
            world.isSolid(x + fx + gx, y + fy + gy, z + fz + gz),
            world.isSolid(x + gx, y + gy, z + gz)
        ];
        if(classifyEdgeCells(cells) !== "concave" || cells[2]){continue;}

        // faces pair up as 0 and 1, 2 and 3, 4 and 5, so face ^ 1 is the opposite face
        const armAlongF = getArmBitIndex(faceG, getArmIndexFor(faceG, faceF ^ 1));
        const armAlongG = getArmBitIndex(faceF, getArmIndexFor(faceF, faceG ^ 1));
        if(hasBit(world.getBaseMask(x + fx, y + fy, z + fz), armAlongF) && hasBit(world.getBaseMask(x + gx, y + gy, z + gz), armAlongG))
        {
            mask = getMaskWithBit(mask, getCarveBitIndex(edge), true);
        }
    }

    // the convex lip : for each edge of this block whose three other cells are air, when the face f has an arm toward g and the face g has an arm toward f (after the covered faces were left out)
    // the troughs of the two arms meet at the edge, and the carve bit asks the generator to round the bend
    for(let edge = 0; edge < EDGES.length; edge++)
    {
        const [faceF, faceG] = EDGES[edge];
        const [fx, fy, fz] = FACE_NORMALS[faceF];
        const [gx, gy, gz] = FACE_NORMALS[faceG];
        const cells = [
            true,
            world.isSolid(x + fx, y + fy, z + fz),
            world.isSolid(x + fx + gx, y + fy + gy, z + fz + gz),
            world.isSolid(x + gx, y + gy, z + gz)
        ];
        if(classifyEdgeCells(cells) !== "convex"){continue;}

        if(hasBit(mask, getArmBitIndex(faceF, getArmIndexFor(faceF, faceG))) && hasBit(mask, getArmBitIndex(faceG, getArmIndexFor(faceG, faceF))))
        {
            mask = getMaskWithBit(mask, getCarveBitIndex(edge), true);
        }
    }

    // the saddle : for each edge of this block whose diagonal cell is solid and whose two other cells are air, the blocks touch only along the edge line
    // the arms that exit through that edge are left out (the same two arms a rounded edge leaves out), whatever the diagonal block has : a notch there opens a see-through gap along the line, and nothing can connect across it
    // an edge with no solid block diagonal to it is a free edge, and its arms stay
    for(let edge = 0; edge < EDGES.length; edge++)
    {
        const [faceF, faceG] = EDGES[edge];
        const [fx, fy, fz] = FACE_NORMALS[faceF];
        const [gx, gy, gz] = FACE_NORMALS[faceG];
        const cells = [
            true,
            world.isSolid(x + fx, y + fy, z + fz),
            world.isSolid(x + fx + gx, y + fy + gy, z + fz + gz),
            world.isSolid(x + gx, y + gy, z + gz)
        ];
        if(classifyEdgeCells(cells) !== "saddle"){continue;}

        // this block's arms through the edge : on face f toward g, and on face g toward f
        mask = getMaskWithBit(mask, getArmBitIndex(faceF, getArmIndexFor(faceF, faceG)), false);
        mask = getMaskWithBit(mask, getArmBitIndex(faceG, getArmIndexFor(faceG, faceF)), false);
    }

    return getMaskWithoutRoundedEdgeBits(mask, computeRoundedEdges(world, x, y, z));

    // the stub lines below are now unreachable
    console.error("[voxel-cutouts] not implemented: computeCombinedMask");
    return 0n;
}
