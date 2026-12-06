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
        const {world, renderer} = createSetup();
        // a 5 by 5 by 5 block of solid blocks, around (2, 2, 2)
        for(let x = 0; x < 5; x++)
        {
            for(let y = 0; y < 5; y++)
            {
                for(let z = 0; z < 5; z++)
                {
                    world.setBlock(x, y, z, 1);
                }
            }
        }
        renderer.rebuildChunk(0, 0, 0);

        // record which blocks are rebuilt
        const calls = [];
        const original = renderer.rebuildBlock.bind(renderer);
        renderer.rebuildBlock = (x, y, z) => { calls.push([x, y, z].join(",")); original(x, y, z); };
        renderer.rebuildBlockAndNeighbours(2, 2, 2);

        // the block itself and 18 neighbours : offsets with one or two non-zero components, no corners
        const expected = [];
        for(let dx = -1; dx <= 1; dx++)
        {
            for(let dy = -1; dy <= 1; dy++)
            {
                for(let dz = -1; dz <= 1; dz++)
                {
                    const nonZero = [dx, dy, dz].filter((offset) => offset !== 0).length;
                    if(nonZero <= 2){expected.push([2 + dx, 2 + dy, 2 + dz].join(","));}
                }
            }
        }
        expect(calls.length).toBe(19);
        expect([...calls].sort()).toEqual(expected.sort());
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

describe("ChunkRenderer, covered faces", () =>
{
    it("draws a block's arms as cutouts while its face is open, and as a plain cube when its only arms are covered", () =>
    {
        const {scene, world, renderer} = createSetup();
        // an arm on the +X face (face 0, arm 2)
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(0, 2));
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene).own.length).toBe(1);

        // a block placed next to it, on the +X side, covers the face : the neighbour call redraws the covered block
        world.setBlock(1, 0, 0, 1);
        renderer.onBlockChanged(1, 0, 0);
        const drawn = getDrawn(scene);
        expect(drawn.own.length).toBe(0);
        expect(drawn.plainCubeCount).toBe(2);
        // the arm is still in the base mask
        expect(world.getBaseMask(0, 0, 0)).toBe(armMask(0, 2));
    });

    it("draws the cutouts again when the covering block is removed", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(0, 2));
        world.setBlock(1, 0, 0, 1);
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene).own.length).toBe(0);

        world.setBlock(1, 0, 0, 0);
        renderer.onBlockChanged(1, 0, 0);
        const drawn = getDrawn(scene);
        expect(drawn.own.length).toBe(1);
        expect(drawn.plainCubeCount).toBe(0);
    });

    it("leaves out the arms on both blocks that have arms on the face they share", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(0, 2));
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, armMask(1, 3));
        renderer.rebuildChunk(0, 0, 0);

        const drawn = getDrawn(scene);
        expect(drawn.own.length).toBe(0);
        expect(drawn.plainCubeCount).toBe(2);
    });

    it("keeps the cutouts on the faces that are not covered", () =>
    {
        const {scene, world, renderer} = createSetup();
        // arms on the +X face (covered by the block at x = 1) and on the +Z face (open)
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, getMaskWithBit(armMask(0, 2), getArmBitIndex(4, 1), true));
        world.setBlock(1, 0, 0, 1);
        renderer.rebuildChunk(0, 0, 0);

        const own = getDrawn(scene).own;
        expect(own.length).toBe(1);
        // the open face's arm still cuts the block : a plain cube would have 12 triangles
        expect(own[0].geometry.index.count / 3).toBeGreaterThan(12);
    });
});

describe("ChunkRenderer, gutter material", () =>
{
    it("draws a block's faces with the first material and its gutters with the second", () =>
    {
        const scene = new THREE.Scene();
        const world = new World();
        const faceMaterial = new THREE.MeshStandardMaterial();
        const gutterMaterial = new THREE.MeshStandardMaterial();
        const renderer = new ChunkRenderer(scene, world, null, faceMaterial, gutterMaterial);
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene).own[0].material).toEqual([faceMaterial, gutterMaterial, gutterMaterial, gutterMaterial, gutterMaterial]);
    });

    it("uses the one material for both when no gutter material is given", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        const [first, second] = getDrawn(scene).own[0].material;
        expect(first).toBe(second);
    });
});

describe("ChunkRenderer with rounded edges", () =>
{
    it("draws a block that asks for a rounded edge as its own mesh, and takes it back into the plain cubes when a neighbour undoes the rounding", () =>
    {
        const {scene, world, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, 1 << 4);
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene).own.length).toBe(1);
        expect(getDrawn(scene).plainCubeCount).toBe(0);

        // a block above covers the +Y face of the rounded edge
        world.setBlock(0, 1, 0, 1);
        renderer.onBlockChanged(0, 1, 0);
        expect(getDrawn(scene).own.length).toBe(0);
        expect(getDrawn(scene).plainCubeCount).toBe(2);

        // and removing it brings the rounding back
        world.setBlock(0, 1, 0, 0);
        renderer.onBlockChanged(0, 1, 0);
        expect(getDrawn(scene).own.length).toBe(1);
        expect(getDrawn(scene).plainCubeCount).toBe(0);
    });
});
