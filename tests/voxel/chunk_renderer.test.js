import {describe, it, expect} from "vitest";
import * as THREE from "three";
import {World} from "../../classes/voxel/world.js";
import {ChunkRenderer} from "../../classes/voxel/chunk_renderer.js";
import {getArmBitIndex, getMaskWithBit} from "../../classes/voxel/mask.js";

const armMask = (face, arm) => getMaskWithBit(0n, getArmBitIndex(face, arm), true);

function createSetup()
{
    const scene = new THREE.Scene();
    const world = new World();
    const renderer = new ChunkRenderer(scene, world, null, new THREE.MeshStandardMaterial());
    return {scene, world, renderer};
}

// what is drawn : the meshes in the scene, split into the instanced plain cubes and the blocks with their own mesh
function getDrawn(scene)
{
    const instanced = scene.children.filter((child) => child.isInstancedMesh);
    const own = scene.children.filter((child) => child.isMesh && !child.isInstancedMesh);
    return {instanced, own, plainCubeCount: instanced.reduce((total, mesh) => total + mesh.count, 0)};
}

describe("ChunkRenderer.rebuildBlock", () =>
{
    it("draws a block that was given an base mask as its own mesh, and takes it out of the plain cubes", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(1, 0, 0, 1);
        world.setBlock(2, 0, 0, 1);
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene).plainCubeCount).toBe(2);
        expect(getDrawn(scene).own.length).toBe(0);

        world.setBaseMask(2, 0, 0, armMask(4, 1));
        renderer.rebuildBlock(2, 0, 0);
        const drawn = getDrawn(scene);
        expect(drawn.plainCubeCount).toBe(1);
        expect(drawn.own.length).toBe(1);
        expect(drawn.own[0].position.toArray()).toEqual([2, 0, 0]);
    });

    it("replaces the mesh of a block whose mask changed, and frees the old geometry", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        const before = getDrawn(scene).own[0];
        let disposed = false;
        before.geometry.addEventListener("dispose", () => { disposed = true; });

        world.setBaseMask(0, 0, 0, armMask(4, 2));
        renderer.rebuildBlock(0, 0, 0);
        const own = getDrawn(scene).own;
        expect(own.length).toBe(1);
        expect(own[0]).not.toBe(before);
        expect(disposed).toBe(true);
    });

    it("turns a block with a mask back into a plain cube when its mask is cleared", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene).own.length).toBe(1);

        world.setBaseMask(0, 0, 0, 0n);
        renderer.rebuildBlock(0, 0, 0);
        const drawn = getDrawn(scene);
        expect(drawn.own.length).toBe(0);
        expect(drawn.plainCubeCount).toBe(1);
    });

    it("removes a block that became air, whether plain or with a mask", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);

        world.setBlock(0, 0, 0, 0);
        renderer.rebuildBlock(0, 0, 0);
        expect(getDrawn(scene).plainCubeCount).toBe(0);
        expect(getDrawn(scene).own.length).toBe(1);

        world.setBlock(1, 0, 0, 0);
        renderer.rebuildBlock(1, 0, 0);
        expect(getDrawn(scene).own.length).toBe(0);
        expect(scene.children.length).toBe(0);
    });

    it("draws a block placed after the chunk was built, in a chunk that had no blocks, at a negative position", () =>
    {
        const {scene, world, renderer} = createSetup();
        renderer.rebuildChunk(-1, -1, -1);
        expect(scene.children.length).toBe(0);

        world.setBlock(-3, -2, -1, 1);
        renderer.rebuildBlock(-3, -2, -1);
        expect(getDrawn(scene).plainCubeCount).toBe(1);

        world.setBaseMask(-3, -2, -1, armMask(4, 0));
        renderer.rebuildBlock(-3, -2, -1);
        expect(getDrawn(scene).own[0].position.toArray()).toEqual([-3, -2, -1]);
    });

    it("leaves other blocks' meshes alone", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBlock(3, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        world.setBaseMask(3, 0, 0, armMask(4, 0));
        renderer.rebuildChunk(0, 0, 0);
        const untouched = getDrawn(scene).own.find((mesh) => mesh.position.x === 3);

        world.setBaseMask(0, 0, 0, armMask(4, 2));
        renderer.rebuildBlock(0, 0, 0);
        expect(getDrawn(scene).own.find((mesh) => mesh.position.x === 3)).toBe(untouched);
    });
});

describe("ChunkRenderer.rebuildBlockAndNeighbours", () =>
{
    it("rebuilds the block and its 18 neighbours, and no block further away", () =>
    {
        const {scene, world, renderer} = createSetup();
        // a 5 by 5 by 5 block of masked blocks, around (2, 2, 2)
        for(let x = 0; x < 5; x++)
        {
            for(let y = 0; y < 5; y++)
            {
                for(let z = 0; z < 5; z++)
                {
                    world.setBlock(x, y, z, 1);
                    world.setBaseMask(x, y, z, armMask(4, 1));
                }
            }
        }
        renderer.rebuildChunk(0, 0, 0);
        const getMeshes = () => new Map(getDrawn(scene).own.map((mesh) => [mesh.position.toArray().join(","), mesh]));
        const before = getMeshes();
        expect(before.size).toBe(125);

        renderer.rebuildBlockAndNeighbours(2, 2, 2);
        const after = getMeshes();
        expect(after.size).toBe(125);

        let rebuilt = 0;
        for(const [key, mesh] of after)
        {
            const [x, y, z] = key.split(",").map(Number);
            const offsets = [x - 2, y - 2, z - 2];
            const nonZero = offsets.filter((offset) => offset !== 0).length;
            const near = offsets.every((offset) => Math.abs(offset) <= 1) && nonZero <= 2;
            expect(mesh !== before.get(key)).toBe(near);
            if(near){rebuilt++;}
        }
        // the block itself and 18 neighbours
        expect(rebuilt).toBe(19);
    });

    it("onBlockChanged does the same", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        const before = getDrawn(scene).own[0];

        world.setBaseMask(0, 0, 0, armMask(4, 0));
        renderer.onBlockChanged(0, 0, 0);
        const own = getDrawn(scene).own;
        // the changed block now has a mesh, and its neighbour at x = 1 was rebuilt
        expect(own.length).toBe(2);
        expect(own.find((mesh) => mesh.position.x === 1)).not.toBe(before);
    });
});
