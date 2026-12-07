import * as THREE from "three";
import {FACE_NORMALS} from "./cube_topology.js";
import {getTubeBitIndex, hasBit} from "./mask.js";

// the x-ray view of the tunnels : a simplified picture of every tube bit in one chunk, drawn on top of everything else
// it is independent of the blocks and of the mesh cache : it only reads the tube bits of the base masks
// each tube is one cylinder with very few sides, from its face's center to just past the block's center
// the cylinders are in a scene of their own, which the render loop draws after the main scene and after clearing the depth buffer, so they are always on top but still hide each other correctly
export class TunnelOverlay
{
    // radius : the radius of a pipe, in blocks (the tube holes are 0.1 by default, so this is somewhat thinner) ; sides : how many sides a pipe has
    constructor(world, {radius = 0.06, sides = 6, color = 0x39ff9a, opacity = 0.75} = {})
    {
        this.world = world;
        this.radius = radius;
        this.scene = new THREE.Scene();
        this.enabled = false;
        this.chunk = null;
        this.mesh = null;
        // a unit cylinder along the Y axis, closed at both ends ; each pipe turns, stretches and places it
        this.geometry = new THREE.CylinderGeometry(1, 1, 1, sides);
        this.material = new THREE.MeshBasicMaterial({color, transparent: true, opacity});
    }

    // the overlay shows the tunnels of the chunk that holds the given point (main.js passes the orbit target ; later the player) ; it redraws only when that chunk changes
    // blocks are centered on whole numbers, so a point is rounded to find its block
    update(position)
    {
        if(!this.enabled){return;}
        const chunk = this.world.chunkCoords(Math.round(position.x), Math.round(position.y), Math.round(position.z));
        if(this.chunk == null || chunk.some((value, i) => value !== this.chunk[i]))
        {
            this.showChunk(...chunk);
        }
    }

    setEnabled(enabled)
    {
        this.enabled = enabled;
        if(!enabled){this.#clear(); this.chunk = null;}
    }

    // draws the tunnels of a chunk again after its masks changed
    refresh()
    {
        if(this.enabled && this.chunk != null){this.showChunk(...this.chunk);}
    }

    showChunk(cx, cy, cz)
    {
        this.#clear();
        this.chunk = [cx, cy, cz];

        const pipes = [];
        this.world.forEachBlockInChunk(cx, cy, cz, (x, y, z) =>
        {
            const mask = this.world.getBaseMask(x, y, z);
            for(let face = 0; face < 6; face++)
            {
                if(hasBit(mask, getTubeBitIndex(face))){pipes.push({x, y, z, face});}
            }
        });
        if(pipes.length === 0){return;}

        const radius = this.radius;
        const length = 0.5 + radius;
        const middle = 0.5 - length / 2;
        const mesh = new THREE.InstancedMesh(this.geometry, this.material, pipes.length);
        const matrix = new THREE.Matrix4();
        const rotation = new THREE.Quaternion();
        const quarterTurns = [new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2), new THREE.Quaternion(), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)];
        pipes.forEach(({x, y, z, face}, i) =>
        {
            const normal = FACE_NORMALS[face];
            const axis = Math.floor(face / 2);
            // the cylinder lies along Y, so a pipe along X or Z is turned a quarter
            matrix.compose(new THREE.Vector3(x + normal[0] * middle, y + normal[1] * middle, z + normal[2] * middle), rotation.copy(quarterTurns[axis]), new THREE.Vector3(radius, length, radius));
            mesh.setMatrixAt(i, matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        // the pipes sit close together : culling by the unit cylinder's bounds would hide them wrongly, so it is turned off
        mesh.frustumCulled = false;
        this.mesh = mesh;
        this.scene.add(mesh);
    }

    #clear()
    {
        if(this.mesh != null)
        {
            this.scene.remove(this.mesh);
            this.mesh.dispose();
            this.mesh = null;
        }
    }

    dispose()
    {
        this.#clear();
        this.geometry.dispose();
        this.material.dispose();
    }
}
