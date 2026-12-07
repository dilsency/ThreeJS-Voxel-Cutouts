import {describe, it, expect} from "vitest";
import * as THREE from "three";
import {World} from "../../classes/voxel/world.js";
import {ChunkRenderer} from "../../classes/voxel/chunk_renderer.js";
import {MeshCache} from "../../classes/voxel/mesh_cache.js";
import {getArmBitIndex, getMaskWithBit} from "../../classes/voxel/mask.js";
import {EDGES} from "../../classes/voxel/cube_topology.js";
import {canonicalize, rotateMask, rotationMatrix} from "../../classes/voxel/rotations.js";

const armMask = (face, arm) => getMaskWithBit(0n, getArmBitIndex(face, arm), true);

function createSetup()
{
    const scene = new THREE.Scene();
    const world = new World();
    const cache = new MeshCache();
    const renderer = new ChunkRenderer(scene, world, cache, new THREE.MeshStandardMaterial());
    return {scene, world, cache, renderer};
}

// what is drawn : the instanced meshes (the plain cubes, and one for each shape with channels) and the blocks with a mesh of their own
function getDrawn(scene, cache)
{
    const plainGeometry = cache.get(0n).geometry;
    const instanced = scene.children.filter((child) => child.isInstancedMesh);
    const plain = instanced.filter((mesh) => mesh.geometry === plainGeometry);
    const shapes = instanced.filter((mesh) => mesh.geometry !== plainGeometry);
    const own = scene.children.filter((child) => child.isMesh && !child.isInstancedMesh);
    const count = (meshes) => meshes.reduce((total, mesh) => total + mesh.count, 0);
    return {instanced, shapes, own, plainCubeCount: count(plain), shapedBlockCount: count(shapes)};
}

// the position of an instance : the translation part of its matrix
function getInstancePosition(mesh, index)
{
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(index, matrix);
    return [matrix.elements[12], matrix.elements[13], matrix.elements[14]];
}

