import * as THREE from "three";
import {generateBlockGeometry} from "./block_geometry.js";
import {canonicalize} from "./rotations.js";

// one geometry per shape : a mask and every rotation of it share the geometry of the canonical key (the smallest of the 24 rotations)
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
    // generator is called with a canonical mask, once for each shape
    constructor(generator = generateBlockGeometry)
    {
        this.#generator = generator;
    }
    // #endregion construct

    // geometry of the canonical key, plus the rotation that restores the mask
    // the empty mask is the shared plain cube, with rotation 0, and is not counted in size
    get(mask)
    {
        // #region early return
        if(mask === 0n){return {geometry: this.#plainCube, rotation: 0};}
        // #endregion early return

        const {key, rotation} = canonicalize(mask);
        let geometry = this.#geometries.get(key);
        if(geometry == null)
        {
            geometry = this.#generator(key);
            this.#geometries.set(key, geometry);
        }
        return {geometry, rotation};
    }

    // the number of shapes generated so far
    get size()
    {
        return this.#geometries.size;
    }
}
