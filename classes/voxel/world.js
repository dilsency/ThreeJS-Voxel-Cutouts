// air is block id 0 ; every non-zero id is a full opaque cube ; chunk size 16
const CHUNK_SIZE = 16;

export class World
{
    // #region privates
    // "cx,cy,cz" -> Uint16Array(16 * 16 * 16)
    #chunks = new Map();
    // "cx,cy,cz" -> Map(local index -> base mask as a bigint) ; sparse, only blocks that have channels
    #masks = new Map();
    // "cx,cy,cz" -> Map(local index -> the requested rounded edges, bit e for the edge EDGES[e]) ; sparse, only blocks that ask for rounding
    #roundedEdges = new Map();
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

        // replacing a block with air clears its base mask and its rounded edges
        if(id === 0)
        {
            this.#masks.get(key)?.delete(this.#localIndex(x, y, z));
            this.#roundedEdges.get(key)?.delete(this.#localIndex(x, y, z));
        }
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

    // 0n when none
    getBaseMask(x, y, z)
    {
        const [cx, cy, cz] = this.chunkCoords(x, y, z);
        return this.#masks.get(cx + "," + cy + "," + cz)?.get(this.#localIndex(x, y, z)) ?? 0n;
    }

    // returns false and does nothing when the block is air
    setBaseMask(x, y, z, mask)
    {
        // #region early return
        if(!this.isSolid(x, y, z)){return false;}
        // #endregion early return

        const [cx, cy, cz] = this.chunkCoords(x, y, z);
        const key = cx + "," + cy + "," + cz;
        let masks = this.#masks.get(key);
        if(masks == null)
        {
            masks = new Map();
            this.#masks.set(key, masks);
        }

        // a mask of 0n is the same as no mask
        if(mask === 0n)
        {
            masks.delete(this.#localIndex(x, y, z));
        }
        else
        {
            masks.set(this.#localIndex(x, y, z), mask);
        }
        return true;
    }

    // the edges a block asks to have rounded, as a number with bit e set for the edge EDGES[e] ; 0 when none
    // which of them are really rounded depends on the neighbours (see computeRoundedEdges)
    getRoundedEdges(x, y, z)
    {
        const [cx, cy, cz] = this.chunkCoords(x, y, z);
        return this.#roundedEdges.get(cx + "," + cy + "," + cz)?.get(this.#localIndex(x, y, z)) ?? 0;
    }

    // returns false and does nothing when the block is air ; 0 is the same as no request
    setRoundedEdges(x, y, z, edgeBits)
    {
        if(!this.isSolid(x, y, z)){return false;}

        const [cx, cy, cz] = this.chunkCoords(x, y, z);
        const key = cx + "," + cy + "," + cz;
        let requests = this.#roundedEdges.get(key);
        if(requests == null)
        {
            requests = new Map();
            this.#roundedEdges.set(key, requests);
        }

        if(edgeBits === 0)
        {
            requests.delete(this.#localIndex(x, y, z));
        }
        else
        {
            requests.set(this.#localIndex(x, y, z), edgeBits);
        }
        return true;
    }
    // #endregion minimal real bodies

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
