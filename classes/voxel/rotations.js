export const ROTATION_COUNT = 24;

// rotation 0 is the identity
export function rotateMask(mask, rotation)
{
    console.error("[voxel-channels] not implemented: rotateMask");
    return 0n;
}

// key is the smallest value among the 24 rotations of the mask
// rotateMask(key, rotation) === mask
export function canonicalize(mask)
{
    console.error("[voxel-channels] not implemented: canonicalize");
    return {key: 0n, rotation: 0};
}

// 9 numbers, row-major, proper rotation matrix for the instance transform
export function rotationMatrix(rotation)
{
    console.error("[voxel-channels] not implemented: rotationMatrix");
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}