describe("ChunkRenderer.rebuildBlock", () =>
{
    it("draws a block that was given an base mask as an instance of its shape, and takes it out of the plain cubes", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(1, 0, 0, 1);
        world.setBlock(2, 0, 0, 1);
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).plainCubeCount).toBe(2);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(0);

        world.setBaseMask(2, 0, 0, armMask(4, 1));
        renderer.rebuildBlock(2, 0, 0);
        const drawn = getDrawn(scene, cache);
        expect(drawn.plainCubeCount).toBe(1);
        expect(drawn.shapes.length).toBe(1);
        expect(drawn.shapedBlockCount).toBe(1);
        expect(getInstancePosition(drawn.shapes[0], 0)).toEqual([2, 0, 0]);
    });

    it("gives each block of a shape a place in one instanced mesh, with the rotation that restores its mask", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        // three blocks with an arm : the same shape in three different places and turns
        const masks = [armMask(4, 1), armMask(0, 1), armMask(2, 3)];
        masks.forEach((mask, index) =>
        {
            world.setBlock(index * 2, 0, 0, 1);
            world.setBaseMask(index * 2, 0, 0, mask);
        });
        renderer.rebuildChunk(0, 0, 0);
        const drawn = getDrawn(scene, cache);
        expect(drawn.shapes.length).toBe(1);
        expect(drawn.shapes[0].count).toBe(3);
        expect(cache.size).toBe(1);

        // each instance is turned by the rotation that restores its block's mask from the shape's key
        masks.forEach((mask, index) =>
        {
            const {key, rotation} = canonicalize(mask);
            expect(rotateMask(key, rotation)).toBe(mask);
            const matrix = new THREE.Matrix4();
            drawn.shapes[0].getMatrixAt(index, matrix);
            const m = rotationMatrix(rotation);
            const e = matrix.elements;
            // three.js stores the matrix column by column
            expect([e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]]).toEqual(m);
            expect([e[12], e[13], e[14]]).toEqual([index * 2, 0, 0]);
        });
    });

    it("gives blocks with different shapes a mesh each, and a changed mask a new shape without freeing the cache's geometry", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        const before = getDrawn(scene, cache).shapes[0];
        const geometry = before.geometry;
        let geometryDisposed = false;
        geometry.addEventListener("dispose", () => { geometryDisposed = true; });

        // a mask of another shape : an arm on a face and a carve slot elsewhere
        world.setBaseMask(0, 0, 0, getMaskWithBit(armMask(4, 1), getArmBitIndex(0, 2), true));
        renderer.rebuildBlock(0, 0, 0);
        const shapes = getDrawn(scene, cache).shapes;
        expect(shapes.length).toBe(1);
        expect(shapes[0]).not.toBe(before);
        expect(shapes[0].geometry).not.toBe(geometry);
        // the old shape stays in the cache, shared by whoever needs it
        expect(geometryDisposed).toBe(false);
        expect(cache.size).toBe(2);
    });

    it("turns a block with a mask back into a plain cube when its mask is cleared", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(1);

        world.setBaseMask(0, 0, 0, 0n);
        renderer.rebuildBlock(0, 0, 0);
        const drawn = getDrawn(scene, cache);
        expect(drawn.shapedBlockCount).toBe(0);
        expect(drawn.plainCubeCount).toBe(1);
    });

    it("removes a block that became air, whether plain or with a mask", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);

        world.setBlock(0, 0, 0, 0);
        renderer.rebuildBlock(0, 0, 0);
        expect(getDrawn(scene, cache).plainCubeCount).toBe(0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(1);

        world.setBlock(1, 0, 0, 0);
        renderer.rebuildBlock(1, 0, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(0);
        expect(scene.children.length).toBe(0);
    });

    it("draws a block placed after the chunk was built, in a chunk that had no blocks, at a negative position", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        renderer.rebuildChunk(-1, -1, -1);
        expect(scene.children.length).toBe(0);

        world.setBlock(-3, -2, -1, 1);
        renderer.rebuildBlock(-3, -2, -1);
        const plain = getDrawn(scene, cache);
        expect(plain.plainCubeCount).toBe(1);
        expect(getInstancePosition(plain.instanced[0], 0)).toEqual([-3, -2, -1]);

        world.setBaseMask(-3, -2, -1, armMask(4, 0));
        renderer.rebuildBlock(-3, -2, -1);
        expect(getInstancePosition(getDrawn(scene, cache).shapes[0], 0)).toEqual([-3, -2, -1]);
    });

    it("keeps the other chunks' meshes when one chunk is rebuilt", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBlock(20, 0, 0, 1);
        world.setBaseMask(20, 0, 0, armMask(4, 0));
        renderer.rebuildChunk(0, 0, 0);
        renderer.rebuildChunk(1, 0, 0);
        const untouched = getDrawn(scene, cache).shapes[0];

        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).shapes[0]).toBe(untouched);
    });
});

describe("ChunkRenderer.rebuildBlockAndNeighbours", () =>
{
    // records which chunks are rebuilt
    const spyOnChunks = (renderer) =>
    {
        const calls = [];
        const original = renderer.rebuildChunk.bind(renderer);
        renderer.rebuildChunk = (cx, cy, cz) => { calls.push([cx, cy, cz].join(",")); original(cx, cy, cz); };
        return calls;
    };

    it("rebuilds only the block's own chunk for a block away from a chunk border", () =>
    {
        const {world, renderer} = createSetup();
        world.setBlock(8, 8, 8, 1);
        const calls = spyOnChunks(renderer);
        renderer.rebuildBlockAndNeighbours(8, 8, 8);
        expect(calls).toEqual(["0,0,0"]);
    });

    it("rebuilds every chunk that holds the block or one of its 18 neighbours, each once", () =>
    {
        const {world, renderer} = createSetup();
        world.setBlock(15, 15, 15, 1);
        const calls = spyOnChunks(renderer);
        renderer.rebuildBlockAndNeighbours(15, 15, 15);
        // the 3 face neighbours, the 3 edge-diagonal neighbours across two borders, and the block's own chunk ; not the corner chunk (1, 1, 1)
        expect([...calls].sort()).toEqual(["0,0,0", "0,0,1", "0,1,0", "0,1,1", "1,0,0", "1,0,1", "1,1,0"]);
    });

    it("onBlockChanged redraws the neighbour too", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(1);

        world.setBaseMask(0, 0, 0, armMask(4, 0));
        renderer.onBlockChanged(0, 0, 0);
        // the changed block now has an arm too : two blocks of the same shape, one instanced mesh
        const drawn = getDrawn(scene, cache);
        expect(drawn.shapedBlockCount).toBe(2);
        expect(drawn.shapes.length).toBe(1);
    });

    it("redraws a block across a chunk border when its neighbour changes", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        // an arm on the +X face of the block at x = -1, in the chunk next to chunk 0
        world.setBlock(-1, 0, 0, 1);
        world.setBaseMask(-1, 0, 0, armMask(0, 2));
        renderer.rebuildChunk(-1, 0, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(1);

        // a block at x = 0 covers that face : the block in the other chunk becomes plain
        world.setBlock(0, 0, 0, 1);
        renderer.onBlockChanged(0, 0, 0);
        const drawn = getDrawn(scene, cache);
        expect(drawn.shapedBlockCount).toBe(0);
        expect(drawn.plainCubeCount).toBe(2);
    });
});

