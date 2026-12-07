import {describe, it, expect} from "vitest";
import * as THREE from "three";
import {MeshCache} from "../../classes/voxel/mesh_cache.js";
import {canonicalize, rotateMask, rotationMatrix, ROTATION_COUNT} from "../../classes/voxel/rotations.js";
import {EDGES} from "../../classes/voxel/cube_topology.js";
import {getRoundedEdgeList, getMaskWithoutRoundedEdgeBits} from "../../classes/voxel/rounded_edges.js";
import {getArmBitIndex, getCarveBitIndex, getMaskWithBit, getRandomBaseMask, getTubeBitIndex} from "../../classes/voxel/mask.js";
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

    it("gives two rotations of a mask with tubes the same geometry, and calls the generator once", () =>
    {
        const {generator, calls} = makeCountingGenerator();
        const cache = new MeshCache(generator);
        const tubes = getMaskWithBit(getMaskWithBit(oneArm, getTubeBitIndex(0), true), getTubeBitIndex(3), true);
        const first = cache.get(tubes);
        const second = cache.get(rotateMask(tubes, 17));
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

describe("MeshCache with rounded edges", () =>
{
    const upperXMinus = EDGES.findIndex(([a, b]) => a === 1 && b === 2);
    const upperZPlus = EDGES.findIndex(([a, b]) => a === 2 && b === 4);

    it("returns a geometry for a block with only a rounded edge, not the plain cube, and generates it with the edge list", () =>
    {
        const calls = [];
        const cache = new MeshCache((mask, roundedEdges) => { calls.push({mask, roundedEdges}); return new THREE.BufferGeometry(); });
        const plain = cache.get(0n).geometry;
        const {geometry} = cache.get(0n, 1 << upperXMinus);
        expect(geometry).not.toBe(plain);
        expect(calls.length).toBe(1);
        expect(calls[0].mask).toBe(0n);
        expect(calls[0].roundedEdges.length).toBe(1);
    });

    it("shares one geometry between rounded edges that are rotations of each other, and not between different shapes", () =>
    {
        const calls = [];
        const cache = new MeshCache(() => { calls.push(1); return new THREE.BufferGeometry(); });
        const first = cache.get(0n, 1 << upperXMinus);
        const second = cache.get(0n, 1 << upperZPlus);
        expect(second.geometry).toBe(first.geometry);
        expect(calls.length).toBe(1);
        const both = cache.get(0n, (1 << upperXMinus) | (1 << upperZPlus));
        expect(both.geometry).not.toBe(first.geometry);
        expect(cache.size).toBe(2);
    });

    it("draws a cached geometry turned by its rotation the same as the geometry made for the block itself", () =>
    {
        // the positions, the area and the volume of a geometry, after a rotation matrix
        const measure = (geometry, matrix) =>
        {
            const position = geometry.getAttribute("position");
            const index = geometry.index.array;
            const point = (i) =>
            {
                const v = [position.getX(i), position.getY(i), position.getZ(i)];
                return [0, 1, 2].map((row) => matrix[row * 3] * v[0] + matrix[row * 3 + 1] * v[1] + matrix[row * 3 + 2] * v[2]);
            };
            const positions = new Set();
            for(let i = 0; i < position.count; i++){positions.add(point(i).map((c) => (Math.round(c * 1e4) / 1e4 + 0).toFixed(4)).join(","));}
            let area = 0;
            let volume = 0;
            for(let t = 0; t < index.length; t += 3)
            {
                const [a, b, c] = [point(index[t]), point(index[t + 1]), point(index[t + 2])];
                const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
                const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
                area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
                volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
            }
            return {positions, area, volume};
        };
        const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
        const random = createSeededRandom(31);
        const cache = new MeshCache();
        for(let attempt = 0; attempt < 40; attempt++)
        {
            const edgeBits = attempt % 4 === 0 ? 0 : Math.floor(random() * 4096);
            const edges = getRoundedEdgeList(edgeBits);
            const mask = getMaskWithoutRoundedEdgeBits(getRandomBaseMask(0.15, random), edges);
            if(mask === 0n && edgeBits === 0){continue;}
            const {geometry, rotation} = cache.get(mask, edgeBits);
            const direct = measure(generateBlockGeometry(mask, {roundedEdges: edges}), identity);
            const turned = measure(geometry, rotationMatrix(rotation));
            expect(turned.positions).toEqual(direct.positions);
            expect(turned.area).toBeCloseTo(direct.area, 6);
            expect(turned.volume).toBeCloseTo(direct.volume, 6);
        }
    });
});

describe("MeshCache.clear", () =>
{
    it("forgets the shapes, disposes their geometries, and generates again on the next get", () =>
    {
        const {generator, calls} = makeCountingGenerator();
        const cache = new MeshCache(generator);
        const first = cache.get(oneArm).geometry;
        let disposed = 0;
        first.addEventListener("dispose", () => { disposed++; });
        cache.clear();
        expect(cache.size).toBe(0);
        expect(disposed).toBe(1);
        const second = cache.get(oneArm).geometry;
        expect(calls.length).toBe(2);
        expect(second).not.toBe(first);
    });

    it("keeps the shared plain cube", () =>
    {
        const cache = new MeshCache(makeCountingGenerator().generator);
        const plain = cache.get(0n).geometry;
        let disposed = 0;
        plain.addEventListener("dispose", () => { disposed++; });
        cache.clear();
        expect(cache.get(0n).geometry).toBe(plain);
        expect(disposed).toBe(0);
    });

    it("uses the generator's new settings afterwards", () =>
    {
        let settings = {gutterRadius: 0.1};
        const cache = new MeshCache((mask) => generateBlockGeometry(mask, {...settings}));
        const before = cache.get(oneArm).geometry.getAttribute("position").count;
        settings = {gutterRadius: 0.1, segments: 8, style: "shell"};
        cache.clear();
        expect(cache.get(oneArm).geometry.getAttribute("position").count).not.toBe(before);
    });
});
