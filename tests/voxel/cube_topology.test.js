import {describe, it, expect} from "vitest";
import {FACE_NORMALS, EDGES, getArmDirection, getArmTargetFace, getArmIndexFor, getEdgeIndex} from "../../classes/voxel/cube_topology.js";
import {getCarveBitIndex} from "../../classes/voxel/mask.js";

describe("FACE_NORMALS", () =>
{
    it("lists the six face normals in the order +X, -X, +Y, -Y, +Z, -Z", () =>
    {
        expect(FACE_NORMALS).toEqual([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]);
    });
});

describe("getArmDirection", () =>
{
    it("orders the arms of a face as +u, -u, +v, -v over the two other axes in ascending order", () =>
    {
        // face 0 (+X) : the other axes are Y and Z
        expect(getArmDirection(0, 0)).toEqual([0, 1, 0]);
        expect(getArmDirection(0, 3)).toEqual([0, 0, -1]);
        // face 2 (+Y) : the other axes are X and Z
        expect(getArmDirection(2, 1)).toEqual([-1, 0, 0]);
        // face 4 (+Z) : the other axes are X and Y ; arm 3 is -Y
        expect(getArmDirection(4, 3)).toEqual([0, -1, 0]);
    });
});

describe("EDGES and getEdgeIndex", () =>
{
    it("lists the 12 edges as pairs of faces on different axes, and finds each one in either order", () =>
    {
        expect(EDGES.length).toBe(12);
        for(let index = 0; index < 12; index++)
        {
            const [faceA, faceB] = EDGES[index];
            expect(Math.floor(faceA / 2)).not.toBe(Math.floor(faceB / 2));
            expect(getEdgeIndex(faceA, faceB)).toBe(index);
            expect(getEdgeIndex(faceB, faceA)).toBe(index);
        }
        // the plan's example : the +Y and -Z edge
        expect(EDGES[getEdgeIndex(2, 5)]).toEqual([2, 5]);
    });

    it("gives the carve bits 30 to 41", () =>
    {
        expect(getCarveBitIndex(0)).toBe(30);
        expect(getCarveBitIndex(11)).toBe(41);
    });
});

describe("getArmIndexFor", () =>
{
    it("is the inverse of getArmTargetFace", () =>
    {
        for(let face = 0; face < 6; face++)
        {
            for(let arm = 0; arm < 4; arm++)
            {
                expect(getArmIndexFor(face, getArmTargetFace(face, arm))).toBe(arm);
            }
        }
    });
});

describe("getArmTargetFace", () =>
{
    it("gives the face an arm leads toward", () =>
    {
        expect(getArmTargetFace(0, 0)).toBe(2);
        expect(getArmTargetFace(2, 1)).toBe(1);
        expect(getArmTargetFace(4, 0)).toBe(0);
        expect(getArmTargetFace(4, 1)).toBe(1);
    });
});
