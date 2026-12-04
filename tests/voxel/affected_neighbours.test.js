import {describe, it, expect} from "vitest";
import {affectedBlocks} from "../../classes/voxel/affected_neighbours.js";

describe("affectedBlocks", () =>
{
    const affected = affectedBlocks(5, -3, 0);

    it("has exactly 18 entries, all unique", () =>
    {
        expect(affected.length).toBe(18);
        expect(new Set(affected.map((entry) => entry.join(","))).size).toBe(18);
    });

    it("never contains the block itself, and no corner neighbour", () =>
    {
        for(const [x, y, z] of affected)
        {
            const offsets = [x - 5, y + 3, z - 0];
            const nonZero = offsets.filter((offset) => offset !== 0).length;
            expect(nonZero === 1 || nonZero === 2).toBe(true);
            expect(offsets.every((offset) => Math.abs(offset) <= 1)).toBe(true);
        }
    });

    it("has 6 face neighbours and 12 edge-diagonal neighbours", () =>
    {
        const nonZeroCounts = affected.map(([x, y, z]) => [x - 5, y + 3, z].filter((offset) => offset !== 0).length);
        expect(nonZeroCounts.filter((count) => count === 1).length).toBe(6);
        expect(nonZeroCounts.filter((count) => count === 2).length).toBe(12);
    });
});