describe("ChunkRenderer, covered faces", () =>
{
    it("draws a block's arms as cutouts while its face is open, and as a plain cube when its only arms are covered", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        // an arm on the +X face (face 0, arm 2)
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(0, 2));
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(1);

        // a block placed next to it, on the +X side, covers the face : the neighbour call redraws the covered block
        world.setBlock(1, 0, 0, 1);
        renderer.onBlockChanged(1, 0, 0);
        const drawn = getDrawn(scene, cache);
        expect(drawn.shapedBlockCount).toBe(0);
        expect(drawn.plainCubeCount).toBe(2);
        // the arm is still in the base mask
        expect(world.getBaseMask(0, 0, 0)).toBe(armMask(0, 2));
    });

    it("draws the cutouts again when the covering block is removed", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(0, 2));
        world.setBlock(1, 0, 0, 1);
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(0);

        world.setBlock(1, 0, 0, 0);
        renderer.onBlockChanged(1, 0, 0);
        const drawn = getDrawn(scene, cache);
        expect(drawn.shapedBlockCount).toBe(1);
        expect(drawn.plainCubeCount).toBe(0);
    });

    it("leaves out the arms on both blocks that have arms on the face they share", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(0, 2));
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, armMask(1, 3));
        renderer.rebuildChunk(0, 0, 0);

        const drawn = getDrawn(scene, cache);
        expect(drawn.shapedBlockCount).toBe(0);
        expect(drawn.plainCubeCount).toBe(2);
    });

    it("keeps the cutouts on the faces that are not covered", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        // arms on the +X face (covered by the block at x = 1) and on the +Z face (open)
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, getMaskWithBit(armMask(0, 2), getArmBitIndex(4, 1), true));
        world.setBlock(1, 0, 0, 1);
        renderer.rebuildChunk(0, 0, 0);

        const {shapes} = getDrawn(scene, cache);
        expect(shapes.length).toBe(1);
        // the open face's arm still cuts the block : a plain cube would have 12 triangles
        expect(shapes[0].geometry.index.count / 3).toBeGreaterThan(12);
    });
});

describe("ChunkRenderer, gutter material", () =>
{
    it("draws a block's faces with the first material and its gutters with the second", () =>
    {
        const scene = new THREE.Scene();
        const world = new World();
        const cache = new MeshCache();
        const faceMaterial = new THREE.MeshStandardMaterial();
        const gutterMaterial = new THREE.MeshStandardMaterial();
        const renderer = new ChunkRenderer(scene, world, cache, faceMaterial, gutterMaterial);
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).shapes[0].material).toEqual([faceMaterial, gutterMaterial, gutterMaterial, gutterMaterial, gutterMaterial]);
    });

    it("uses the one material for both when no gutter material is given", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        renderer.rebuildChunk(0, 0, 0);
        const [first, second] = getDrawn(scene, cache).shapes[0].material;
        expect(first).toBe(second);
    });

    it("draws the plain cubes with the one cube material", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        renderer.rebuildChunk(0, 0, 0);
        expect(Array.isArray(getDrawn(scene, cache).instanced[0].material)).toBe(false);
    });
});

