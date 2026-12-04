// air is block id 0 ; every non-zero id is a full opaque cube ; chunk size 16
const CHUNK_SIZE = 16;

export class World
{
    // #region privates
    // "cx,cy,cz" -> Uint16Array(16 * 16 * 16)
    #chunks = new Map();
    // #endregion privates

    // #region minimal real bodies
    // these few are real (and tiny) so that one plain cube can be placed and drawn
    // the plan's Task 3 tests will pin down their edge cases
    chunkCoords(x, y, z)
    {
        return [Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)];
    }

    getBlock(x, y, z)
    {
        const [cx, cy, cz] = this.chunkCoords(x, y, z);
        const chunk = this.#chunks.get(cx + "," + cy + "," + cz);
        if(chunk == null){return 0;}
        return chunk[this.#localIndex(x, y, z)];
    }

    setBlock(x, y, z, id)
    {
        const [cx, cy, cz] = this.chunkCoords(x, y, z);
        const key = cx + "," + cy + "," + cz;
        let chunk = this.#chunks.get(key);
        if(chunk == null)
        {
            chunk = new Uint16Array(CHUNK_SIZE * CHUNK_SIZE * CHUNK_SIZE);
            this.#chunks.set(key, chunk);
        }
        chunk[this.#localIndex(x, y, z)] = id;
    }

    isSolid(x, y, z)
    {
        return this.getBlock(x, y, z) !== 0;
    }

    forEachBlockInChunk(cx, cy, cz, callback)
    {
        const chunk = this.#chunks.get(cx + "," + cy + "," + cz);
        if(chunk == null){return;}
        for(let i = 0; i < chunk.length; i++)
        {
            if(chunk[i] === 0){continue;}
            const lx = i % CHUNK_SIZE;
            const ly = Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE;
            const lz = Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE));
            callback(cx * CHUNK_SIZE + lx, cy * CHUNK_SIZE + ly, cz * CHUNK_SIZE + lz, chunk[i]);
        }
    }
    // #endregion minimal real bodies

    // #region stubs
    // 0n when none
    getAuthoredMask(x, y, z)
    {
        console.error("[voxel-channels] not implemented: World.getAuthoredMask");
        return 0n;
    }

    // returns false and does nothing when the block is air
    setAuthoredMask(x, y, z, mask)
    {
        console.error("[voxel-channels] not implemented: World.setAuthoredMask");
        return false;
    }
    // #endregion stubs

    // #region methods private
    #localIndex(x, y, z)
    {
        const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const ly = ((y % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        return lx + ly * CHUNK_SIZE + lz * CHUNK_SIZE * CHUNK_SIZE;
    }
    // #endregion methods private
}
