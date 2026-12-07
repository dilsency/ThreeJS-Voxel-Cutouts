import {describe, it, expect} from "vitest";
import {World} from "../../classes/voxel/world.js";
import {computeCombinedMask} from "../../classes/voxel/combined_mask.js";
import {getArmBitIndex, getMaskWithBit, hasBit, getCarveBitIndex} from "../../classes/voxel/mask.js";
import {FACE_NORMALS, EDGES, getEdgeIndex, getArmIndexFor} from "../../classes/voxel/cube_topology.js";

// faces : 0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z
const maskWithArms = (arms) => arms.reduce((mask, [face, arm]) => getMaskWithBit(mask, getArmBitIndex(face, arm), true), 0n);
const hasArmsOnFace = (mask, face) => [0, 1, 2, 3].some((arm) => hasBit(mask, getArmBitIndex(face, arm)));

describe("computeCombinedMask, covered faces", () =>
{
    it("is 0n for air, even when a base mask was never set", () =>
    {
        const world = new World();
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(0n);
    });

    it("is the base mask when every neighbour is air", () =>
    {
        const world = new World();
        const mask = maskWithArms([[4, 0], [4, 1], [2, 3]]);
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, mask);
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(mask);
    });

    it("leaves out the arms on a face whose neighbour is solid, and keeps the arms on the other faces", () =>
    {
        const world = new World();
        // arms on the +X face (0) and on the +Z face (4)
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, maskWithArms([[0, 2], [0, 3], [4, 0], [4, 1]]));
        world.setBlock(1, 0, 0, 1);

        const combined = computeCombinedMask(world, 0, 0, 0);
        expect(hasArmsOnFace(combined, 0)).toBe(false);
        expect(combined).toBe(maskWithArms([[4, 0], [4, 1]]));
    });

    it("leaves out the arms on both sides when two blocks have arms on the face they share", () =>
    {
        const world = new World();
        // block A at the origin has arms on its +X face, block B to its right has arms on its -X face
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, maskWithArms([[0, 2]]));
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, maskWithArms([[1, 3]]));

        expect(computeCombinedMask(world, 0, 0, 0)).toBe(0n);
        expect(computeCombinedMask(world, 1, 0, 0)).toBe(0n);
    });

    it("also leaves out the arms when only one of the two blocks has arms on the shared face", () =>
    {
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, maskWithArms([[2, 0]]));
        world.setBlock(0, 1, 0, 1);

        expect(computeCombinedMask(world, 0, 0, 0)).toBe(0n);
    });

    it("brings the arms back when the covering block is removed, and never changes the base mask", () =>
    {
        const world = new World();
        const mask = maskWithArms([[2, 0], [2, 1], [4, 0]]);
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, mask);
        world.setBlock(0, 1, 0, 1);

        expect(computeCombinedMask(world, 0, 0, 0)).toBe(maskWithArms([[4, 0]]));
        expect(world.getBaseMask(0, 0, 0)).toBe(mask);

        world.setBlock(0, 1, 0, 0);
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(mask);
        expect(world.getBaseMask(0, 0, 0)).toBe(mask);
    });

    it("is not covered by a block that only touches along an edge or a corner", () =>
    {
        const world = new World();
        // none of these arms exits through the edge toward the block at (1, 1, 0)
        const mask = maskWithArms([[0, 1], [2, 1], [4, 1]]);
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, mask);
        world.setBlock(1, 1, 0, 1);
        world.setBlock(1, 1, 1, 1);
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(mask);
    });

    it("covers each of the six faces from the right side", () =>
    {
        const directions = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
        for(let face = 0; face < 6; face++)
        {
            const world = new World();
            const mask = maskWithArms([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0]]);
            world.setBlock(0, 0, 0, 1);
            world.setBaseMask(0, 0, 0, mask);
            world.setBlock(...directions[face], 1);

            const combined = computeCombinedMask(world, 0, 0, 0);
            for(let other = 0; other < 6; other++)
            {
                expect(hasArmsOnFace(combined, other)).toBe(other !== face);
            }
        }
    });

    it("works across a chunk boundary and at negative coordinates", () =>
    {
        const world = new World();
        // x = 15 and x = 16 are in different chunks, so are x = -1 and x = 0
        world.setBlock(15, 0, 0, 1);
        world.setBaseMask(15, 0, 0, maskWithArms([[0, 0], [4, 0]]));
        world.setBlock(16, 0, 0, 1);
        expect(computeCombinedMask(world, 15, 0, 0)).toBe(maskWithArms([[4, 0]]));

        world.setBlock(-1, -1, -1, 1);
        world.setBaseMask(-1, -1, -1, maskWithArms([[0, 0], [4, 0]]));
        world.setBlock(0, -1, -1, 1);
        expect(computeCombinedMask(world, -1, -1, -1)).toBe(maskWithArms([[4, 0]]));
    });

    it("copies the tube bits unchanged", () =>
    {
        const world = new World();
        // a tube bit on every face (bits 0 to 5) next to solid neighbours on every side
        const tubes = (1n << 6n) - 1n;
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, tubes | maskWithArms([[0, 0]]));
        for(const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
        {
            world.setBlock(dx, dy, dz, 1);
        }
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(tubes);
    });
});