describe("ChunkRenderer with rounded edges", () =>
{
    it("draws a block that asks for a rounded edge as an instance of its shape, and takes it back into the plain cubes when a neighbour undoes the rounding", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, 1 << 4);
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(1);
        expect(getDrawn(scene, cache).plainCubeCount).toBe(0);

        // a block above covers the +Y face of the rounded edge
        world.setBlock(0, 1, 0, 1);
        renderer.onBlockChanged(0, 1, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(0);
        expect(getDrawn(scene, cache).plainCubeCount).toBe(2);

        // and removing it brings the rounding back
        world.setBlock(0, 1, 0, 0);
        renderer.onBlockChanged(0, 1, 0);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(1);
        expect(getDrawn(scene, cache).plainCubeCount).toBe(0);
    });

    it("shares one mesh and one geometry between blocks whose rounded edges are rotations of each other", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        // the upper x- edge (faces 1 and 2, edge 4) and the upper z+ edge (faces 2 and 4, edge 7)
        const upperXMinus = EDGES.findIndex(([a, b]) => a === 1 && b === 2);
        const upperZPlus = EDGES.findIndex(([a, b]) => a === 2 && b === 4);
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, 1 << upperXMinus);
        world.setBlock(3, 0, 0, 1);
        world.setRoundedEdges(3, 0, 0, 1 << upperZPlus);
        renderer.rebuildChunk(0, 0, 0);
        const drawn = getDrawn(scene, cache);
        expect(drawn.shapes.length).toBe(1);
        expect(drawn.shapes[0].count).toBe(2);
        expect(cache.size).toBe(1);
    });

    it("does not free the geometry of a rounded block when it is redrawn, because the cache owns it", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setRoundedEdges(0, 0, 0, 1 << 4);
        renderer.rebuildChunk(0, 0, 0);
        const geometry = getDrawn(scene, cache).shapes[0].geometry;
        let disposed = false;
        geometry.addEventListener("dispose", () => { disposed = true; });
        renderer.rebuildChunk(0, 0, 0);
        expect(disposed).toBe(false);
        expect(getDrawn(scene, cache).shapes[0].geometry).toBe(geometry);
    });

    it("keeps the rounded edges of a block with arms and the same arms without the rounding as two shapes", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBaseMask(0, 0, 0, armMask(4, 1));
        world.setBlock(3, 0, 0, 1);
        world.setBaseMask(3, 0, 0, armMask(4, 1));
        world.setRoundedEdges(3, 0, 0, 1 << 4);
        renderer.rebuildChunk(0, 0, 0);
        expect(getDrawn(scene, cache).shapes.length).toBe(2);
        expect(cache.size).toBe(2);
    });
});

describe("ChunkRenderer.dispose", () =>
{
    it("takes everything out of the scene, and leaves the cache's geometries alone", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(0, 0, 0, 1);
        world.setBlock(2, 0, 0, 1);
        world.setBaseMask(2, 0, 0, armMask(4, 1));
        world.setBlock(4, 0, 0, 1);
        world.setRoundedEdges(4, 0, 0, 1 << 4);
        renderer.rebuildChunk(0, 0, 0);
        expect(scene.children.length).toBe(3);
        const geometry = getDrawn(scene, cache).shapes[0].geometry;
        let disposed = false;
        geometry.addEventListener("dispose", () => { disposed = true; });

        renderer.dispose();
        expect(scene.children.length).toBe(0);
        expect(disposed).toBe(false);
    });
});

describe("ChunkRenderer.rebuildAllChunks", () =>
{
    it("redraws every chunk that had something drawn, with the cache's new geometries", () =>
    {
        const {scene, world, cache, renderer} = createSetup();
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, armMask(2, 0));
        world.setBlock(-20, 0, 0, 1);
        renderer.rebuildBlock(1, 0, 0);
        renderer.rebuildBlock(-20, 0, 0);
        const before = scene.children.filter((child) => child.isInstancedMesh).map((mesh) => mesh.geometry);
        cache.clear();
        renderer.rebuildAllChunks();
        const after = scene.children.filter((child) => child.isInstancedMesh);
        expect(after.length).toBe(before.length);
        expect(getDrawn(scene, cache).shapedBlockCount).toBe(1);
        expect(getDrawn(scene, cache).plainCubeCount).toBe(1);
        // the shaped block is drawn from a freshly generated geometry
        expect(after.some((mesh) => before.includes(mesh.geometry) && mesh.geometry !== cache.get(0n).geometry)).toBe(false);
    });
});
