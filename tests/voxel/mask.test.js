import {describe, it, expect} from "vitest";
import {getArmBitIndex, hasBit, getMaskWithBit} from "../../classes/voxel/mask.js";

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
