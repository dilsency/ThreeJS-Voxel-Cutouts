import * as THREE from "three";
import {generateBlockGeometry, DEFAULT_GEOMETRY_OPTIONS} from "./block_geometry.js";
import {affectedBlocks} from "./affected_neighbours.js";
import {computeCombinedMask} from "./combined_mask.js";
import {computeRoundedEdges} from "./rounded_edges.js";

// draws every triangle edge on top of the solid blocks, to see the real mesh
// also read by main.js : the solid material is pushed back a little in depth only while this is on
export const SHOW_WIREFRAME = false;

export class ChunkRenderer
{
    // #region privates
    #scene;
    #world;
    #cache;
    #material;
    #gutterMaterial;
    #rampMaterial;
    // "x,y,z" -> THREE.Mesh : one mesh per block with a base mask
    #blockMeshes = new Map();
    // "cx,cy,cz" -> Set of "x,y,z" : the blocks of that chunk that have a mesh of their own
    #chunkBlockKeys = new Map();
    // "cx,cy,cz" -> THREE.InstancedMesh : all plain cubes of that chunk, drawn as one
    #plainMeshes = new Map();
    // "cx,cy,cz" -> Set of "x,y,z" : the blocks of that chunk that are drawn by the instanced mesh
    #chunkPlainKeys = new Map();
    #plainCubeGeometry = new THREE.BoxGeometry(1, 1, 1);
    #wireMaterial = new THREE.MeshBasicMaterial({color: 0x000000, wireframe: true});
    // #endregion privates

