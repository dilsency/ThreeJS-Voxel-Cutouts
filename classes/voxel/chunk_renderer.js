import * as THREE from "three";
import {generateBlockGeometry} from "./block_geometry.js";

export class ChunkRenderer
{
    // #region privates
    #scene;
    #world;
    #cache;
    #material;
    // "cx,cy,cz" -> THREE.Object3D[] (one InstancedMesh of plain cubes, plus one Mesh per block with a channel)
    #meshes = new Map();
    #plainCubeGeometry = new THREE.BoxGeometry(1, 1, 1);
    // #endregion privates

    // #region construct
    constructor(scene, world, cache, material)
    {
        this.#scene = scene;
        this.#world = world;
        this.#cache = cache;
        this.#material = material;
    }
    // #endregion construct

    // #region minimal real body
    // draws every solid block of the chunk
    // blocks without a channel are plain cubes (one instanced mesh) ; blocks with an authored mask get their own mesh from the generator
    // it does not touch the effective mask, rotations or the mesh cache yet (plan Task 10 replaces this)
    rebuildChunk(cx, cy, cz)
    {
        const key = cx + "," + cy + "," + cz;

        // remove the previous meshes of this chunk
        const previous = this.#meshes.get(key);
        if(previous != null)
        {
            for(const object of previous)
            {
                this.#scene.remove(object);
                // an instanced mesh shares the plain cube geometry, which stays ; a channel mesh owns its geometry
                if(object.isInstancedMesh)
                {
                    object.dispose();
                }
                else
                {
                    object.geometry.dispose();
                }
            }
            this.#meshes.delete(key);
        }

        // collect the solid blocks
        const plainPositions = [];
        const channelBlocks = [];
        this.#world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) =>
        {
            const mask = this.#world.getAuthoredMask(x, y, z);
            if(mask === 0n)
            {
                plainPositions.push([x, y, z]);
            }
            else
            {
                channelBlocks.push({x: x, y: y, z: z, mask: mask});
            }
        });

        // #region early return
        if(plainPositions.length === 0 && channelBlocks.length === 0){return;}
        // #endregion early return

        //
        const objects = [];

        // plain cubes
        if(plainPositions.length > 0)
        {
            const mesh = new THREE.InstancedMesh(this.#plainCubeGeometry, this.#material, plainPositions.length);
            const matrix = new THREE.Matrix4();
            for(let i = 0; i < plainPositions.length; i++)
            {
                matrix.makeTranslation(plainPositions[i][0], plainPositions[i][1], plainPositions[i][2]);
                mesh.setMatrixAt(i, matrix);
            }
            mesh.instanceMatrix.needsUpdate = true;
            this.#scene.add(mesh);
            objects.push(mesh);
        }

        // blocks with a channel
        for(const block of channelBlocks)
        {
            const mesh = new THREE.Mesh(generateBlockGeometry(block.mask), this.#material);
            mesh.position.set(block.x, block.y, block.z);
            this.#scene.add(mesh);
            objects.push(mesh);
        }

        this.#meshes.set(key, objects);
    }
    // #endregion minimal real body

    // #region stubs
    // rebuilds every chunk containing the block or any of its 18 affected neighbours
    onBlockChanged(x, y, z)
    {
        console.error("[voxel-channels] not implemented: ChunkRenderer.onBlockChanged");
    }

    dispose()
    {
        console.error("[voxel-channels] not implemented: ChunkRenderer.dispose");
    }
    // #endregion stubs
}