describe("computeCombinedMask, concave carve bit", () =>
{
    // the corner block G at (0, 0, 1) ; the floor block X at (0, 0, 0) below it along Z, the wall block F at (0, 1, 1) above it along Y ; the cell (0, 1, 0) is air
    // the edge line between the four cells is the one G has between its +Y face (2) and its -Z face (5)
    const carveBit = getCarveBitIndex(getEdgeIndex(2, 5));

    function createCorner()
    {
        const world = new World();
        world.setBlock(0, 0, 1, 1);
        // floor X : an arm on its +Y face (2) pointing +Z, which is face 4
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, maskWithArms([[2, getArmIndexFor(2, 4)]]));
        // wall F : an arm on its -Z face (5) pointing -Y, which is face 3
        world.setBlock(0, 1, 1, 1);
        world.setBaseMask(0, 1, 1, maskWithArms([[5, getArmIndexFor(5, 3)]]));
        return world;
    }

    it("is set on the corner block when the floor and the wall both have an arm toward the edge and the diagonal cell is air", () =>
    {
        const world = createCorner();
        const combined = computeCombinedMask(world, 0, 0, 1);
        expect(hasBit(combined, carveBit)).toBe(true);
        // the corner block has no gutters of its own
        expect(combined >> 6n << 6n).toBe(1n << BigInt(carveBit));
    });

    it("is not set when the wall block has lost its arm", () =>
    {
        const world = createCorner();
        world.setBaseMask(0, 1, 1, 0n);
        expect(hasBit(computeCombinedMask(world, 0, 0, 1), carveBit)).toBe(false);
    });

    it("is not set when the floor block has lost its arm", () =>
    {
        const world = createCorner();
        world.setBaseMask(0, 0, 0, 0n);
        expect(hasBit(computeCombinedMask(world, 0, 0, 1), carveBit)).toBe(false);
    });

    it("is not set when the diagonal cell is solid, which makes it flat", () =>
    {
        const world = createCorner();
        world.setBlock(0, 1, 0, 1);
        expect(hasBit(computeCombinedMask(world, 0, 0, 1), carveBit)).toBe(false);
    });

    it("is not set on the base mask, only on the combined one", () =>
    {
        const world = createCorner();
        expect(world.getBaseMask(0, 0, 1)).toBe(0n);
        computeCombinedMask(world, 0, 0, 1);
        expect(world.getBaseMask(0, 0, 1)).toBe(0n);
    });

    it("is not set for two blocks that only touch along an edge (a saddle), each with arms toward it", () =>
    {
        const world = new World();
        // A at the origin and B at (0, 1, 1) share only the edge line along X
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, maskWithArms([[2, getArmIndexFor(2, 4)], [4, getArmIndexFor(4, 2)]]));
        world.setBlock(0, 1, 1, 1);
        world.setBaseMask(0, 1, 1, maskWithArms([[3, getArmIndexFor(3, 5)], [5, getArmIndexFor(5, 3)]]));
        for(const [x, y, z] of [[0, 0, 0], [0, 1, 1]])
        {
            const combined = computeCombinedMask(world, x, y, z);
            for(let edge = 0; edge < 12; edge++)
            {
                expect(hasBit(combined, getCarveBitIndex(edge))).toBe(false);
            }
        }
    });

    it("is found on the right edge of the corner block for every orientation of the corner", () =>
    {
        // three solid cells around an edge line : the corner block, a block along face f and a block along face g, the diagonal cell air
        for(let faceF = 0; faceF < 6; faceF++)
        {
            for(let faceG = 0; faceG < 6; faceG++)
            {
                if(Math.floor(faceF / 2) === Math.floor(faceG / 2)){continue;}
                const [fx, fy, fz] = FACE_NORMALS[faceF];
                const [gx, gy, gz] = FACE_NORMALS[faceG];
                const world = new World();
                world.setBlock(0, 0, 0, 1);
                world.setBlock(fx, fy, fz, 1);
                world.setBlock(gx, gy, gz, 1);
                // the block along f has an arm on its face g pointing -f, the block along g an arm on its face f pointing -g
                world.setBaseMask(fx, fy, fz, maskWithArms([[faceG, getArmIndexFor(faceG, faceF ^ 1)]]));
                world.setBaseMask(gx, gy, gz, maskWithArms([[faceF, getArmIndexFor(faceF, faceG ^ 1)]]));

                const combined = computeCombinedMask(world, 0, 0, 0);
                for(let edge = 0; edge < 12; edge++)
                {
                    expect(hasBit(combined, getCarveBitIndex(edge))).toBe(edge === getEdgeIndex(faceF, faceG));
                }
            }
        }
    });
});