    // #region construct
    // material is for the cube faces, gutterMaterial (the same one when left out) for the walls, slopes and floors of the gutters, rampMaterial (the gutter's when left out) for the ramps of concave corners
    constructor(scene, world, cache, material, gutterMaterial = material, rampMaterial = gutterMaterial)
    {
        this.#scene = scene;
        this.#world = world;
        this.#cache = cache;
        this.#material = material;
        this.#gutterMaterial = gutterMaterial;
        // each face of a ramp has a material of its own (the groups 2 and up), a darker shade of the ramp material along the ramp, so that the faces' angles can be told apart whatever the light does
        // when the ramp material is the gutter's, there is nothing to tell apart and the one material is used for all of them
        const faces = Math.max(1, Math.round(DEFAULT_GEOMETRY_OPTIONS.rampSegments));
        this.#rampMaterial = Array.from({length: faces}, (_, face) =>
        {
            if(rampMaterial === gutterMaterial){return rampMaterial;}
            const shaded = rampMaterial.clone();
            shaded.color.multiplyScalar(1 - 0.5 * face / Math.max(1, faces - 1));
            return shaded;
        });
    }
    // #endregion construct

    // #region minimal real body
    // draws every solid block of the chunk
    // blocks without a channel are plain cubes (one instanced mesh) ; blocks with a base mask get their own mesh from the generator
    // each block is drawn from its combined mask (its base mask, minus the arms on faces that a solid neighbour covers) ; rotations and the mesh cache are not used yet (plan Task 10 replaces this)
    rebuildChunk(cx, cy, cz)
    {
        const chunkKey = cx + "," + cy + "," + cz;

        // remove the previous meshes of this chunk
        for(const blockKey of [...(this.#chunkBlockKeys.get(chunkKey) ?? [])])
        {
            this.#removeBlockMesh(blockKey, chunkKey);
        }
        this.#removePlainMesh(chunkKey);

        // draw every solid block
        const plainPositions = [];
        this.#world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) =>
        {
            const mask = computeCombinedMask(this.#world, x, y, z);
            const roundedEdges = computeRoundedEdges(this.#world, x, y, z);
            if(mask === 0n && roundedEdges.length === 0)
            {
                plainPositions.push([x, y, z]);
            }
            else
            {
                this.#addBlockMesh(x, y, z, mask, roundedEdges, chunkKey);
            }
        });
        this.#addPlainMesh(chunkKey, plainPositions);
    }

    // rebuilds the mesh of a single block, from the world's current id and the block's combined mask
    // the block can have become air, a plain cube, or a block with channels ; the old mesh is removed and the new one drawn
    // a plain cube has no mesh of its own, so when the block changes between plain and anything else, the chunk's one instanced mesh of plain cubes is rebuilt too
    rebuildBlock(x, y, z)
    {
        const [cx, cy, cz] = this.#world.chunkCoords(x, y, z);
        const chunkKey = cx + "," + cy + "," + cz;
        const blockKey = x + "," + y + "," + z;

        const mask = computeCombinedMask(this.#world, x, y, z);
        const roundedEdges = computeRoundedEdges(this.#world, x, y, z);
        const isPlain = this.#world.isSolid(x, y, z) && mask === 0n && roundedEdges.length === 0;
        const wasPlain = this.#chunkPlainKeys.get(chunkKey)?.has(blockKey) ?? false;

        // its own mesh
        this.#removeBlockMesh(blockKey, chunkKey);
        if(this.#world.isSolid(x, y, z) && !isPlain)
        {
            this.#addBlockMesh(x, y, z, mask, roundedEdges, chunkKey);
        }

        // the plain cubes
        if(isPlain !== wasPlain)
        {
            this.#rebuildPlainMesh(cx, cy, cz);
        }
    }

    // rebuilds the block and every block its change can affect : the 6 face neighbours and the 12 edge-diagonal neighbours (see affectedBlocks)
    // a neighbour's combined mask can change when this block does (a covered face), so its mesh is rebuilt too
    rebuildBlockAndNeighbours(x, y, z)
    {
        this.rebuildBlock(x, y, z);
        for(const [neighbourX, neighbourY, neighbourZ] of affectedBlocks(x, y, z))
        {
            this.rebuildBlock(neighbourX, neighbourY, neighbourZ);
        }
    }

    // call after a block's id or base mask was changed in the world
    onBlockChanged(x, y, z)
    {
        this.rebuildBlockAndNeighbours(x, y, z);
    }
    // #endregion minimal real body

    // #region methods private
    #addBlockMesh(x, y, z, mask, roundedEdges, chunkKey)
    {
        const blockKey = x + "," + y + "," + z;
        const mesh = new THREE.Mesh(generateBlockGeometry(mask, {roundedEdges}), [this.#material, this.#gutterMaterial, ...this.#rampMaterial]);
        mesh.position.set(x, y, z);
        if(SHOW_WIREFRAME)
        {
            mesh.add(new THREE.Mesh(mesh.geometry, this.#wireMaterial));
        }
        this.#scene.add(mesh);
        this.#blockMeshes.set(blockKey, mesh);
        if(!this.#chunkBlockKeys.has(chunkKey))
        {
            this.#chunkBlockKeys.set(chunkKey, new Set());
        }
        this.#chunkBlockKeys.get(chunkKey).add(blockKey);
    }

    // does nothing when the block has no mesh of its own
    #removeBlockMesh(blockKey, chunkKey)
    {
        const mesh = this.#blockMeshes.get(blockKey);
        if(mesh == null){return;}
        this.#scene.remove(mesh);
        // a channel mesh owns its geometry ; its wireframe child shares it
        mesh.geometry.dispose();
        this.#blockMeshes.delete(blockKey);
        this.#chunkBlockKeys.get(chunkKey)?.delete(blockKey);
    }

    // draws the chunk's plain cubes as one instanced mesh ; none when there are no plain cubes
    #addPlainMesh(chunkKey, plainPositions)
    {
        if(plainPositions.length === 0){return;}

        const mesh = new THREE.InstancedMesh(this.#plainCubeGeometry, this.#material, plainPositions.length);
        const matrix = new THREE.Matrix4();
        for(let i = 0; i < plainPositions.length; i++)
        {
            matrix.makeTranslation(plainPositions[i][0], plainPositions[i][1], plainPositions[i][2]);
            mesh.setMatrixAt(i, matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;

        // the wireframe twin shares the geometry and the matrices
        if(SHOW_WIREFRAME)
        {
            const wire = new THREE.InstancedMesh(this.#plainCubeGeometry, this.#wireMaterial, plainPositions.length);
            wire.instanceMatrix = mesh.instanceMatrix;
            mesh.add(wire);
        }

        this.#scene.add(mesh);
        this.#plainMeshes.set(chunkKey, mesh);
        this.#chunkPlainKeys.set(chunkKey, new Set(plainPositions.map(([x, y, z]) => x + "," + y + "," + z)));
    }

    // an instanced mesh shares the plain cube geometry, which stays
    #removePlainMesh(chunkKey)
    {
        const mesh = this.#plainMeshes.get(chunkKey);
        if(mesh == null){return;}
        this.#scene.remove(mesh);
        mesh.dispose();
        this.#plainMeshes.delete(chunkKey);
        this.#chunkPlainKeys.delete(chunkKey);
    }

    // rebuilds only the chunk's plain cubes, leaving the blocks with their own meshes alone
    #rebuildPlainMesh(cx, cy, cz)
    {
        const chunkKey = cx + "," + cy + "," + cz;
        this.#removePlainMesh(chunkKey);

        const plainPositions = [];
        this.#world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) =>
        {
            if(computeCombinedMask(this.#world, x, y, z) === 0n && computeRoundedEdges(this.#world, x, y, z).length === 0)
            {
                plainPositions.push([x, y, z]);
            }
        });
        this.#addPlainMesh(chunkKey, plainPositions);
    }
    // #endregion methods private

    // #region stubs
    dispose()
    {
        console.error("[voxel-cutouts] not implemented: ChunkRenderer.dispose");
    }
    // #endregion stubs
}
