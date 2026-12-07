import * as THREE from "three";
import {generateBlockGeometry} from "./block_geometry.js";
import {canonicalize, combineShape, splitShape} from "./rotations.js";
import {getRoundedEdgeList} from "./rounded_edges.js";

// one geometry per shape : a combined mask with the block's rounded edges (a shape, see combineShape), and every rotation of it, share the geometry of the canonical key (the smallest of the 24 rotations)
// the caller draws that geometry turned by the returned rotation (rotationMatrix in rotations.js)
// the geometries belong to the cache and are shared : whoever draws one must not dispose it
export class MeshCache
{
    // #region privates
    #generator;
    // canonical key (bigint) -> THREE.BufferGeometry
    #geometries = new Map();
    // the plain cube, for the empty mask : it has no channels, so it is not generated
    #plainCube = new THREE.BoxGeometry(1, 1, 1);
    // #endregion privates

    // #region construct
    // generator(mask, roundedEdges) is called with the canonical mask and the list of its rounded edges (edge indices), once for each shape
    constructor(generator = (mask, roundedEdges) => generateBlockGeometry(mask, {roundedEdges}))
    {
        this.#generator = generator;
    }
    // #endregion construct

    // geometry of the canonical key, plus the rotation that restores the mask and the rounded edges
    // roundedEdgeBits is the block's effective rounded edges as a number, bit e for the edge EDGES[e] (0 when none)
    // no channels and no rounded edges is the shared plain cube, with rotation 0, and is not counted in size
    get(mask, roundedEdgeBits = 0)
    {
        const shape = combineShape(mask, roundedEdgeBits);
        // #region early return
        if(shape === 0n){return {geometry: this.#plainCube, rotation: 0};}
        // #endregion early return

        const {key, rotation} = canonicalize(shape);
        let geometry = this.#geometries.get(key);
        if(geometry == null)
        {
            const parts = splitShape(key);
            geometry = this.#generator(parts.mask, getRoundedEdgeList(parts.roundedEdgeBits));
            this.#geometries.set(key, geometry);
        }
        return {geometry, rotation};
    }

    // forgets every shape and frees their geometries, so the next get generates them again (for when the generator's settings changed)
    // whoever drew the old geometries must be rebuilt, since their buffers are gone : call ChunkRenderer.rebuildAllChunks after this
    clear()
    {
        for(const geometry of this.#geometries.values()){geometry.dispose();}
        this.#geometries.clear();
    }

    // the number of shapes generated so far
    get size()
    {
        return this.#geometries.size;
    }
}