describe("computeCombinedMask, saddle", () =>
{
    // two blocks that touch only along an edge : this block at the origin and the diagonal one at the other side of the edge between faces f and g
    // the arm on face a toward face b exits through the edge between them
    const armToward = (face, target) => [face, getArmIndexFor(face, target)];
    const hasArm = (mask, [face, arm]) => hasBit(mask, getArmBitIndex(face, arm));
    const placePair = (faceF, faceG, ownArms, diagonalArms) =>
    {
        const world = new World();
        const diagonal = [0, 1, 2].map((axis) => FACE_NORMALS[faceF][axis] + FACE_NORMALS[faceG][axis]);
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, maskWithArms(ownArms));
        world.setBlock(...diagonal, 1);
        world.setBaseMask(...diagonal, maskWithArms(diagonalArms));
        return {world, diagonal};
    };
    // the edge between the +X face (0) and the +Y face (2), with the diagonal block at (1, 1, 0)
    const ownLip = [armToward(2, 0), armToward(0, 2)];
    const diagonalDown = [armToward(1, 3)];

    it("leaves out the arms through the shared edge on both blocks when both have one", () =>
    {
        const {world, diagonal} = placePair(0, 2, ownLip, diagonalDown);
        const own = computeCombinedMask(world, 0, 0, 0);
        const other = computeCombinedMask(world, ...diagonal);
        for(const arm of ownLip){expect(hasArm(own, arm)).toBe(false);}
        for(const arm of diagonalDown){expect(hasArm(other, arm)).toBe(false);}
    });

    it("leaves out the arms even when the diagonal block has no arm through the edge", () =>
    {
        const {world} = placePair(0, 2, ownLip, []);
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(0n);
    });

    it("leaves out the arms even when the diagonal block is plain or has arms elsewhere", () =>
    {
        const elsewhere = [armToward(1, 5), armToward(5, 1)];
        const {world, diagonal} = placePair(0, 2, ownLip, elsewhere);
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(0n);
        // its own edge between those two faces is a free edge, so the arms there get the lip's carve bit
        expect(computeCombinedMask(world, ...diagonal)).toBe(getMaskWithBit(maskWithArms(elsewhere), getCarveBitIndex(getEdgeIndex(1, 5)), true));
    });

    it("needs only one arm through the edge on each side", () =>
    {
        const {world, diagonal} = placePair(0, 2, [armToward(2, 0)], [armToward(3, 1)]);
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(0n);
        expect(computeCombinedMask(world, ...diagonal)).toBe(0n);
    });

    it("keeps the arms that do not exit through the shared edge", () =>
    {
        const kept = [armToward(4, 0), armToward(2, 4)];
        const {world, diagonal} = placePair(0, 2, [...ownLip, ...kept], [...diagonalDown, armToward(5, 1)]);
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(maskWithArms(kept));
        expect(computeCombinedMask(world, ...diagonal)).toBe(maskWithArms([armToward(5, 1)]));
    });

    it("does not apply when a solid block fills one of the two cells between them", () =>
    {
        // the block at (0, 1, 0) is above the first one : the arm on the +Y face is covered, but the one on the +X face is not
        const {world} = placePair(0, 2, ownLip, diagonalDown);
        world.setBlock(0, 1, 0, 1);
        expect(hasArm(computeCombinedMask(world, 0, 0, 0), armToward(0, 2))).toBe(true);
    });

    it("never changes the base masks, and brings the arms back when the diagonal block goes", () =>
    {
        const {world, diagonal} = placePair(0, 2, ownLip, diagonalDown);
        computeCombinedMask(world, 0, 0, 0);
        expect(world.getBaseMask(0, 0, 0)).toBe(maskWithArms(ownLip));
        world.setBlock(...diagonal, 0);
        // the edge is free again : the arms are back, and so is the lip's carve bit
        expect(computeCombinedMask(world, 0, 0, 0)).toBe(getMaskWithBit(maskWithArms(ownLip), getCarveBitIndex(getEdgeIndex(0, 2)), true));
    });

    it("works for each of the 12 edges", () =>
    {
        for(let edge = 0; edge < 12; edge++)
        {
            const [faceF, faceG] = EDGES[edge];
            // an arm on each side that exits through the shared edge : the diagonal block's faces are opposite to f and g
            const own = [armToward(faceF, faceG)];
            const other = [armToward(faceG ^ 1, faceF ^ 1)];
            const {world, diagonal} = placePair(faceF, faceG, own, other);
            expect(computeCombinedMask(world, 0, 0, 0)).toBe(0n);
            expect(computeCombinedMask(world, ...diagonal)).toBe(0n);
        }
    });
});

