import {describe, it, expect} from "vitest";
import {World} from "../../classes/voxel/world.js";
import {computeCombinedMask} from "../../classes/voxel/combined_mask.js";
import {getArmBitIndex, getMaskWithBit, hasBit} from "../../classes/voxel/mask.js";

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
        const mask = maskWithArms([[0, 0], [2, 0], [4, 0]]);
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
