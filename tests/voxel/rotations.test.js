import {describe, it, expect} from "vitest";
import {ROTATION_COUNT, rotateMask, canonicalize, rotationMatrix, combineShape, splitShape} from "../../classes/voxel/rotations.js";
import {FACE_NORMALS, EDGES, getArmDirection, getArmIndexFor, getEdgeIndex} from "../../classes/voxel/cube_topology.js";
import {getArmBitIndex, getCarveBitIndex, getMaskWithBit, getRandomBaseMask} from "../../classes/voxel/mask.js";
import {createSeededRandom} from "./seeded_random.js";

const popcount = (mask) =>
{
    let count = 0;
    for(let bit = 0; bit < 42; bit++){count += Number((mask >> BigInt(bit)) & 1n);}
    return count;
};
const multiply = (m, v) => [0, 1, 2].map((row) => m[row * 3] * v[0] + m[row * 3 + 1] * v[1] + m[row * 3 + 2] * v[2]);
const determinant = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);

const tubeMask = (0b100101n);
const oneArm = getMaskWithBit(0n, getArmBitIndex(2, 1), true);
const armAndCarve = getMaskWithBit(getMaskWithBit(0n, getArmBitIndex(0, 2), true), getCarveBitIndex(4), true);

describe("rotations", () =>
{
    it("has 24 rotations, and rotation 0 is the identity", () =>
    {
        expect(ROTATION_COUNT).toBe(24);
        expect(rotationMatrix(0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
        const random = createSeededRandom(1);
        for(let attempt = 0; attempt < 20; attempt++)
        {
            const mask = getRandomBaseMask(0.4, random);
            expect(rotateMask(mask, 0)).toBe(mask);
        }
    });

    it("has 24 different proper rotation matrices", () =>
    {
        const seen = new Set();
        for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
        {
            const matrix = rotationMatrix(rotation);
            expect(determinant(matrix)).toBe(1);
            seen.add(matrix.join(","));
        }
        expect(seen.size).toBe(24);
    });

    it("keeps the number of set bits, and is different from the identity for the other 23 rotations on a single arm", () =>
    {
        const turned = new Set();
        for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
        {
            expect(popcount(rotateMask(armAndCarve, rotation))).toBe(2);
            turned.add(rotateMask(oneArm, rotation));
        }
        // a single arm has no symmetry of its own : all 24 turns are different arms
        expect(turned.size).toBe(24);
    });

    it("moves every arm the way the matrix moves its direction", () =>
    {
        for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
        {
            const matrix = rotationMatrix(rotation);
            for(let face = 0; face < 6; face++)
            {
                for(let arm = 0; arm < 4; arm++)
                {
                    const turned = rotateMask(getMaskWithBit(0n, getArmBitIndex(face, arm), true), rotation);
                    const turnedFace = FACE_NORMALS.findIndex((normal) => normal.join(",") === multiply(matrix, FACE_NORMALS[face]).join(","));
                    const expectedDirection = multiply(matrix, getArmDirection(face, arm));
                    const turnedArm = [0, 1, 2, 3].find((candidate) => getArmDirection(turnedFace, candidate).join(",") === expectedDirection.join(","));
                    expect(turned).toBe(1n << BigInt(getArmBitIndex(turnedFace, turnedArm)));
                }
            }
        }
    });

    it("moves every carve bit to the edge between the turned faces", () =>
    {
        for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
        {
            const matrix = rotationMatrix(rotation);
            const turnedFace = (face) => FACE_NORMALS.findIndex((normal) => normal.join(",") === multiply(matrix, FACE_NORMALS[face]).join(","));
            for(let edge = 0; edge < EDGES.length; edge++)
            {
                const [faceA, faceB] = EDGES[edge];
                const expected = getEdgeIndex(turnedFace(faceA), turnedFace(faceB));
                expect(rotateMask(1n << BigInt(getCarveBitIndex(edge)), rotation)).toBe(1n << BigInt(getCarveBitIndex(expected)));
            }
        }
    });

    it("keeps an arm toward a face an arm toward that face's turned face", () =>
    {
        // the arm on face 0 toward face 2 : after any rotation it is the arm on the turned face 0 toward the turned face 2
        for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
        {
            const matrix = rotationMatrix(rotation);
            const turnedFace = (face) => FACE_NORMALS.findIndex((normal) => normal.join(",") === multiply(matrix, FACE_NORMALS[face]).join(","));
            const turned = rotateMask(getMaskWithBit(0n, getArmBitIndex(0, getArmIndexFor(0, 2)), true), rotation);
            expect(turned).toBe(1n << BigInt(getArmBitIndex(turnedFace(0), getArmIndexFor(turnedFace(0), turnedFace(2)))));
        }
    });
});

describe("canonicalize", () =>
{
    it("gives the same key for all 24 rotations of a mask", () =>
    {
        for(const mask of [tubeMask, oneArm, armAndCarve])
        {
            const key = canonicalize(mask).key;
            for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
            {
                expect(canonicalize(rotateMask(mask, rotation)).key).toBe(key);
            }
        }
    });

    it("returns the rotation that turns the key back into the mask", () =>
    {
        const random = createSeededRandom(7);
        const masks = [0n, tubeMask, oneArm, armAndCarve];
        for(let attempt = 0; attempt < 60; attempt++){masks.push(getRandomBaseMask(0.3, random));}
        for(const mask of masks)
        {
            const {key, rotation} = canonicalize(mask);
            expect(rotateMask(key, rotation)).toBe(mask);
        }
    });

    it("has a key that is the smallest of the 24 rotations", () =>
    {
        const random = createSeededRandom(11);
        for(let attempt = 0; attempt < 30; attempt++)
        {
            const mask = getRandomBaseMask(0.3, random);
            const {key} = canonicalize(mask);
            for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
            {
                expect(key <= rotateMask(mask, rotation)).toBe(true);
            }
        }
    });

    it("finds exactly 10 different shapes among the 64 masks of tubes only", () =>
    {
        const keys = new Set();
        for(let mask = 0n; mask < 64n; mask++){keys.add(canonicalize(mask).key);}
        expect(keys.size).toBe(10);
    });

    it("shares one key between a single arm in all 24 places", () =>
    {
        const keys = new Set();
        for(let face = 0; face < 6; face++)
        {
            for(let arm = 0; arm < 4; arm++){keys.add(canonicalize(getMaskWithBit(0n, getArmBitIndex(face, arm), true)).key);}
        }
        expect(keys.size).toBe(1);
    });

    it("shares one key between the 12 carve bits, and the empty mask is its own key", () =>
    {
        const keys = new Set();
        for(let edge = 0; edge < EDGES.length; edge++){keys.add(canonicalize(1n << BigInt(getCarveBitIndex(edge))).key);}
        expect(keys.size).toBe(1);
        expect(canonicalize(0n)).toEqual({key: 0n, rotation: 0});
    });
});

describe("rotations of a shape with rounded edges", () =>
{
    const upperXMinus = EDGES.findIndex(([a, b]) => a === 1 && b === 2);

    it("splits what it combines", () =>
    {
        const mask = armAndCarve;
        expect(splitShape(combineShape(mask, 0b101001))).toEqual({mask, roundedEdgeBits: 0b101001});
        expect(combineShape(mask)).toBe(mask);
    });

    it("moves a rounded edge to the edge between the turned faces, as it does a carve bit", () =>
    {
        for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
        {
            const matrix = rotationMatrix(rotation);
            const turnedFace = (face) => FACE_NORMALS.findIndex((normal) => normal.join(",") === multiply(matrix, FACE_NORMALS[face]).join(","));
            for(let edge = 0; edge < EDGES.length; edge++)
            {
                const [faceA, faceB] = EDGES[edge];
                const expected = getEdgeIndex(turnedFace(faceA), turnedFace(faceB));
                const turned = rotateMask(combineShape(0n, 1 << edge), rotation);
                expect(splitShape(turned)).toEqual({mask: 0n, roundedEdgeBits: 1 << expected});
            }
        }
    });

    it("gives the same key for all 24 rotations of a shape, and a rotation that restores it", () =>
    {
        const random = createSeededRandom(21);
        for(let attempt = 0; attempt < 20; attempt++)
        {
            const shape = combineShape(getRandomBaseMask(0.2, random), Math.floor(random() * 4096));
            const {key, rotation} = canonicalize(shape);
            expect(rotateMask(key, rotation)).toBe(shape);
            for(let turn = 0; turn < ROTATION_COUNT; turn++)
            {
                expect(canonicalize(rotateMask(shape, turn)).key).toBe(key);
            }
        }
    });

    it("finds 1 key for a single rounded edge in any of the 12 places, and it is not the key of a plain cube", () =>
    {
        const keys = new Set();
        for(let edge = 0; edge < EDGES.length; edge++){keys.add(canonicalize(combineShape(0n, 1 << edge)).key);}
        expect(keys.size).toBe(1);
        expect(canonicalize(combineShape(0n, 1 << upperXMinus)).key).not.toBe(0n);
    });

    it("keeps the arms and the rounded edges together : an arm and an edge in a fixed relation stay in it", () =>
    {
        // the arm on the +Y face toward -X exits through the edge between +Y and -X : with that edge rounded too, every rotation keeps the arm on the rounded edge
        const arm = getArmBitIndex(2, getArmIndexFor(2, 1));
        const shape = combineShape(getMaskWithBit(0n, arm, true), 1 << upperXMinus);
        const keys = new Set();
        for(let rotation = 0; rotation < ROTATION_COUNT; rotation++){keys.add(canonicalize(rotateMask(shape, rotation)).key);}
        expect(keys.size).toBe(1);
        // the same arm with a different rounded edge is another shape
        const other = combineShape(getMaskWithBit(0n, arm, true), 1 << EDGES.findIndex(([a, b]) => a === 0 && b === 3));
        expect(canonicalize(other).key).not.toBe(canonicalize(shape).key);
    });
});
