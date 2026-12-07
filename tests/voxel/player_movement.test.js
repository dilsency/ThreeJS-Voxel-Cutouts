import {describe, it, expect} from "vitest";
import {World} from "../../classes/voxel/world.js";
import {snapToAxis, tryStep, findFreeCell} from "../../classes/voxel/player_movement.js";

describe("snapToAxis", () =>
{
    it("picks the dominant axis with its sign", () =>
    {
        expect(snapToAxis(0.2, 0.1, -0.9)).toEqual([0, 0, -1]);
        expect(snapToAxis(0.9, 0.1, 0.3)).toEqual([1, 0, 0]);
        expect(snapToAxis(0.1, -0.8, 0.3)).toEqual([0, -1, 0]);
    });
    it("ignores y when only horizontal", () =>
    {
        expect(snapToAxis(0.1, 5, 0.3, true)).toEqual([0, 0, 1]);
    });
});

describe("tryStep", () =>
{
    it("moves one cell through air and stops at a solid block", () =>
    {
        const world = new World();
        world.setBlock(0, 0, 2, 1);
        expect(tryStep(world, [0, 0, 0], [0, 0, 1])).toEqual([0, 0, 1]);
        expect(tryStep(world, [0, 0, 1], [0, 0, 1])).toBeNull();
    });
});

describe("findFreeCell", () =>
{
    it("goes up to the first air cell", () =>
    {
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setBlock(0, 1, 0, 1);
        expect(findFreeCell(world, 0, 0)).toEqual([0, 2, 0]);
    });
});
