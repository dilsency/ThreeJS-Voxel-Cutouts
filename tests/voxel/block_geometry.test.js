import {describe, it, expect, vi} from "vitest";
import {generateChannelCrossSection, generateBlockGeometry, generateLShapeSpikeGeometry} from "../../classes/voxel/block_geometry.js";
import {getTubeBitIndex, getArmBitIndex, getCarveBitIndex, getMaskWithBit, getRandomBaseMask} from "../../classes/voxel/mask.js";
import {getArmIndexFor, getEdgeIndex, EDGES as EDGES_FOR_TEST} from "../../classes/voxel/cube_topology.js";
import {createSeededRandom} from "./seeded_random.js";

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
    const geometry = generateBlockGeometry(0n, {style: "swept"});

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

describe("generateBlockGeometry, two opposite arms on the +Z face", () =>
{
    // face 4 is +Z, its arms are [+X, -X, +Y, -Y] ; arms 0 and 1 together run left to right
    const mask = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(4, 0), true), getArmBitIndex(4, 1), true);

    // the options are passed explicitly, so the expected numbers below do not depend on DEFAULT_GEOMETRY_OPTIONS
    const options = {gutterRadius: 0.25, segments: 16, style: "swept"};
    const geometry = generateBlockGeometry(mask, options);

    // area of a half-polygon of the given segment count and radius, times the groove's length of 1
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

    it("works for two opposite arms on another face and along the other axis", () =>
    {
        // face 2 is +Y, its arms are [+X, -X, +Z, -Z] ; arms 2 and 3 together run front to back
        const otherMask = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(2, 2), true), getArmBitIndex(2, 3), true);
        const otherGeometry = generateBlockGeometry(otherMask, options);
        expect(getTriangleCount(otherGeometry)).toBe(80);
        for(const count of getEdgeUseCounts(otherGeometry).values())
        {
            expect(count).toBe(2);
        }
        expect(getSignedVolume(otherGeometry)).toBeCloseTo(1 - grooveVolume, 6);
    });

    it("falls back to the closed trough for arms that meet at an angle, without logging", () =>
    {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        // arms 0 and 2 on one face meet at an angle (an L), which the swept builder does not build
        const angledArmsMask = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(4, 0), true), getArmBitIndex(4, 2), true);
        const geometry = generateBlockGeometry(angledArmsMask, {gutterRadius: 0.1, segments: 4, style: "swept"});
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
        expect(getTriangleCount(geometry)).toBeGreaterThan(12);
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
        expect(getSignedVolume(geometry)).toBeLessThan(1);
    });
});

function getGrooveVolume(options)
{
    // area of the half-polygon of the ring, times the groove's length of 1
    return (options.segments / 2) * options.gutterRadius * options.gutterRadius * Math.sin(Math.PI / options.segments);
}

