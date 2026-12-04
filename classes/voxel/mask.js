// combined mask is a bigint of 42 bits
// bits 0-5 : tube per face
// bits 6-29 : arm = 6 + face * 4 + arm
// bits 30-41 : edge carve = 30 + edgeIndex
// the base mask is bits 0-29 only

export const BASE_BITS = 30;

export function getTubeBitIndex(face)
{
    console.error("[voxel-cutouts] not implemented: getTubeBitIndex");
    return 0;
}

export function getArmBitIndex(face, arm)
{
    return 6 + face * 4 + arm;

    // the stub lines below are now unreachable
    console.error("[voxel-cutouts] not implemented: getArmBitIndex");
    return 0;
}

export function getCarveBitIndex(edge)
{
    console.error("[voxel-cutouts] not implemented: getCarveBitIndex");
    return 0;
}

export function hasBit(mask, bit)
{
    return ((mask >> BigInt(bit)) & 1n) === 1n;

    // the stub lines below are now unreachable
    console.error("[voxel-cutouts] not implemented: hasBit");
    return false;
}

export function getMaskWithBit(mask, bit, on)
{
    const flag = 1n << BigInt(bit);
    return on ? (mask | flag) : (mask & ~flag);

    // the stub lines below are now unreachable
    console.error("[voxel-cutouts] not implemented: getMaskWithBit");
    return 0n;
}

// a base mask with each of the 24 arm bits turned on with the chance armChance (0 to 1), independently of the others
// tubes are not built yet, so no tube bit is set ; the combined mask's carve bits are not part of a base mask
// random is any function returning a number from 0 up to but not including 1, Math.random by default, so that a test can pass a seeded one
export function getRandomBaseMask(armChance = 0.2, random = Math.random)
{
    let mask = 0n;
    for(let face = 0; face < 6; face++)
    {
        for(let arm = 0; arm < 4; arm++)
        {
            if(random() < armChance)
            {
                mask = getMaskWithBit(mask, getArmBitIndex(face, arm), true);
            }
        }
    }
    return mask;
}
