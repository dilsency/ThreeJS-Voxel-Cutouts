import {describe, it, expect} from "vitest";
import * as THREE from "three";
import {MeshCache} from "../../classes/voxel/mesh_cache.js";
import {canonicalize, rotateMask, ROTATION_COUNT} from "../../classes/voxel/rotations.js";
import {getArmBitIndex, getCarveBitIndex, getMaskWithBit, getRandomBaseMask} from "../../classes/voxel/mask.js";
import {generateBlockGeometry} from "../../classes/voxel/block_geometry.js";
import {createSeededRandom} from "./seeded_random.js";

// a generator that counts its calls and remembers what it was asked for
const makeCountingGenerator = () =>
{
    const calls = [];
    const generator = (mask) =>
    {
        calls.push(mask);
        return new THREE.BufferGeometry();
    };
    return {generator, calls};
};

const oneArm = getMaskWithBit(0n, getArmBitIndex(2, 1), true);
const otherShape = getMaskWithBit(0n, getCarveBitIndex(4), true);

describe("MeshCache", () =>
{
    it("gives two masks that are rotations of each other the same geometry, and calls the generator once", () =>
    {
        const {generator, calls} = makeCountingGenerator();
        const cache = new MeshCache(generator);
        const first = cache.get(oneArm);
        const second = cache.get(rotateMask(oneArm, 13));
        expect(second.geometry).toBe(first.geometry);
        expect(calls.length).toBe(1);
    });

    it("calls the generator twice for two unrelated masks, and size is 2", () =>
    {
        const {generator, calls} = makeCountingGenerator();
        const cache = new MeshCache(generator);
        expect(cache.size).toBe(0);
        const first = cache.get(oneArm);
        const second = cache.get(otherShape);
        expect(second.geometry).not.toBe(first.geometry);
        expect(calls.length).toBe(2);
        expect(cache.size).toBe(2);
    });

    it("returns the geometry of the canonical key, and the rotation that restores the mask", () =>
    {
        const {generator, calls} = makeCountingGenerator();
        const cache = new MeshCache(generator);
        const random = createSeededRandom(5);
        for(let attempt = 0; attempt < 20; attempt++)
        {
            const mask = getRandomBaseMask(0.3, random);
            if(mask === 0n){continue;}
            const {rotation} = cache.get(mask);
            const {key} = canonicalize(mask);
            expect(calls).toContain(key);
            expect(rotateMask(key, rotation)).toBe(mask);
        }
    });

    it("generates each shape once, for all 24 rotations of a mask, and returns a rotation for each", () =>
    {
        const {generator, calls} = makeCountingGenerator();
        const cache = new MeshCache(generator);
        const geometries = new Set();
        for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
        {
            const turned = rotateMask(oneArm, rotation);
            const result = cache.get(turned);
            geometries.add(result.geometry);
            expect(rotateMask(canonicalize(turned).key, result.rotation)).toBe(turned);
        }
        expect(geometries.size).toBe(1);
        expect(calls.length).toBe(1);
        expect(cache.size).toBe(1);
    });

    it("returns the same result again for the same mask", () =>
    {
        const {generator, calls} = makeCountingGenerator();
        const cache = new MeshCache(generator);
        expect(cache.get(oneArm)).toEqual(cache.get(oneArm));
        expect(calls.length).toBe(1);
    });

    it("returns a shared plain cube for the empty mask without calling the generator, and does not count it", () =>
    {
        const {generator, calls} = makeCountingGenerator();
        const cache = new MeshCache(generator);
        const first = cache.get(0n);
        const second = cache.get(0n);
        expect(calls.length).toBe(0);
        expect(cache.size).toBe(0);
        expect(first.rotation).toBe(0);
        expect(second.geometry).toBe(first.geometry);
        const box = new THREE.Box3().setFromBufferAttribute(first.geometry.getAttribute("position"));
        expect(box.min.toArray()).toEqual([-0.5, -0.5, -0.5]);
        expect(box.max.toArray()).toEqual([0.5, 0.5, 0.5]);
    });

    it("uses the real block generator by default", () =>
    {
        const cache = new MeshCache();
        const {geometry} = cache.get(oneArm);
        expect(geometry.index.count).toBe(generateBlockGeometry(canonicalize(oneArm).key).index.count);
    });
});
