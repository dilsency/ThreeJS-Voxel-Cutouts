import * as THREE from "three";
import {generateBlockGeometry} from "./block_geometry.js";

export class MeshCache
{
    // #region privates
    #generator;
    // #endregion privates

    // #region construct
    constructor(generator = generateBlockGeometry)
    {
        this.#generator = generator;
    }
    // #endregion construct

    // geometry of the canonical key, plus the rotation that restores the mask
    get(mask)
    {
        console.error("[voxel-channels] not implemented: MeshCache.get");
        return {geometry: new THREE.BufferGeometry(), rotation: 0};
    }

    get size()
    {
        console.error("[voxel-channels] not implemented: MeshCache.size");
        return 0;
    }
}
