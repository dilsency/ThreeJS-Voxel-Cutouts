import {describe, it, expect, vi} from "vitest";
import {generateChannelCrossSection, generateBlockGeometry} from "../../classes/voxel/block_geometry.js";
import {getArmBitIndex, getMaskWithBit} from "../../classes/voxel/mask.js";

// #region helpers
function getTriangleCount(geometry)
{
    return geometry.index.count / 3;
}

function getPositionKey(geometry, vertexIndex)
{
    const position = geometry.getAttribute("position");
    // rounded, so that vertices at the same place in different faces count as one
    return [position.getX(vertexIndex), position.getY(vertexIndex), position.getZ(vertexIndex)].map((value) => Math.round(value * 1e5) + 0).join(",");
}

// every edge of a closed mesh is shared by exactly two triangles
function getEdgeUseCounts(geometry)
{
    const counts = new Map();
    const index = geometry.index;
    for(let i = 0; i < index.count; i += 3)
    {
        const keys = [0, 1, 2].map((corner) => getPositionKey(geometry, index.getX(i + corner)));
        for(let corner = 0; corner < 3; corner++)
        {
            const edge = [keys[corner], keys[(corner + 1) % 3]].sort().join("|");
            counts.set(edge, (counts.get(edge) ?? 0) + 1);
        }
    }
    return counts;
}

// positive when the triangles face outward
function getSignedVolume(geometry)
{
    const position = geometry.getAttribute("position");
    const index = geometry.index;
    let volume = 0;
    for(let i = 0; i < index.count; i += 3)
    {
        const [a, b, c] = [0, 1, 2].map((corner) =>
        {
            const vertexIndex = index.getX(i + corner);
            return [position.getX(vertexIndex), position.getY(vertexIndex), position.getZ(vertexIndex)];
        });
        volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    return volume;
}

function expectUnitNormals(geometry)
{
    const normal = geometry.getAttribute("normal");
    for(let i = 0; i < normal.count; i++)
    {
        const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
        expect(Number.isNaN(length)).toBe(false);
        expect(length).toBeCloseTo(1, 3);
    }
}

function expectUnitCubeBounds(geometry)
{
    geometry.computeBoundingBox();
    expect(geometry.boundingBox.min.toArray()).toEqual([-0.5, -0.5, -0.5]);
    expect(geometry.boundingBox.max.toArray()).toEqual([0.5, 0.5, 0.5]);
}
// #endregion helpers

describe("generateBlockGeometry, plain cube", () =>
{
    const geometry = generateBlockGeometry(0n);

    it("has exactly 12 triangles", () =>
    {
        expect(getTriangleCount(geometry)).toBe(12);
    });

    it("spans exactly -0.5 to 0.5 on every axis", () =>
    {
        expectUnitCubeBounds(geometry);
    });

    it("has unit normals and no NaN", () =>
    {
        expectUnitNormals(geometry);
    });

    it("is closed, faces outward and has volume 1", () =>
    {
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
        expect(getSignedVolume(geometry)).toBeCloseTo(1, 6);
    });
});

describe("generateBlockGeometry, straight gutter on the +Z face", () =>
{
    // face 4 is +Z, its arms are [+X, -X, +Y, -Y] ; arms 0 and 1 make a gutter running left to right
    const mask = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(4, 0), true), getArmBitIndex(4, 1), true);

    // the options are passed explicitly, so the expected numbers below do not depend on DEFAULT_GEOMETRY_OPTIONS
    const options = {gutterRadius: 0.25, segments: 16};
    const geometry = generateBlockGeometry(mask, options);

    // area of a half-polygon of the given segment count and radius, times the gutter's length of 1
    const grooveVolume = (options.segments / 2) * options.gutterRadius * options.gutterRadius * Math.sin(Math.PI / options.segments);

    it("has 80 triangles with 16 segments", () =>
    {
        expect(getTriangleCount(geometry)).toBe(80);
    });

    it("keeps the unit cube's bounding box", () =>
    {
        expectUnitCubeBounds(geometry);
    });

    it("has unit normals and no NaN", () =>
    {
        expectUnitNormals(geometry);
    });

    it("is closed : every edge is shared by exactly two triangles", () =>
    {
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
    });

    it("faces outward, and its volume is the cube minus the half-polygon groove", () =>
    {
        expect(getSignedVolume(geometry)).toBeCloseTo(1 - grooveVolume, 6);
    });

    it("works for a gutter on another face and along the other axis", () =>
    {
        // face 2 is +Y, its arms are [+X, -X, +Z, -Z] ; arms 2 and 3 make a gutter running front to back
        const otherMask = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(2, 2), true), getArmBitIndex(2, 3), true);
        const otherGeometry = generateBlockGeometry(otherMask, options);
        expect(getTriangleCount(otherGeometry)).toBe(80);
        for(const count of getEdgeUseCounts(otherGeometry).values())
        {
            expect(count).toBe(2);
        }
        expect(getSignedVolume(otherGeometry)).toBeCloseTo(1 - grooveVolume, 6);
    });

    it("ignores unsupported bits and logs an error", () =>
    {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        const singleArmMask = getMaskWithBit(0n, getArmBitIndex(4, 0), true);
        expect(getTriangleCount(generateBlockGeometry(singleArmMask))).toBe(12);
        expect(spy).toHaveBeenCalledTimes(1);
        spy.mockRestore();
    });
});