describe("computeCombinedMask, convex lip", () =>
{
    const armToward = (face, target) => [face, getArmIndexFor(face, target)];
    const carveOf = (faceA, faceB) => getCarveBitIndex(getEdgeIndex(faceA, faceB));
    const lone = (arms) =>
    {
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, maskWithArms(arms));
        return world;
    };

    it("sets the carve bit of an edge when both faces have an arm toward it and the surroundings are air", () =>
    {
        const arms = [armToward(0, 2), armToward(2, 0)];
        const mask = computeCombinedMask(lone(arms), 0, 0, 0);
        expect(hasBit(mask, carveOf(0, 2))).toBe(true);
        expect(mask).toBe(getMaskWithBit(maskWithArms(arms), carveOf(0, 2), true));
    });

    it("needs an arm on both faces", () =>
    {
        expect(hasBit(computeCombinedMask(lone([armToward(0, 2)]), 0, 0, 0), carveOf(0, 2))).toBe(false);
        expect(hasBit(computeCombinedMask(lone([armToward(2, 0)]), 0, 0, 0), carveOf(0, 2))).toBe(false);
        // an arm on each face, but not toward each other
        expect(hasBit(computeCombinedMask(lone([armToward(0, 4), armToward(2, 4)]), 0, 0, 0), carveOf(0, 2))).toBe(false);
    });

    it("does not apply when a block is beside the edge, in front of it or diagonal to it", () =>
    {
        for(const cell of [[1, 0, 0], [0, 1, 0], [1, 1, 0]])
        {
            const world = lone([armToward(0, 2), armToward(2, 0)]);
            world.setBlock(...cell, 1);
            expect(hasBit(computeCombinedMask(world, 0, 0, 0), carveOf(0, 2))).toBe(false);
        }
    });

    it("works for each of the 12 edges, and never changes the base mask", () =>
    {
        for(let edge = 0; edge < 12; edge++)
        {
            const [faceF, faceG] = EDGES[edge];
            const arms = [armToward(faceF, faceG), armToward(faceG, faceF)];
            const world = lone(arms);
            expect(hasBit(computeCombinedMask(world, 0, 0, 0), getCarveBitIndex(edge))).toBe(true);
            expect(world.getBaseMask(0, 0, 0)).toBe(maskWithArms(arms));
        }
    });
});
