import {describe, it, expect, vi} from "vitest";
import {generateChannelCrossSection} from "../../classes/voxel/block_geometry.js";

describe("generateChannelCrossSection", () =>
{
    it("gutter has segments + 1 points and tube has exactly segments points", () =>
    {
        expect(generateChannelCrossSection(0.25, 16, "gutter").length).toBe(17);
        expect(generateChannelCrossSection(0.25, 16, "tube").length).toBe(16);
    });

    it("every point lies at the given radius from the origin", () =>
    {
        for(const kind of ["gutter", "tube"])
        {
            for(const [x, y] of generateChannelCrossSection(0.25, 16, kind))
            {
                expect(Math.hypot(x, y)).toBeCloseTo(0.25, 6);
            }
        }
    });

    it("gutter rims lie exactly on the surface line and the rest is below it", () =>
    {
        const points = generateChannelCrossSection(0.25, 16, "gutter");
        expect(points[0]).toEqual([0.25, 0]);
        expect(points[16]).toEqual([-0.25, 0]);
        for(const [x, y] of points)
        {
            expect(y).toBeLessThanOrEqual(0);
        }
    });

    it("gutter is symmetric left to right", () =>
    {
        const points = generateChannelCrossSection(0.25, 16, "gutter");
        for(let i = 0; i <= 16; i++)
        {
            expect(points[i][0]).toBeCloseTo(-points[16 - i][0], 9);
            expect(points[i][1]).toBeCloseTo(points[16 - i][1], 9);
        }
    });

    it("gives identical results on every call", () =>
    {
        expect(generateChannelCrossSection(0.25, 16, "gutter")).toEqual(generateChannelCrossSection(0.25, 16, "gutter"));
        expect(generateChannelCrossSection(0.25, 16, "tube")).toEqual(generateChannelCrossSection(0.25, 16, "tube"));
    });

    it("bad input gives an empty list and logs an error", () =>
    {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        expect(generateChannelCrossSection(0, 16, "gutter")).toEqual([]);
        expect(generateChannelCrossSection(0.25, 1, "gutter")).toEqual([]);
        expect(generateChannelCrossSection(0.25, 2, "tube")).toEqual([]);
        expect(generateChannelCrossSection(0.25, 16, "pipe")).toEqual([]);
        expect(spy).toHaveBeenCalledTimes(4);
        spy.mockRestore();
    });
});
