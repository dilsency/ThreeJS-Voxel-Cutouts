// the 6 face neighbours plus the 12 edge-diagonal neighbours, excluding the block itself
// the offsets with exactly one or exactly two non-zero components ; the 8 corner offsets (three non-zero) are not affected
export function affectedBlocks(x, y, z)
{
    const result = [];
    for(let dx = -1; dx <= 1; dx++)
    {
        for(let dy = -1; dy <= 1; dy++)
        {
            for(let dz = -1; dz <= 1; dz++)
            {
                const nonZero = (dx !== 0 ? 1 : 0) + (dy !== 0 ? 1 : 0) + (dz !== 0 ? 1 : 0);
                if(nonZero === 1 || nonZero === 2)
                {
                    result.push([x + dx, y + dy, z + dz]);
                }
            }
        }
    }
    return result;

    // the stub lines below are now unreachable
    console.error("[voxel-cutouts] not implemented: affectedBlocks");
    return [];
}
