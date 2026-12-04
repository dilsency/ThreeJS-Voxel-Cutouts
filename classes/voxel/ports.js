// face order : 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
// arm order on a face : the two axes other than the face's axis, in ascending axis order (u, v) ; arms are [+u, -u, +v, -v]
// edge order : 12, by face pair

// filled in by plan Task 1
export const FACE_NORMALS = [];
export const EDGES = [];

export function oppositeFace(face)
{
    console.error("[voxel-channels] not implemented: oppositeFace");
    return 0;
}

export function armDirection(face, arm)
{
    console.error("[voxel-channels] not implemented: armDirection");
    return [0, 0, 0];
}

export function armTargetFace(face, arm)
{
    console.error("[voxel-channels] not implemented: armTargetFace");
    return 0;
}

export function armIndexFor(face, targetFace)
{
    console.error("[voxel-channels] not implemented: armIndexFor");
    return 0;
}

// order-insensitive
export function edgeIndex(faceA, faceB)
{
    console.error("[voxel-channels] not implemented: edgeIndex");
    return 0;
}
