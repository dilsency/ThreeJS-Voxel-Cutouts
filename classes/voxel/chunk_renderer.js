import * as THREE from "three";
import {generateBlockGeometry, DEFAULT_GEOMETRY_OPTIONS} from "./block_geometry.js";
import {affectedBlocks} from "./affected_neighbours.js";
import {computeCombinedMask} from "./combined_mask.js";
import {computeRoundedEdges} from "./rounded_edges.js";
import {planChunkInstances} from "./instance_plan.js";
import {rotationMatrix} from "./rotations.js";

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
    // "cx,cy,cz" -> THREE.Object3D[] : everything drawn for that chunk
    // one InstancedMesh per distinct shape (the plain cubes are the shape 0n), plus a mesh of its own for each block with an effective rounded edge
    #chunkObjects = new Map();
    #wireMaterial = new THREE.MeshBasicMaterial({color: 0x000000, wireframe: true});
    // #endregion privates

    // #region construct
    // cache is a MeshCache : the geometry of each shape is made once there and shared by every block of that shape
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
    // each block is drawn from its combined mask (its base mask, minus the arms on faces that a solid neighbour covers), as the cached geometry of the mask's shape turned by the rotation that restores the mask
    // the blocks of one shape are one InstancedMesh ; blocks with an effective rounded edge are not cached yet (the key does not hold the edges), so each has a mesh of its own
    rebuildChunk(cx, cy, cz)
    {
        const chunkKey = cx + "," + cy + "," + cz;
        this.#removeChunkObjects(chunkKey);

        const objects = [];
        // canonical key -> [{x, y, z, rotation}]
        const byShape = new Map();
        for(const entry of planChunkInstances(this.#world, cx, cy, cz))
        {
            const roundedEdges = computeRoundedEdges(this.#world, entry.x, entry.y, entry.z);
            if(roundedEdges.length > 0)
            {
                objects.push(this.#createOwnMesh(entry.x, entry.y, entry.z, computeCombinedMask(this.#world, entry.x, entry.y, entry.z), roundedEdges));
                continue;
            }
            if(!byShape.has(entry.key)){byShape.set(entry.key, []);}
            byShape.get(entry.key).push(entry);
        }
        for(const [key, entries] of byShape)
        {
            objects.push(this.#createInstancedMesh(key, entries));
        }

        for(const object of objects){this.#scene.add(object);}
        if(objects.length > 0){this.#chunkObjects.set(chunkKey, objects);}
    }

    // redraws what a single block's change touches : the chunk the block is in
    // blocks of a chunk are drawn together, so the chunk's instanced meshes are rebuilt
    rebuildBlock(x, y, z)
    {
        const [cx, cy, cz] = this.#world.chunkCoords(x, y, z);
        this.rebuildChunk(cx, cy, cz);
    }

    // rebuilds every chunk that holds the block or one of the blocks its change can affect : the 6 face neighbours and the 12 edge-diagonal neighbours (see affectedBlocks)
    // a neighbour's combined mask can change when this block does (a covered face), and it can be in the next chunk
    rebuildBlockAndNeighbours(x, y, z)
    {
        const chunks = new Map();
        for(const [blockX, blockY, blockZ] of [[x, y, z], ...affectedBlocks(x, y, z)])
        {
            const [cx, cy, cz] = this.#world.chunkCoords(blockX, blockY, blockZ);
            chunks.set(cx + "," + cy + "," + cz, [cx, cy, cz]);
        }
        for(const [cx, cy, cz] of chunks.values())
        {
            this.rebuildChunk(cx, cy, cz);
        }
    }

    // call after a block's id, base mask or rounded edges were changed in the world
    onBlockChanged(x, y, z)
    {
        this.rebuildBlockAndNeighbours(x, y, z);
    }

    // takes everything out of the scene and frees what the renderer owns ; the cache's geometries are not its own
    dispose()
    {
        for(const chunkKey of [...this.#chunkObjects.keys()])
        {
            this.#removeChunkObjects(chunkKey);
        }
        this.#wireMaterial.dispose();
    }
    // #endregion minimal real body

    // #region methods private
    // one instanced mesh for all the blocks of a shape : the matrix of each is its rotation, then its position
    #createInstancedMesh(key, entries)
    {
        const {geometry} = this.#cache.get(key);
        // the plain cube has no gutters, so one material is enough
        const material = key === 0n ? this.#material : [this.#material, this.#gutterMaterial, ...this.#rampMaterial];
        const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
        const matrix = new THREE.Matrix4();
        for(let i = 0; i < entries.length; i++)
        {
            const {x, y, z, rotation} = entries[i];
            const m = rotationMatrix(rotation);
            matrix.set(m[0], m[1], m[2], x, m[3], m[4], m[5], y, m[6], m[7], m[8], z, 0, 0, 0, 1);
            mesh.setMatrixAt(i, matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;

        // the wireframe twin shares the geometry and the matrices
        if(SHOW_WIREFRAME)
        {
            const wire = new THREE.InstancedMesh(geometry, this.#wireMaterial, entries.length);
            wire.instanceMatrix = mesh.instanceMatrix;
            mesh.add(wire);
        }
        return mesh;
    }

    // a block with an effective rounded edge : its geometry is made for it alone and freed with it
    #createOwnMesh(x, y, z, mask, roundedEdges)
    {
        const mesh = new THREE.Mesh(generateBlockGeometry(mask, {roundedEdges}), [this.#material, this.#gutterMaterial, ...this.#rampMaterial]);
        mesh.position.set(x, y, z);
        mesh.userData.ownsGeometry = true;
        if(SHOW_WIREFRAME)
        {
            mesh.add(new THREE.Mesh(mesh.geometry, this.#wireMaterial));
        }
        return mesh;
    }

    // does nothing when the chunk has nothing drawn
    #removeChunkObjects(chunkKey)
    {
        for(const object of this.#chunkObjects.get(chunkKey) ?? [])
        {
            this.#scene.remove(object);
            if(object.isInstancedMesh)
            {
                // frees the instance buffer ; the geometry is the cache's
                object.dispose();
            }
            else if(object.userData.ownsGeometry)
            {
                object.geometry.dispose();
            }
        }
        this.#chunkObjects.delete(chunkKey);
    }
    // #endregion methods private
}
