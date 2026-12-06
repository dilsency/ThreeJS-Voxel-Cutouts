import {describe, it, expect} from "vitest";
import {World} from "../../classes/voxel/world.js";
import {EDGES, getArmIndexFor} from "../../classes/voxel/cube_topology.js";
import {getArmBitIndex, getCarveBitIndex, getMaskWithBit, hasBit} from "../../classes/voxel/mask.js";
import {computeCombinedMask} from "../../classes/voxel/combined_mask.js";
import {computeRoundedEdges, getMaskWithoutRoundedEdgeBits, getRoundedEdgeList} from "../../classes/voxel/rounded_edges.js";

// the upper x- edge : the -X face (1) and the +Y face (2)
const edge = EDGES.findIndex(([faceA, faceB]) => faceA === 1 && faceB === 2);

describe("World rounded edges", () =>
{
    it("stores and returns the requested edges, 0 when none", () =>
    {
        const world = new World();
        world.setBlock(3, 4, 5, 1);
        expect(world.getRoundedEdges(3, 4, 5)).toBe(0);
        expect(world.setRoundedEdges(3, 4, 5, 1 << edge)).toBe(true);
        expect(world.getRoundedEdges(3, 4, 5)).toBe(1 << edge);
        expect(world.setRoundedEdges(3, 4, 5, 0)).toBe(true);
        expect(world.getRoundedEdges(3, 4, 5)).toBe(0);
    });

    it("does nothing for air, and is cleared when the block becomes air", () =>
    {
        const world = new World();
        expect(world.setRoundedEdges(0, 0, 0, 1)).toBe(false);
        expect(world.getRoundedEdges(0, 0, 0)).toBe(0);
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, 1);
        world.setBlock(0, 0, 0, 0);
        world.setBlock(0, 0, 0, 1);
        expect(world.getRoundedEdges(0, 0, 0)).toBe(0);
    });

    it("works across chunk borders and for negative coordinates", () =>
    {
        const world = new World();
        for(const [x, y, z] of [[-1, 0, 0], [15, 15, 15], [16, -16, 0]])
        {
            world.setBlock(x, y, z, 1);
            world.setRoundedEdges(x, y, z, 5);
            expect(world.getRoundedEdges(x, y, z)).toBe(5);
        }
    });
});

describe("getRoundedEdgeList", () =>
{
    it("lists the set bits, ascending", () =>
    {
        expect(getRoundedEdgeList(0)).toEqual([]);
        expect(getRoundedEdgeList((1 << 3) | (1 << 0) | (1 << 11))).toEqual([0, 3, 11]);
    });
});

describe("computeRoundedEdges", () =>
{
    const makeWorld = () =>
    {
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, 1 << edge);
        return world;
    };

    it("is the requested edges when nothing touches the block", () =>
    {
        expect(computeRoundedEdges(makeWorld(), 0, 0, 0)).toEqual([edge]);
    });

    it("is empty for air", () =>
    {
        expect(computeRoundedEdges(new World(), 0, 0, 0)).toEqual([]);
    });

    it("undoes the rounding when a solid block is above or at the -X side, and brings it back when that block goes", () =>
    {
        for(const [x, y, z] of [[0, 1, 0], [-1, 0, 0]])
        {
            const world = makeWorld();
            world.setBlock(x, y, z, 1);
            expect(computeRoundedEdges(world, 0, 0, 0)).toEqual([]);
            expect(world.getRoundedEdges(0, 0, 0)).toBe(1 << edge);
            world.setBlock(x, y, z, 0);
            expect(computeRoundedEdges(world, 0, 0, 0)).toEqual([edge]);
        }
    });

    it("keeps the rounding for a block that only touches along the edge, or touches other faces", () =>
    {
        for(const [x, y, z] of [[-1, 1, 0], [1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
        {
            const world = makeWorld();
            world.setBlock(x, y, z, 1);
            expect(computeRoundedEdges(world, 0, 0, 0)).toEqual([edge]);
        }
    });

    it("undoes only the edges that are touched", () =>
    {
        const otherEdge = EDGES.findIndex(([faceA, faceB]) => faceA === 0 && faceB === 3);
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, (1 << edge) | (1 << otherEdge));
        world.setBlock(0, 1, 0, 1);
        expect(computeRoundedEdges(world, 0, 0, 0)).toEqual([otherEdge]);
    });
});

describe("getMaskWithoutRoundedEdgeBits", () =>
{
    it("leaves out the two arms toward the edge and its carve bit, and nothing else", () =>
    {
        const armIntoEdgeA = getArmBitIndex(1, getArmIndexFor(1, 2));
        const armIntoEdgeB = getArmBitIndex(2, getArmIndexFor(2, 1));
        const armAlong = getArmBitIndex(2, getArmIndexFor(2, 4));
        let mask = 0n;
        for(const bit of [armIntoEdgeA, armIntoEdgeB, armAlong, getCarveBitIndex(edge), getCarveBitIndex(edge === 0 ? 1 : 0)])
        {
            mask = getMaskWithBit(mask, bit, true);
        }
        const result = getMaskWithoutRoundedEdgeBits(mask, [edge]);
        expect(hasBit(result, armIntoEdgeA)).toBe(false);
        expect(hasBit(result, armIntoEdgeB)).toBe(false);
        expect(hasBit(result, getCarveBitIndex(edge))).toBe(false);
        expect(hasBit(result, armAlong)).toBe(true);
        expect(hasBit(result, getCarveBitIndex(edge === 0 ? 1 : 0))).toBe(true);
    });

    it("changes nothing with no rounded edges", () =>
    {
        expect(getMaskWithoutRoundedEdgeBits(12345n, [])).toBe(12345n);
    });
});

describe("computeCombinedMask with rounded edges", () =>
{
    it("leaves out the arms that run into a rounded edge, and brings them back when a neighbour undoes the rounding", () =>
    {
        const arm = getArmBitIndex(2, getArmIndexFor(2, 1));
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, getMaskWithBit(0n, arm, true));
        world.setRoundedEdges(0, 0, 0, 1 << edge);
        expect(hasBit(computeCombinedMask(world, 0, 0, 0), arm)).toBe(false);
        // the block at -X undoes the rounding, but it also covers the -X face, whose arms go ; this arm is on the +Y face, so it stays
        world.setBlock(-1, 0, 0, 1);
        expect(hasBit(computeCombinedMask(world, 0, 0, 0), arm)).toBe(true);
        // the base mask was never touched
        expect(hasBit(world.getBaseMask(0, 0, 0), arm)).toBe(true);
    });
});
