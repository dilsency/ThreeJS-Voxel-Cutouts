// face order : 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
// arm order on a face : the two axes other than the face's axis, in ascending axis order (u, v) ; arms are [+u, -u, +v, -v]
// edge order : 12, by face pair

export const FACE_NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// the 12 edges, each as the pair of faces that meet there (the lower face number first) : every pair of faces on different axes, in ascending order
export const EDGES = [];
for(let faceA = 0; faceA < 6; faceA++)
{
    for(let faceB = faceA + 1; faceB < 6; faceB++)
    {
        if(Math.floor(faceA / 2) !== Math.floor(faceB / 2))
        {
            EDGES.push([faceA, faceB]);
        }
    }
}

export function getOppositeFace(face)
{
    console.error("[voxel-cutouts] not implemented: getOppositeFace");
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
    console.error("[voxel-cutouts] not implemented: getArmDirection");
    return [0, 0, 0];
}

export function getArmTargetFace(face, arm)
{
    const direction = getArmDirection(face, arm);
    const axis = direction.findIndex((component) => component !== 0);
    return axis * 2 + (direction[axis] > 0 ? 0 : 1);

    // the stub lines below are now unreachable
    console.error("[voxel-cutouts] not implemented: getArmTargetFace");
    return 0;
}

// the arm on a face that leads toward another face : the inverse of getArmTargetFace
export function getArmIndexFor(face, targetFace)
{
    for(let arm = 0; arm < 4; arm++)
    {
        if(getArmTargetFace(face, arm) === targetFace){return arm;}
    }
    return -1;
}

// order-insensitive
export function getEdgeIndex(faceA, faceB)
{
    const low = Math.min(faceA, faceB);
    const high = Math.max(faceA, faceB);
    return EDGES.findIndex(([edgeA, edgeB]) => edgeA === low && edgeB === high);
}
