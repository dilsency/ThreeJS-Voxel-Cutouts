import {describe, it, expect} from "vitest";
import {FACE_NORMALS, getArmDirection, getArmTargetFace} from "../../classes/voxel/cube_topology.js";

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
