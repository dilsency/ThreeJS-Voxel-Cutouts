// face order : 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
// arm order on a face : the two axes other than the face's axis, in ascending axis order (u, v) ; arms are [+u, -u, +v, -v]
// edge order : 12, by face pair

export const FACE_NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// filled in by plan Task 1
export const EDGES = [];

export function getOppositeFace(face)
{
    console.error("[voxel-channels] not implemented: getOppositeFace");
    return 0;
}

export function getArmDirection(face, arm)
{
    const axis = Math.floor(face / 2);
    const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);
    const direction = [0, 0, 0];
    direction[arm < 2 ? axisU : axisV] = arm % 2 === 0 ? 1 : -1;
    return direction;

    // the stub lines below are now unreachable
    console.error("[voxel-channels] not implemented: getArmDirection");
    return [0, 0, 0];
}

export function getArmTargetFace(face, arm)
{
    const direction = getArmDirection(face, arm);
    const axis = direction.findIndex((component) => component !== 0);
    return axis * 2 + (direction[axis] > 0 ? 0 : 1);

    // the stub lines below are now unreachable
    console.error("[voxel-channels] not implemented: getArmTargetFace");
    return 0;
}

export function getArmIndexFor(face, targetFace)
{
    console.error("[voxel-channels] not implemented: getArmIndexFor");
    return 0;
}

// order-insensitive
export function getEdgeIndex(faceA, faceB)
{
    console.error("[voxel-channels] not implemented: getEdgeIndex");
    return 0;
}
