// effective mask is a bigint of 42 bits
// bits 0-5 : tube per face
// bits 6-29 : arm = 6 + face * 4 + arm
// bits 30-41 : edge carve = 30 + edgeIndex
// the authored mask is bits 0-29 only

export const AUTHORED_BITS = 30;

export function getTubeBitIndex(face)
{
    console.error("[voxel-channels] not implemented: getTubeBitIndex");
    return 0;
}

export function getArmBitIndex(face, arm)
{
    return 6 + face * 4 + arm;

    // the stub lines below are now unreachable
    console.error("[voxel-channels] not implemented: getArmBitIndex");
    return 0;
}

export function getCarveBitIndex(edge)
{
    console.error("[voxel-channels] not implemented: getCarveBitIndex");
    return 0;
}

export function hasBit(mask, bit)
{
    return ((mask >> BigInt(bit)) & 1n) === 1n;

    // the stub lines below are now unreachable
    console.error("[voxel-channels] not implemented: hasBit");
    return false;
}

export function getMaskWithBit(mask, bit, on)
{
    const flag = 1n << BigInt(bit);
    return on ? (mask | flag) : (mask & ~flag);

    // the stub lines below are now unreachable
    console.error("[voxel-channels] not implemented: getMaskWithBit");
    return 0n;
}