function getGrooveVolume(options)
{
    // area of the half-polygon of the ring, times the gutter's length of 1
    return (options.segments / 2) * options.gutterRadius * options.gutterRadius * Math.sin(Math.PI / options.segments);
}

describe("generateBlockGeometry, straight gutters on the front and back faces", () =>
{
    // faces 4 (+Z) and 5 (-Z), arms 0 and 1 (+X and -X) : both gutters exit through the +X and -X faces
    let mask = 0n;
    for(const face of [4, 5])
    {
        mask = getMaskWithBit(mask, getArmBitIndex(face, 0), true);
        mask = getMaskWithBit(mask, getArmBitIndex(face, 1), true);
    }

    const options = {gutterRadius: 0.25, segments: 16};
    const geometry = generateBlockGeometry(mask, options);

    it("has 148 triangles with 16 segments", () =>
    {
        // two gutter faces of 36, two faces with two notches each of 36, two plain faces of 2
        expect(getTriangleCount(geometry)).toBe(148);
    });

    it("keeps the unit cube's bounding box, has unit normals and no NaN", () =>
    {
        expectUnitCubeBounds(geometry);
        expectUnitNormals(geometry);
    });

    it("is closed : every edge is shared by exactly two triangles", () =>
    {
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
    });

    it("faces outward, and its volume is the cube minus both grooves", () =>
    {
        expect(getSignedVolume(geometry)).toBeCloseTo(1 - 2 * getGrooveVolume(options), 6);
    });

    it("for now ignores a gutter on a face that another gutter notches, and logs one error", () =>
    {
        // a straight gutter on the +X face (face 0), arms 2 and 3 (+Z and -Z), exits through the front and back faces
        // face 0 comes first in the scan, so it is accepted, and the front and back gutters are ignored
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        let conflictingMask = mask;
        conflictingMask = getMaskWithBit(conflictingMask, getArmBitIndex(0, 2), true);
        conflictingMask = getMaskWithBit(conflictingMask, getArmBitIndex(0, 3), true);
        const conflictingGeometry = generateBlockGeometry(conflictingMask, options);
        expect(spy).toHaveBeenCalledTimes(1);
        spy.mockRestore();
        for(const count of getEdgeUseCounts(conflictingGeometry).values())
        {
            expect(count).toBe(2);
        }
        expect(getSignedVolume(conflictingGeometry)).toBeCloseTo(1 - getGrooveVolume(options), 6);
    });
});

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
