// effective mask is a bigint of 42 bits
// bits 0-5 : tube per face
// bits 6-29 : arm = 6 + face * 4 + arm
// bits 30-41 : edge carve = 30 + edgeIndex
// the authored mask is bits 0-29 only

export const AUTHORED_BITS = 30;

export function tubeBit(face)
{
    console.error("[voxel-channels] not implemented: tubeBit");
    return 0;
}

export function armBit(face, arm)
{
    console.error("[voxel-channels] not implemented: armBit");
    return 0;
}

export function carveBit(edge)
{
    console.error("[voxel-channels] not implemented: carveBit");
    return 0;
}

export function hasBit(mask, bit)
{
    console.error("[voxel-channels] not implemented: hasBit");
    return false;
}

export function withBit(mask, bit, on)
{
    console.error("[voxel-channels] not implemented: withBit");
    return 0n;
}
