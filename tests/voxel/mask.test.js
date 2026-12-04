import {describe, it, expect} from "vitest";
import {getArmBitIndex, hasBit, getMaskWithBit, getRandomBaseMask} from "../../classes/voxel/mask.js";
import {createSeededRandom} from "./seeded_random.js";

describe("getArmBitIndex", () =>
{
    it("puts the arm bits at 6 + face * 4 + arm", () =>
    {
        expect(getArmBitIndex(0, 0)).toBe(6);
        expect(getArmBitIndex(5, 3)).toBe(29);
    });
});

describe("hasBit and getMaskWithBit", () =>
{
    it("sets a bit, reads it, and clears it again", () =>
    {
        const withBit = getMaskWithBit(0n, 7, true);
        expect(hasBit(withBit, 7)).toBe(true);
        expect(hasBit(withBit, 6)).toBe(false);
        expect(getMaskWithBit(withBit, 7, false)).toBe(0n);
    });

    it("keeps the other bits when setting or clearing one", () =>
    {
        const mask = getMaskWithBit(getMaskWithBit(0n, 7, true), 41, true);
        expect(hasBit(mask, 7)).toBe(true);
        expect(hasBit(mask, 41)).toBe(true);
        expect(hasBit(getMaskWithBit(mask, 7, false), 41)).toBe(true);
    });
});

describe("getRandomBaseMask", () =>
{
    const allArmBits = (1n << 24n) - 1n << 6n;

    it("sets no bit with a chance of 0, and every arm bit with a chance of 1", () =>
    {
        expect(getRandomBaseMask(0, createSeededRandom(1))).toBe(0n);
        expect(getRandomBaseMask(1, createSeededRandom(1))).toBe(allArmBits);
    });

    it("only ever sets arm bits : no tube bit, no carve bit", () =>
    {
        for(let seed = 0; seed < 200; seed++)
        {
            const mask = getRandomBaseMask(0.5, createSeededRandom(seed));
            expect(mask & ~allArmBits).toBe(0n);
        }
    });

    it("gives the same mask for the same seed, and different masks across seeds", () =>
    {
        expect(getRandomBaseMask(0.3, createSeededRandom(7))).toBe(getRandomBaseMask(0.3, createSeededRandom(7)));
        const distinct = new Set();
        for(let seed = 0; seed < 50; seed++)
        {
            distinct.add(getRandomBaseMask(0.3, createSeededRandom(seed)));
        }
        expect(distinct.size).toBeGreaterThan(40);
    });

    it("sets about the given share of the 24 arm bits", () =>
    {
        const random = createSeededRandom(3);
        let total = 0;
        for(let trial = 0; trial < 500; trial++)
        {
            const mask = getRandomBaseMask(0.25, random);
            for(let bit = 6; bit < 30; bit++)
            {
                total += hasBit(mask, bit) ? 1 : 0;
            }
        }
        expect(total / (500 * 24)).toBeCloseTo(0.25, 1);
    });
});
