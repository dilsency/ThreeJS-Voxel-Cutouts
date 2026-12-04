import * as THREE from "three";

export class ChunkRenderer
{
    // #region privates
    #scene;
    #world;
    #cache;
    #material;
    // "cx,cy,cz" -> THREE.InstancedMesh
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
    // draws every solid block of the chunk as a plain, uncut cube
    // it does not touch the effective mask or the mesh cache yet (plan Task 10 replaces this)
    rebuildChunk(cx, cy, cz)
    {
        const key = cx + "," + cy + "," + cz;

        // remove the previous mesh of this chunk
        const previous = this.#meshes.get(key);
        if(previous != null)
        {
            this.#scene.remove(previous);
            previous.dispose();
            this.#meshes.delete(key);
        }

        // collect the solid blocks
        const positions = [];
        this.#world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) => { positions.push([x, y, z]); });

        // #region early return
        if(positions.length === 0){return;}
        // #endregion early return

        //
        const mesh = new THREE.InstancedMesh(this.#plainCubeGeometry, this.#material, positions.length);
        const matrix = new THREE.Matrix4();
        for(let i = 0; i < positions.length; i++)
        {
            matrix.makeTranslation(positions[i][0], positions[i][1], positions[i][2]);
            mesh.setMatrixAt(i, matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        this.#scene.add(mesh);
        this.#meshes.set(key, mesh);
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