describe("generateBlockGeometry, two opposite arms on each of the front and back faces", () =>
{
    // faces 4 (+Z) and 5 (-Z), arms 0 and 1 (+X and -X) on each : all four arms exit through the +X and -X faces
    let mask = 0n;
    for(const face of [4, 5])
    {
        mask = getMaskWithBit(mask, getArmBitIndex(face, 0), true);
        mask = getMaskWithBit(mask, getArmBitIndex(face, 1), true);
    }

    const options = {gutterRadius: 0.25, segments: 16, style: "swept"};
    const geometry = generateBlockGeometry(mask, options);

    it("has 148 triangles with 16 segments", () =>
    {
        // two faces with arms of 36, two faces with two notches each of 36, two plain faces of 2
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

    it("falls back to the closed trough for arms on a face that other arms notch, without logging", () =>
    {
        // two opposite arms on the +X face (face 0), arms 2 and 3 (+Z and -Z), exit through the front and back faces, which carry arms themselves
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        let conflictingMask = mask;
        conflictingMask = getMaskWithBit(conflictingMask, getArmBitIndex(0, 2), true);
        conflictingMask = getMaskWithBit(conflictingMask, getArmBitIndex(0, 3), true);
        const conflictingGeometry = generateBlockGeometry(conflictingMask, {gutterRadius: 0.1, segments: 4, style: "swept"});
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
        // the troughs of faces 0 and 4, and of faces 0 and 5, meet at a cube edge each, and stop where the other one's removed volume begins
        for(const count of getEdgeUseCounts(conflictingGeometry).values())
        {
            expect(count).toBe(2);
        }
        expect(getTriangleCount(conflictingGeometry)).toBeGreaterThan(12);
        expectUnitCubeBounds(conflictingGeometry);
        expectUnitNormals(conflictingGeometry);
    });
});

function getPitVolume(options)
{
    // the dome is stacked frustums of a polygon with 2 * segments sides, one per step of the ring ; the last one is a cone
    const around = options.segments * 2;
    const half = options.segments / 2;
    const polygonArea = (distance) => (around / 2) * distance * distance * Math.sin(2 * Math.PI / around);

    let volume = 0;
    for(let k = 0; k < half; k++)
    {
        const upperAngle = Math.PI * k / options.segments;
        const lowerAngle = Math.PI * (k + 1) / options.segments;
        const upperArea = polygonArea(options.gutterRadius * Math.cos(upperAngle));
        const lowerArea = k + 1 === half ? 0 : polygonArea(options.gutterRadius * Math.cos(lowerAngle));
        const height = options.gutterRadius * (Math.sin(lowerAngle) - Math.sin(upperAngle));
        volume += height / 3 * (upperArea + lowerArea + Math.sqrt(upperArea * lowerArea));
    }
    return volume;
}

describe("generateBlockGeometry, a pit in the center of the +Z face", () =>
{
    // face 4 is +Z ; no arms, just the pit
    const options = {gutterRadius: 0.25, segments: 16, pitFaces: [4], style: "swept"};
    const geometry = generateBlockGeometry(0n, options);

    it("has 526 triangles with 16 segments", () =>
    {
        // the dome : 7 rings of 32 quads (448 triangles) and a fan of 32 ; the face with a hole : 36 ; five plain faces : 10
        expect(getTriangleCount(geometry)).toBe(526);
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

    it("faces outward, and its volume is the cube minus the faceted dome", () =>
    {
        expect(getSignedVolume(geometry)).toBeCloseTo(1 - getPitVolume(options), 6);
    });

    it("with an odd segment count logs one error and leaves the face plain", () =>
    {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        const oddGeometry = generateBlockGeometry(0n, {gutterRadius: 0.25, segments: 5, pitFaces: [4], style: "swept"});
        expect(getTriangleCount(oddGeometry)).toBe(12);
        expect(spy).toHaveBeenCalledTimes(1);
        spy.mockRestore();
    });

    it("for now ignores pitFaces when the mask has arms, and logs one error", () =>
    {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        const armsMask = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(4, 0), true), getArmBitIndex(4, 1), true);
        const armsGeometry = generateBlockGeometry(armsMask, {gutterRadius: 0.25, segments: 16, pitFaces: [2], style: "swept"});
        expect(getTriangleCount(armsGeometry)).toBe(80);
        expect(spy).toHaveBeenCalledTimes(1);
        spy.mockRestore();
    });
});

describe("generateBlockGeometry, a single arm from an edge to the center", () =>
{
    // face 4 is +Z, its arms are [+X, -X, +Y, -Y] ; arm 1 runs from the left (-X) edge to the center and ends in half of the pit
    const mask = getMaskWithBit(0n, getArmBitIndex(4, 1), true);
    const options = {gutterRadius: 0.25, segments: 16, style: "swept"};
    const geometry = generateBlockGeometry(mask, options);

    // half the groove's length, and half the dome
    const expectedVolume = 1 - getGrooveVolume(options) / 2 - getPitVolume(options) / 2;

    it("has 320 triangles with 16 segments", () =>
    {
        // the groove : 32 ; the half dome : 7 rings of 16 quads (224) and a fan of 16 ; the face with the slot : 21 ; the notched exit face : 19 ; four plain faces : 8
        expect(getTriangleCount(geometry)).toBe(320);
    });

    it("keeps the unit cube's bounding box, has unit normals and no NaN", () =>
    {
        expectUnitCubeBounds(geometry);
        expectUnitNormals(geometry);
    });

    it("is closed, faces outward, and its volume is the cube minus half a groove and half a dome", () =>
    {
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
        expect(getSignedVolume(geometry)).toBeCloseTo(expectedVolume, 6);
    });

    it("works for every arm on every face", () =>
    {
        for(let face = 0; face < 6; face++)
        {
            for(let arm = 0; arm < 4; arm++)
            {
                const armGeometry = generateBlockGeometry(getMaskWithBit(0n, getArmBitIndex(face, arm), true), options);
                expect(getTriangleCount(armGeometry)).toBe(320);
                for(const count of getEdgeUseCounts(armGeometry).values())
                {
                    expect(count).toBe(2);
                }
                expect(getSignedVolume(armGeometry)).toBeCloseTo(expectedVolume, 6);
            }
        }
    });
});

function getSurfaceArea(geometry)
{
    const position = geometry.getAttribute("position");
    const index = geometry.index;
    let area = 0;
    for(let i = 0; i < index.count; i += 3)
    {
        const [a, b, c] = [0, 1, 2].map((corner) =>
        {
            const vertexIndex = index.getX(i + corner);
            return [position.getX(vertexIndex), position.getY(vertexIndex), position.getZ(vertexIndex)];
        });
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        area += Math.hypot(ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]) / 2;
    }
    return area;
}

describe("generateBlockGeometry with skipInterior : only the faces, with the openings cut out", () =>
{
    // the mesh is open, so there is no volume or closed-mesh check ; the surface area is exact instead
    // each face's area is the square's 1 minus its openings, and the shapes of the openings have simple areas :
    //   a notch is the half-polygon of the ring, the pit's disc is the polygon with twice the segments (twice a notch), and a slot is 2 * radius wide and 0.5 long
    const options = {gutterRadius: 0.1, segments: 8, style: "shell"};
    const radius = options.gutterRadius;
    const notchArea = (options.segments / 2) * radius * radius * Math.sin(Math.PI / options.segments);
    const discArea = 2 * notchArea;

    const getMask = (arms) =>
    {
        let mask = 0n;
        for(const [face, arm] of arms)
        {
            mask = getMaskWithBit(mask, getArmBitIndex(face, arm), true);
        }
        return mask;
    };

    // face 4 is +Z, its arms are [+X, -X, +Y, -Y] ; face 1 is -X, its arms are [+Y, -Y, +Z, -Z]
    const cases = [
        {name: "a plain cube", arms: [], expected: 6},
        {name: "a single arm", arms: [[4, 1]], expected: 6 - (radius + discArea / 2) - notchArea},
        {name: "two opposite arms", arms: [[4, 0], [4, 1]], expected: 6 - 2 * radius - 2 * notchArea},
        {name: "an L : two arms at an angle", arms: [[4, 1], [4, 2]], expected: 6 - (2 * radius - radius * radius + discArea / 4) - 2 * notchArea},
        {name: "a T : two opposite arms and one across them", arms: [[4, 0], [4, 1], [4, 2]], expected: 6 - (3 * radius - 2 * radius * radius) - 3 * notchArea},
        {name: "a plus : all four arms", arms: [[4, 0], [4, 1], [4, 2], [4, 3]], expected: 6 - (4 * radius - 4 * radius * radius) - 4 * notchArea},
        {name: "an arm on a face that the front arms exit through", arms: [[4, 0], [4, 1], [1, 1]], expected: 6 - 2 * radius - 2 * notchArea - (radius + discArea / 2) - notchArea},
    ];

    for(const {name, arms, expected} of cases)
    {
        it("has the exact surface area for " + name, () =>
        {
            const geometry = generateBlockGeometry(getMask(arms), options);
            expect(getSurfaceArea(geometry)).toBeCloseTo(expected, 6);
            expectUnitCubeBounds(geometry);
            expectUnitNormals(geometry);
        });
    }

    it("builds a lone pit on a face from pitFaces", () =>
    {
        const geometry = generateBlockGeometry(0n, {...options, pitFaces: [4]});
        expect(getSurfaceArea(geometry)).toBeCloseTo(6 - discArea, 6);
    });

    it("logs no error for arm data that the full builder does not support", () =>
    {
        const spy = vi.spyOn(console, "error").mockImplementation(() => {});
        generateBlockGeometry(getMask([[4, 0], [4, 1], [4, 2], [4, 3]]), options);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });
});

describe("generateBlockGeometry with trough : the openings get vertical walls and a flat floor", () =>
{
    // the mesh is closed, and its volume is the cube minus each opening's area times the trough's depth, which is the radius
    // the troughs must not touch each other inside the cube, so the radius stays small
    const options = {gutterRadius: 0.1, segments: 8, style: "trough", troughWallFraction: 1, troughInsetFraction: 0};
    const radius = options.gutterRadius;
    const discArea = options.segments * radius * radius * Math.sin(Math.PI / options.segments);

    const getMask = (arms) =>
    {
        let mask = 0n;
        for(const [face, arm] of arms)
        {
            mask = getMaskWithBit(mask, getArmBitIndex(face, arm), true);
        }
        return mask;
    };

    // the opening areas on the faces that carry arms ; the notches on the exit faces add no volume, they are the troughs' open ends
    const cases = [
        {name: "a plain cube", arms: [], opening: 0},
        {name: "a single arm", arms: [[4, 1]], opening: radius + discArea / 2},
        {name: "two opposite arms", arms: [[4, 0], [4, 1]], opening: 2 * radius},
        {name: "an L : two arms at an angle", arms: [[4, 1], [4, 2]], opening: 2 * radius - radius * radius + discArea / 4},
        {name: "a T : two opposite arms and one across them", arms: [[4, 0], [4, 1], [4, 2]], opening: 3 * radius - 2 * radius * radius},
        {name: "a plus : all four arms", arms: [[4, 0], [4, 1], [4, 2], [4, 3]], opening: 4 * radius - 4 * radius * radius},
        {name: "an arm on a face that the front arms exit through", arms: [[4, 0], [4, 1], [1, 1]], opening: 2 * radius + radius + discArea / 2},
    ];

    for(const {name, arms, opening} of cases)
    {
        it("is closed with the exact volume for " + name, () =>
        {
            const geometry = generateBlockGeometry(getMask(arms), options);
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
            expect(getSignedVolume(geometry)).toBeCloseTo(1 - opening * radius, 6);
            expectUnitCubeBounds(geometry);
            expectUnitNormals(geometry);
        });
    }

    // troughs that meet at a cube edge : horizontal arms on the four side faces make a ring, and meet at the four vertical edges
    // every profile, from the flat one to a nearly pointed V, must still give a closed mesh
    const ringMask = getMask([[0, 2], [0, 3], [1, 2], [1, 3], [4, 0], [4, 1], [5, 0], [5, 1]]);
    const ringProfiles = [
        {name: "flat", troughWallFraction: 1, troughInsetFraction: 0},
        {name: "sloped", troughWallFraction: 0.5, troughInsetFraction: 0.5},
        {name: "pointed", troughWallFraction: 0, troughInsetFraction: 0.9},
    ];
    for(const profile of ringProfiles)
    {
        it("is closed where troughs meet at the cube's edges, " + profile.name + " profile, for the ring of horizontal arms", () =>
        {
            const geometry = generateBlockGeometry(ringMask, {...options, ...profile});
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
            expect(getSignedVolume(geometry)).toBeLessThan(1);
            expect(getSignedVolume(geometry)).toBeGreaterThan(0.8);
            expectUnitCubeBounds(geometry);
            expectUnitNormals(geometry);
        });
    }

    it("is closed where only two troughs meet at one cube edge", () =>
    {
        // face 0 (+X) arm 2 (+Z) exits through face 4 (+Z), and face 4 arm 0 (+X) exits through face 0
        const geometry = generateBlockGeometry(getMask([[0, 2], [4, 0]]), {...options, troughWallFraction: 0.5, troughInsetFraction: 0.5});
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
    });

    // the sloped profile : a vertical wall down to half the depth, then a slope in to a floor that is half the radius narrower on each side
    // the removed volume lies between the openings' area times the wall depth and times the full depth
    const slopedOptions = {...options, troughWallFraction: 0.5, troughInsetFraction: 0.5};
    for(const {name, arms, opening} of cases)
    {
        it("is closed with a volume between the wall depth and the full depth, with a sloped floor, for " + name, () =>
        {
            const geometry = generateBlockGeometry(getMask(arms), slopedOptions);
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
            const volume = getSignedVolume(geometry);
            expect(volume).toBeLessThanOrEqual(1 - opening * radius * 0.5 + 1e-9);
            expect(volume).toBeGreaterThanOrEqual(1 - opening * radius - 1e-9);
            expectUnitCubeBounds(geometry);
            expectUnitNormals(geometry);
        });
    }

    it("builds a lone pit on a face from pitFaces", () =>
    {
        const geometry = generateBlockGeometry(0n, {...options, pitFaces: [4]});
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
        expect(getSignedVolume(geometry)).toBeCloseTo(1 - discArea * radius, 6);
    });
});

describe("generateLShapeSpikeGeometry (temporary, the crossing is approximate)", () =>
{
    // no volume check : the corner where the two arms cross is an approximation, so there is no exact expected volume
    const geometry = generateLShapeSpikeGeometry({gutterRadius: 0.25, segments: 16});

    it("builds triangles that stay inside the unit cube, with unit normals and no NaN", () =>
    {
        expect(getTriangleCount(geometry)).toBeGreaterThan(0);
        expectUnitCubeBounds(geometry);
        expectUnitNormals(geometry);
    });

    it("is closed : every edge is shared by exactly two triangles, for several settings", () =>
    {
        for(const options of [{gutterRadius: 0.1, segments: 4}, {gutterRadius: 0.2, segments: 8}, {gutterRadius: 0.25, segments: 16}])
        {
            for(const count of getEdgeUseCounts(generateLShapeSpikeGeometry(options)).values())
            {
                expect(count).toBe(2);
            }
        }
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

describe("generateBlockGeometry with random base masks", () =>
{
    // any mix of arms must still give a closed mesh, with the trough as the default style
    // the radius is small, so that troughs on different faces do not reach each other inside the cube
    const options = {gutterRadius: 0.1, segments: 8};

    for(const armChance of [0.1, 0.3, 0.6, 1])
    {
        it("is closed with unit normals and the unit cube's bounds for 150 random masks with an arm chance of " + armChance, () =>
        {
            const random = createSeededRandom(Math.round(armChance * 100));
            for(let trial = 0; trial < 150; trial++)
            {
                const mask = getRandomBaseMask(armChance, random);
                const geometry = generateBlockGeometry(mask, options);
                for(const count of getEdgeUseCounts(geometry).values())
                {
                    if(count !== 2)
                    {
                        throw new Error("open edge for mask " + mask.toString(2));
                    }
                }
                expectUnitNormals(geometry);
                expectUnitCubeBounds(geometry);
                expect(getSignedVolume(geometry)).toBeGreaterThan(0);
                expect(getSignedVolume(geometry)).toBeLessThanOrEqual(1 + 1e-9);
            }
        });
    }
});

describe("generateBlockGeometry with trough : the carve bits (the concave corner)", () =>
{
    const options = {gutterRadius: 0.1, segments: 8, style: "trough", troughWallFraction: 0.5, troughInsetFraction: 0.5};
    const profiles = [
        {name: "flat", troughWallFraction: 1, troughInsetFraction: 0},
        {name: "sloped", troughWallFraction: 0.5, troughInsetFraction: 0.5},
        {name: "pointed", troughWallFraction: 0, troughInsetFraction: 0.9},
    ];
    const carveMask = (...edges) => edges.reduce((mask, edge) => getMaskWithBit(mask, getCarveBitIndex(edge), true), 0n);

    for(const profile of profiles)
    {
        it("is closed, with unit normals and the unit cube's bounds, for each of the 12 edges, " + profile.name + " profile", () =>
        {
            for(let edge = 0; edge < 12; edge++)
            {
                const geometry = generateBlockGeometry(carveMask(edge), {...options, ...profile});
                for(const count of getEdgeUseCounts(geometry).values())
                {
                    expect(count).toBe(2);
                }
                // a small piece is taken out of the corner, and the mesh still faces outward
                expect(getSignedVolume(geometry)).toBeLessThan(1);
                expect(getSignedVolume(geometry)).toBeGreaterThan(0.99);
                expectUnitCubeBounds(geometry);
                expectUnitNormals(geometry);
            }
        });
    }

    it("is no longer a plain cube", () =>
    {
        expect(getTriangleCount(generateBlockGeometry(carveMask(0), options))).toBeGreaterThan(12);
    });

    it("takes the same volume out of every edge", () =>
    {
        const volumes = [];
        for(let edge = 0; edge < 12; edge++)
        {
            volumes.push(getSignedVolume(generateBlockGeometry(carveMask(edge), options)));
        }
        for(const volume of volumes)
        {
            expect(volume).toBeCloseTo(volumes[0], 9);
        }
    });

    it("cuts the pocket of a corner with a curved ramp : nothing lies farther from the crease than the gutter radius, and the ramp has faces at different angles", () =>
    {
        // edge 0 joins the +X and +Y faces, the crease is the line x = 0.5, y = 0.5 ; the ramp is a quarter circle of the gutter radius around it
        const geometry = generateBlockGeometry(carveMask(0), options);
        const position = geometry.getAttribute("position");
        const normal = geometry.getAttribute("normal");
        let onRamp = 0;
        const rampNormals = new Set();
        for(let i = 0; i < position.count; i++)
        {
            const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
            if(x > 0.39 && y > 0.39 && x < 0.5 + 1e-6 && y < 0.5 + 1e-6 && Math.abs(z) < 0.11)
            {
                const distance = Math.hypot(0.5 - x, 0.5 - y);
                expect(distance).toBeLessThan(0.1 + 1e-6);
                if(Math.abs(distance - 0.1) < 1e-6)
                {
                    onRamp++;
                    const [nx, ny, nz] = [normal.getX(i), normal.getY(i), normal.getZ(i)];
                    if(nx > 0.01 && ny > 0.01 && Math.abs(nz) < 1e-6){rampNormals.add(`${nx.toFixed(4)},${ny.toFixed(4)}`);}
                }
            }
        }
        expect(onRamp).toBeGreaterThan(0);
        expect(rampNormals.size).toBeGreaterThanOrEqual(2);
    });

    it("gives the ramp as many faces as asked, and stays closed", () =>
    {
        for(const rampSegments of [1, 2, 3, 4, 5, 6])
        {
            const geometry = generateBlockGeometry(carveMask(0), {...options, rampSegments});
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
        }
    });

    it("puts only the ramp's faces in the groups from the third on, one group for each face", () =>
    {
        const geometry = generateBlockGeometry(carveMask(0), options);
        const normal = geometry.getAttribute("normal");
        const index = geometry.getIndex();
        const groups = geometry.groups.filter((group) => group.materialIndex >= 2);
        expect(groups.map((group) => group.materialIndex)).toEqual([2, 3, 4]);
        const angles = [];
        for(const group of groups)
        {
            const vertex0 = index.getX(group.start);
            for(let i = group.start; i < group.start + group.count; i++)
            {
                const vertex = index.getX(i);
                expect(normal.getX(vertex)).toBeGreaterThan(0.01);
                expect(normal.getY(vertex)).toBeGreaterThan(0.01);
                expect(Math.abs(normal.getZ(vertex))).toBeLessThan(1e-6);
                expect(normal.getX(vertex)).toBeCloseTo(normal.getX(vertex0), 6);
            }
            angles.push(Math.round(Math.atan2(normal.getY(vertex0), normal.getX(vertex0)) * 180 / Math.PI));
        }
        // numbered from the floor trough's side : the face next to the floor is the steepest from the wall's point of view
        expect(angles).toEqual([75, 45, 15]);
        // no ramp, no third group
        expect(generateBlockGeometry(0n, options).groups.some((group) => group.materialIndex >= 2)).toBe(false);
    });

    it("keeps the box pocket when one of the corner's faces has an arm of its own, and stays closed", () =>
    {
        const mask = carveMask(0) | getMaskWithBit(0n, getArmBitIndex(2, 0), true);
        const geometry = generateBlockGeometry(mask, options);
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
    });

    it("is closed for several carve edges at once, and together with arms", () =>
    {
        const armMask = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(4, 0), true), getArmBitIndex(4, 1), true);
        for(const mask of [carveMask(0, 1, 2, 3), carveMask(...Array.from({length: 12}, (_, edge) => edge)), armMask | carveMask(0, 5, 11)])
        {
            const geometry = generateBlockGeometry(mask, options);
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
            expectUnitCubeBounds(geometry);
            expectUnitNormals(geometry);
        }
    });
});

describe("generateBlockGeometry groups : cube faces and gutter, for two materials", () =>
{
    const armMask = getMaskWithBit(0n, getArmBitIndex(4, 1), true);

    it("covers every triangle exactly once, with the faces in group 0 and the troughs in group 1", () =>
    {
        const geometry = generateBlockGeometry(armMask, {style: "trough"});
        expect(geometry.groups.length).toBe(2);
        expect(geometry.groups[0]).toMatchObject({start: 0, materialIndex: 0});
        expect(geometry.groups[1]).toMatchObject({materialIndex: 1});
        expect(geometry.groups[0].start + geometry.groups[0].count).toBe(geometry.groups[1].start);
        expect(geometry.groups[1].start + geometry.groups[1].count).toBe(geometry.index.count);
        expect(geometry.groups[1].count).toBeGreaterThan(0);
    });

    it("puts only the cube faces in group 0 for a plain cube, the shell and the swept style", () =>
    {
        for(const [mask, style] of [[0n, "trough"], [armMask, "shell"], [armMask, "swept"]])
        {
            const geometry = generateBlockGeometry(mask, {style});
            expect(geometry.groups.length).toBe(1);
            expect(geometry.groups[0]).toMatchObject({start: 0, count: geometry.index.count, materialIndex: 0});
        }
    });

    it("has groups for a carve-only mask too", () =>
    {
        const geometry = generateBlockGeometry(1n << 30n, {style: "trough"});
        expect(geometry.groups.map((group) => group.materialIndex)).toEqual([0, 1, 2, 3, 4]);
    });
});

describe("generateBlockGeometry with a rounded edge", () =>
{
    // the edge of faces 1 (-X) and 2 (+Y) is edge 4 : the upper x- edge, running along Z
    const edge = 4;
    const radius = 0.1;

    // the area the corner loses : the radius by radius square minus the polygon of the circle's center and the arc's points
    const getLostArea = (segments) => radius * radius - (radius * radius / 2) * segments * Math.sin(Math.PI / (2 * segments));

    it("stays closed and loses the corner's volume, for several segment counts", () =>
    {
        for(const roundSegments of [2, 4, 8])
        {
            const geometry = generateBlockGeometry(0n, {roundedEdges: [edge], roundRadius: radius, roundSegments});
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
            expect(getSignedVolume(geometry)).toBeCloseTo(1 - getLostArea(roundSegments), 6);
            expectUnitNormals(geometry);
        }
    });

    it("has smooth normals along the curve : a different one at each point of the arc between the two faces", () =>
    {
        const geometry = generateBlockGeometry(0n, {roundedEdges: [edge], roundRadius: radius, roundSegments: 4});
        const normal = geometry.getAttribute("normal");
        const normals = new Set();
        for(let i = 0; i < normal.count; i++)
        {
            // the normals of the faces themselves are along an axis ; the ones in between belong to the curve
            if(Math.abs(normal.getX(i)) > 1e-6 && Math.abs(normal.getY(i)) > 1e-6)
            {
                normals.add(normal.getX(i).toFixed(4) + "," + normal.getY(i).toFixed(4));
            }
        }
        expect(normals.size).toBe(3);
    });

    it("leaves out the arms that run into the rounded edge, and keeps every other arm", () =>
    {
        // the arm on the +Y face toward -X and the arm on the -X face toward +Y both exit through the rounded edge
        const conflicting = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(2, getArmIndexFor(2, 1)), true), getArmBitIndex(1, getArmIndexFor(1, 2)), true);
        expect(generateBlockGeometry(conflicting, {roundedEdges: [edge]}).index.count).toBe(generateBlockGeometry(0n, {roundedEdges: [edge]}).index.count);
        // an arm along the edge, on the +Y face toward +Z, is kept
        const along = getMaskWithBit(0n, getArmBitIndex(2, getArmIndexFor(2, 4)), true);
        expect(generateBlockGeometry(along, {roundedEdges: [edge]}).index.count).toBeGreaterThan(generateBlockGeometry(0n, {roundedEdges: [edge]}).index.count);
        // the carve bit of the edge is left out too
        expect(generateBlockGeometry(1n << BigInt(30 + edge), {roundedEdges: [edge]}).index.count).toBe(generateBlockGeometry(0n, {roundedEdges: [edge]}).index.count);
        expect(getSignedVolume(generateBlockGeometry(0n, {roundedEdges: []}))).toBeCloseTo(1, 9);
    });

    it("stays closed with arms on the block, for each rounded edge", () =>
    {
        for(let each = 0; each < 12; each++)
        {
            for(const armChance of [0.2, 0.5])
            {
                const random = createSeededRandom(each * 7 + Math.round(armChance * 100));
                for(let attempt = 0; attempt < 5; attempt++)
                {
                    const mask = getRandomBaseMask(armChance, random);
                    const geometry = generateBlockGeometry(mask, {roundedEdges: [each]});
                    for(const count of getEdgeUseCounts(geometry).values())
                    {
                        expect(count).toBe(2);
                    }
                }
            }
        }
    });

    it("rounds every one of the 12 edges without opening the mesh", () =>
    {
        for(let each = 0; each < 12; each++)
        {
            const geometry = generateBlockGeometry(0n, {roundedEdges: [each]});
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
        }
    });

    it("uses an even number of segments, at least 2, so that three strips can meet at a corner", () =>
    {
        const triangles = (roundSegments) => generateBlockGeometry(0n, {roundedEdges: [edge], roundRadius: radius, roundSegments}).index.count;
        expect(triangles(1)).toBe(triangles(2));
        expect(triangles(3)).toBe(triangles(4));
        expect(triangles(5)).toBe(triangles(6));
        expect(triangles(4)).toBeGreaterThan(triangles(2));
    });
});

describe("generateBlockGeometry with rounded edges that meet at a corner", () =>
{
    const expectClosed = (geometry) =>
    {
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
    };

    it("stays closed for every pair of edges, whatever the segment count", () =>
    {
        for(const roundSegments of [1, 2, 3, 4, 6])
        {
            for(let first = 0; first < 12; first++)
            {
                for(let second = first + 1; second < 12; second++)
                {
                    expectClosed(generateBlockGeometry(0n, {roundedEdges: [first, second], roundSegments}));
                }
            }
        }
    });

    it("stays closed for the three edges of each of the 8 corners, and for all 12 edges", () =>
    {
        for(const roundSegments of [1, 2, 3, 4, 5])
        {
            for(const cornerFaces of [[0, 2, 4], [0, 2, 5], [0, 3, 4], [0, 3, 5], [1, 2, 4], [1, 2, 5], [1, 3, 4], [1, 3, 5]])
            {
                const edges = [[0, 1], [0, 2], [1, 2]].map(([a, b]) => getEdgeIndex(cornerFaces[a], cornerFaces[b]));
                expectClosed(generateBlockGeometry(0n, {roundedEdges: edges, roundSegments}));
            }
            expectClosed(generateBlockGeometry(0n, {roundedEdges: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], roundSegments}));
        }
    });

    it("stays closed for random sets of edges, with random arms on the block", () =>
    {
        const random = createSeededRandom(4711);
        for(let attempt = 0; attempt < 150; attempt++)
        {
            const roundedEdges = [];
            for(let each = 0; each < 12; each++)
            {
                if(random() < 0.35){roundedEdges.push(each);}
            }
            expectClosed(generateBlockGeometry(getRandomBaseMask(0.3, random), {roundedEdges}));
        }
    });

    it("takes more volume off with more edges rounded, and never goes below the volume of the cube minus its 12 rounded edges", () =>
    {
        const volume = (roundedEdges) => getSignedVolume(generateBlockGeometry(0n, {roundedEdges, roundRadius: 0.1}));
        expect(volume([0, 5])).toBeLessThan(volume([0]));
        expect(volume([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toBeGreaterThan(0.9);
        expect(volume([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toBeLessThan(volume([0, 1, 2, 3, 4, 5]));
    });
});

describe("generateBlockGeometry with trough : the rounded bend of an outside edge (lip)", () =>
{
    const options = {gutterRadius: 0.1, segments: 8};
    // the edge between the +X face (0) and the +Y face (2), with an arm on each face toward it
    const arms = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(0, getArmIndexFor(0, 2)), true), getArmBitIndex(2, getArmIndexFor(2, 0)), true);
    const lipMask = getMaskWithBit(arms, getCarveBitIndex(getEdgeIndex(0, 2)), true);
    const positionsOf = (geometry) => Array.from({length: geometry.getAttribute("position").count}, (_, i) => [0, 1, 2].map((axis) => geometry.getAttribute("position").getComponent(i, axis)));

    it("is closed, with unit normals, inside the unit cube", () =>
    {
        const geometry = generateBlockGeometry(lipMask, options);
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
        expectUnitCubeBounds(geometry);
        expectUnitNormals(geometry);
    });

    it("keeps the floors a lipRadius further from the edge than the mitred bend does", () =>
    {
        // the +Y floor lies at y = 0.4 (the gutter radius under the face) ; it reaches x = 0.5 - 0.1 - 0.1 with the lip and x = 0.5 - 0.1 without
        const reach = (geometry) => Math.max(...positionsOf(geometry).filter(([x, y]) => Math.abs(y - 0.4) < 1e-6 && x > 0).map(([x]) => x));
        expect(reach(generateBlockGeometry(arms, options))).toBeCloseTo(0.4, 5);
        expect(reach(generateBlockGeometry(lipMask, options))).toBeCloseTo(0.3, 5);
    });

    it("reaches the same arc at every slice, so the bend is a quarter circle of lipRadius around the corner of the floors", () =>
    {
        const geometry = generateBlockGeometry(lipMask, {...options, lipRadius: 0.1, lipSegments: 4});
        // the floor's slice (z = 0) : its arc points are at distance lipRadius from (0.5 - 0.2, 0.5 - 0.2)
        const onArc = positionsOf(geometry).filter(([x, y, z]) => Math.abs(z - 0.05) < 1e-6 && x > 0.3 - 1e-6 && y > 0.3 - 1e-6 && x < 0.4 + 1e-6 && y < 0.4 + 1e-6 && Math.abs(Math.hypot(x - 0.4, y - 0.4) - 0.1) < 1e-5);
        expect(onArc.length).toBeGreaterThanOrEqual(5);
    });

    it("is closed for a lip together with other arms and carves, and with other radii and segments", () =>
    {
        const more = getMaskWithBit(getMaskWithBit(lipMask, getArmBitIndex(4, 0), true), getArmBitIndex(1, 2), true);
        for(const settings of [{...options}, {...options, lipRadius: 0.2, lipSegments: 1}, {...options, lipSegments: 7}, {...options, troughWallFraction: 1, troughInsetFraction: 0}])
        {
            for(const mask of [lipMask, more])
            {
                for(const count of getEdgeUseCounts(generateBlockGeometry(mask, settings)).values())
                {
                    expect(count).toBe(2);
                }
            }
        }
    });

    it("is closed for every one of the 12 edges", () =>
    {
        for(let edge = 0; edge < 12; edge++)
        {
            const [faceF, faceG] = EDGES_FOR_TEST[edge];
            let mask = getMaskWithBit(0n, getArmBitIndex(faceF, getArmIndexFor(faceF, faceG)), true);
            mask = getMaskWithBit(mask, getArmBitIndex(faceG, getArmIndexFor(faceG, faceF)), true);
            mask = getMaskWithBit(mask, getCarveBitIndex(edge), true);
            for(const count of getEdgeUseCounts(generateBlockGeometry(mask, options)).values())
            {
                expect(count).toBe(2);
            }
        }
    });

    it("leaves a lipRadius of 0 as the mitred bend", () =>
    {
        const withZero = generateBlockGeometry(lipMask, {...options, lipRadius: 0});
        const mitred = generateBlockGeometry(arms, options);
        expect(withZero.getAttribute("position").count).toBe(mitred.getAttribute("position").count);
    });
});

describe("generateBlockGeometry, roundRadius far above what fits", () =>
{
    it("does not throw, and stays closed, for a round radius at or above 0.5 minus the gutter radius, with arms", () =>
    {
        const mask = getMaskWithBit(getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(4, 0), true), getArmBitIndex(4, 2), true), getArmBitIndex(0, 3), true);
        for(const roundRadius of [0.3, 0.4, 0.45, 0.5, 2])
        {
            const geometry = generateBlockGeometry(mask, {gutterRadius: 0.1, roundedEdges: [0, 5, 11], roundRadius});
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
        }
    });
});

describe("generateBlockGeometry with trough : tubes, the funnel", () =>
{
    const options = {gutterRadius: 0.1, segments: 4, tubeTaper: 0};
    const tubeMask = (...faces) => faces.reduce((mask, face) => getMaskWithBit(mask, getTubeBitIndex(face), true), 0n);
    const positionsOf = (geometry) => Array.from({length: geometry.getAttribute("position").count}, (_, i) => [0, 1, 2].map((axis) => geometry.getAttribute("position").getComponent(i, axis)));

    it("is closed, with unit normals, inside the unit cube, for a single tube", () =>
    {
        const geometry = generateBlockGeometry(tubeMask(4), options);
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
        expectUnitCubeBounds(geometry);
        expectUnitNormals(geometry);
    });

    it("draws a straight cylinder as wide as the tube radius, which is the gutter radius by default : the same radius from the face down to the cap", () =>
    {
        // a tube with nothing else on its face has no slope and no floor ring : every vertex below the face is at the tube radius
        const reach = (settings) =>
        {
            const inside = positionsOf(generateBlockGeometry(tubeMask(4), settings)).filter(([x, y, z]) => z < 0.5 - 1e-6 && Math.hypot(x, y) < 0.45);
            expect(inside.length).toBeGreaterThan(0);
            const radii = inside.map(([x, y]) => Math.hypot(x, y));
            return [Math.min(...radii), Math.max(...radii)];
        };
        expect(reach(options)[0]).toBeCloseTo(0.1, 5);
        expect(reach(options)[1]).toBeCloseTo(0.1, 5);
        expect(reach({...options, tubeRadiusFactor: 2.5})[1]).toBeCloseTo(0.25, 5);
        expect(reach({...options, gutterRadius: 0.12})[1]).toBeCloseTo(0.12, 5);
    });

    it("keeps the two radius factors apart : the funnel factor does not change a tube alone, and the tube factor does not change a funnel", () =>
    {
        const alone = tubeMask(4);
        const withArm = getMaskWithBit(alone, getArmBitIndex(4, 0), true);
        const key = (mask, settings) => JSON.stringify(Array.from(generateBlockGeometry(mask, settings).getAttribute("position").array, (value) => Math.round(value * 1e6)));
        expect(key(alone, {...options, funnelRadiusFactor: 2})).toBe(key(alone, options));
        expect(key(withArm, {...options, tubeRadiusFactor: 2})).toBe(key(withArm, options));
        expect(key(alone, {...options, tubeRadiusFactor: 2})).not.toBe(key(alone, options));
        expect(key(withArm, {...options, funnelRadiusFactor: 2})).not.toBe(key(withArm, options));
    });

    it("gets darker with depth : full brightness at the face, pitch black on the cap", () =>
    {
        const geometry = generateBlockGeometry(tubeMask(4), {...options, shaftDepth: 0.3});
        const position = geometry.getAttribute("position");
        const color = geometry.getAttribute("color");
        let cap = 0;
        for(let i = 0; i < position.count; i++)
        {
            const z = position.getZ(i);
            const inTube = Math.hypot(position.getX(i), position.getY(i)) < 0.11;
            if(!inTube){continue;}
            if(Math.abs(z - 0.5) < 1e-6 && color.getX(i) === 1){cap++;}
            if(z < 0.5 - 0.35){expect(color.getX(i)).toBe(0);}
        }
        expect(cap).toBeGreaterThan(0);
        // every vertex has a color, 1 outside the tube
        const outside = Array.from({length: position.count}, (_, i) => i).filter((i) => Math.hypot(position.getX(i), position.getY(i)) > 0.2);
        expect(outside.every((i) => color.getX(i) === 1)).toBe(true);
    });

    it("is closed for a tube on each face, for every pair of faces, and for all six", () =>
    {
        for(let face = 0; face < 6; face++)
        {
            for(const count of getEdgeUseCounts(generateBlockGeometry(tubeMask(face), options)).values())
            {
                expect(count).toBe(2);
            }
        }
        for(const faces of [[0, 1], [0, 2], [2, 3], [4, 5], [0, 1, 2, 3, 4, 5]])
        {
            for(const count of getEdgeUseCounts(generateBlockGeometry(tubeMask(...faces), options)).values())
            {
                expect(count).toBe(2);
            }
        }
    });

    it("is closed with arms on the tube's face, a carve bit, and a rounded edge", () =>
    {
        const withArm = getMaskWithBit(tubeMask(4), getArmBitIndex(4, 0), true);
        const withArms = getMaskWithBit(getMaskWithBit(withArm, getArmBitIndex(4, 2), true), getArmBitIndex(4, 3), true);
        const withLip = getMaskWithBit(getMaskWithBit(getMaskWithBit(tubeMask(0), getArmBitIndex(0, getArmIndexFor(0, 2)), true), getArmBitIndex(2, getArmIndexFor(2, 0)), true), getCarveBitIndex(getEdgeIndex(0, 2)), true);
        for(const [mask, settings] of [[withArm, options], [withArms, options], [withLip, options], [tubeMask(0, 2), {...options, roundedEdges: [getEdgeIndex(1, 3)]}]])
        {
            for(const count of getEdgeUseCounts(generateBlockGeometry(mask, settings)).values())
            {
                expect(count).toBe(2);
            }
        }
    });

    it("does not throw, and stays closed, when roundRadius is as large as it can be on a block with tubes", () =>
    {
        for(const roundRadius of [0.2, 0.3, 0.4, 0.5])
        {
            const geometry = generateBlockGeometry(tubeMask(0, 2, 4), {...options, roundedEdges: [getEdgeIndex(0, 2), getEdgeIndex(1, 4)], roundRadius});
            for(const count of getEdgeUseCounts(geometry).values())
            {
                expect(count).toBe(2);
            }
        }
    });
});

describe("generateBlockGeometry with trough : tubes, the shaft", () =>
{
    const options = {gutterRadius: 0.1, segments: 4, tubeTaper: 0};
    const tubeMask = (...faces) => faces.reduce((mask, face) => getMaskWithBit(mask, getTubeBitIndex(face), true), 0n);
    const positionsOf = (geometry) => Array.from({length: geometry.getAttribute("position").count}, (_, i) => [0, 1, 2].map((axis) => geometry.getAttribute("position").getComponent(i, axis)));
    const expectClosed = (geometry) =>
    {
        for(const count of getEdgeUseCounts(geometry).values())
        {
            expect(count).toBe(2);
        }
    };

    it("is closed for a single tube, with a cap at the shaft depth inside the shaft's radius", () =>
    {
        const geometry = generateBlockGeometry(tubeMask(4), options);
        expectClosed(geometry);
        expectUnitCubeBounds(geometry);
        expectUnitNormals(geometry);
        // the cylinder goes shaftDepth (0.3) below the floor level, but stops 0.02 short of touching the other shafts : the cap is at z = 0.5 - 0.38 = 0.12
        const onCap = positionsOf(geometry).filter(([x, y, z]) => Math.abs(z - 0.12) < 1e-6);
        expect(onCap.length).toBeGreaterThan(0);
        expect(Math.max(...onCap.map(([x, y]) => Math.hypot(x, y)))).toBeLessThan(0.15);
    });

    it("is closed for all 64 tube subsets", () =>
    {
        for(let bits = 0; bits < 64; bits++)
        {
            const faces = [0, 1, 2, 3, 4, 5].filter((face) => (bits >> face) & 1);
            expectClosed(generateBlockGeometry(tubeMask(...faces), options));
        }
    });

    it("is closed together with arms, carves, lips and rounded edges, over random masks", () =>
    {
        const random = createSeededRandom(11);
        for(let i = 0; i < 40; i++)
        {
            const mask = getRandomBaseMask(0.25, random, 0.4);
            const roundedEdges = Array.from({length: 12}, (unused, edge) => edge).filter(() => random() < 0.2);
            expectClosed(generateBlockGeometry(mask, {...options, roundedEdges}));
        }
    });

    it("stays closed with a thin floor, a large gutter radius, a different shaft depth and no slope", () =>
    {
        const mask = tubeMask(0, 2, 4);
        for(const settings of [{...options, troughInsetFraction: 0.9}, {...options, gutterRadius: 0.2}, {...options, shaftDepth: 0.01}, {...options, shaftDepth: 0.3}, {...options, troughWallFraction: 1, troughInsetFraction: 0}, {...options, tubeRadiusFactor: 1}, {...options, tubeRadiusFactor: 3.5}, {...options, tubeRadiusFactor: 4, roundedEdges: [getEdgeIndex(0, 2), getEdgeIndex(1, 4)], roundRadius: 0.4}, {...options, gutterRadius: 0.2, tubeRadiusFactor: 0.5}])
        {
            expectClosed(generateBlockGeometry(mask, settings));
        }
    });

    it("is closed for a tube with any set of arms on its face, at several funnel radii, and no wall of the cylinder is narrower than the funnel radius", () =>
    {
        for(const factor of [1, 1.6, 3])
        {
            for(let arms = 0; arms < 16; arms++)
            {
                let mask = tubeMask(4);
                for(let arm = 0; arm < 4; arm++)
                {
                    if((arms >> arm) & 1){mask = getMaskWithBit(mask, getArmBitIndex(4, arm), true);}
                }
                const geometry = generateBlockGeometry(mask, {...options, funnelRadiusFactor: factor});
                expectClosed(geometry);
                expectUnitCubeBounds(geometry);
                if(arms === 0){continue;}
                // the cap, at the cylinder's depth, is a ring of the funnel radius
                const capDepth = Math.min(0.1 + 0.3, 0.5 - 0.1 * factor - 0.02);
                const onCap = positionsOf(geometry).filter(([x, y, z]) => Math.abs(z - (0.5 - capDepth)) < 1e-6);
                expect(Math.max(...onCap.map(([x, y]) => Math.hypot(x, y)))).toBeCloseTo(0.1 * factor, 5);
            }
        }
    });

    it("tapers : the same radius at the mouth, the cap's radius reduced by the taper, closed with and without arms", () =>
    {
        for(const arms of [0, 1, 5])
        {
            let mask = tubeMask(4);
            for(let arm = 0; arm < 4; arm++)
            {
                if((arms >> arm) & 1){mask = getMaskWithBit(mask, getArmBitIndex(4, arm), true);}
            }
            const geometry = generateBlockGeometry(mask, {...options, tubeTaper: 0.4});
            expectClosed(geometry);
            expectUnitNormals(geometry);
            const capDepth = Math.min(0.1 + 0.3, 0.5 - 0.1 - 0.02);
            const onCap = positionsOf(geometry).filter(([x, y, z]) => Math.abs(z - (0.5 - capDepth)) < 1e-6);
            expect(Math.max(...onCap.map(([x, y]) => Math.hypot(x, y)))).toBeCloseTo(0.1 * 0.6, 5);
        }
    });

    it("keeps the shafts of opposite and adjacent faces apart", () =>
    {
        // nothing comes closer to the middle than the caps, which are 0.12 from it, and a shaft is narrower than that, so two shafts never touch
        const positions = positionsOf(generateBlockGeometry(tubeMask(0, 1, 2, 3, 4, 5), options));
        expect(Math.min(...positions.map((point) => Math.max(...point.map(Math.abs))))).toBeGreaterThanOrEqual(0.12 - 1e-6);
    });
});
