import {describe, it, expect} from "vitest";
import * as THREE from "three";
import {World} from "../../classes/voxel/world.js";
import {planChunkInstances} from "../../classes/voxel/instance_plan.js";
import {MeshCache} from "../../classes/voxel/mesh_cache.js";
import {canonicalize} from "../../classes/voxel/rotations.js";
import {computeCombinedMask} from "../../classes/voxel/combined_mask.js";
import {getArmBitIndex, getMaskWithBit} from "../../classes/voxel/mask.js";

const armMask = (face, arm) => getMaskWithBit(0n, getArmBitIndex(face, arm), true);

describe("planChunkInstances", () =>
{
    it("has no entries for an empty chunk", () =>
    {
        expect(planChunkInstances(new World(), 0, 0, 0)).toEqual([]);
    });

    it("has one entry with key 0n and rotation 0 for a plain solid block", () =>
    {
        const world = new World();
        world.setBlock(3, 4, 5, 1);
        expect(planChunkInstances(world, 0, 0, 0)).toEqual([{x: 3, y: 4, z: 5, key: 0n, rotation: 0}]);
    });

    it("has the canonical key and rotation of the combined mask for a block with an arm", () =>
    {
        const world = new World();
        world.setBlock(1, 2, 3, 1);
        world.setBaseMask(1, 2, 3, armMask(4, 1));
        const {key, rotation} = canonicalize(computeCombinedMask(world, 1, 2, 3));
        expect(planChunkInstances(world, 0, 0, 0)).toEqual([{x: 1, y: 2, z: 3, key, rotation}]);
    });

    it("uses the combined mask, so a covered arm gives a plain entry", () =>
    {
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(0, 2));
        world.setBlock(1, 0, 0, 1);
        const entries = planChunkInstances(world, 0, 0, 0);
        expect(entries.length).toBe(2);
        expect(entries.every((entry) => entry.key === 0n && entry.rotation === 0)).toBe(true);
    });

    it("gives the same key to two blocks whose arms are rotations of each other", () =>
    {
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        world.setBlock(5, 0, 0, 1);
        world.setBaseMask(5, 0, 0, armMask(0, 1));
        const [first, second] = planChunkInstances(world, 0, 0, 0);
        expect(first.key).toBe(second.key);
        expect(first.rotation).not.toBe(second.rotation);
    });

    it("lists only the blocks of the chunk asked for, at negative positions too", () =>
    {
        const world = new World();
        world.setBlock(-1, 0, 0, 1);
        world.setBlock(0, 0, 0, 1);
        expect(planChunkInstances(world, -1, 0, 0)).toEqual([{x: -1, y: 0, z: 0, key: 0n, rotation: 0}]);
        expect(planChunkInstances(world, 0, 0, 0)).toEqual([{x: 0, y: 0, z: 0, key: 0n, rotation: 0}]);
    });

    it("never invokes the generator for a world of only plain blocks, run through a mesh cache", () =>
    {
        const world = new World();
        for(let x = 0; x < 4; x++){world.setBlock(x, 0, 0, 1);}
        let calls = 0;
        const cache = new MeshCache(() => { calls++; return new THREE.BufferGeometry(); });
        for(const entry of planChunkInstances(world, 0, 0, 0)){cache.get(entry.key);}
        expect(calls).toBe(0);
    });
});

describe("planChunkInstances with rounded edges", () =>
{
    it("gives a block with only a rounded edge a key that is not 0n, the same key for rotated edges", () =>
    {
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, 1 << 4);
        world.setBlock(5, 0, 0, 1);
        world.setRoundedEdges(5, 0, 0, 1 << 7);
        const [first, second] = planChunkInstances(world, 0, 0, 0);
        expect(first.key).not.toBe(0n);
        expect(second.key).toBe(first.key);
    });

    it("uses the effective edges : a neighbour that undoes the rounding gives a plain entry", () =>
    {
        const world = new World();
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, 1 << 4);
        world.setBlock(0, 1, 0, 1);
        const entry = planChunkInstances(world, 0, 0, 0).find((candidate) => candidate.y === 0);
        expect(entry).toEqual({x: 0, y: 0, z: 0, key: 0n, rotation: 0});
    });
});
