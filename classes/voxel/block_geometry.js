import * as THREE from "three";
import {FACE_NORMALS, getArmDirection, getArmTargetFace} from "./cube_topology.js";
import {getArmBitIndex, hasBit} from "./mask.js";

// pitFaces is TEMPORARY : the faces that get a hemisphere-like pit in their center, and nothing else
// a pit without arms has no state in the mask, so it is requested here instead
export const DEFAULT_GEOMETRY_OPTIONS = { gutterRadius: 0.1, tubeRadius: 0.25, segments: 4, pitFaces: [] };

// the ring of 2D points describing a channel sliced across
// x : across the groove ; y : depth, 0 at the cube's surface and negative going into the block
// 'gutter' : a half-circle of segments + 1 points, from the +x rim to the -x rim, both rims exactly on the surface line
// 'tube' : a full circle around the origin of segments points, closed (the first point is not repeated at the end)
export function generateChannelCrossSection(radius, segments, kind)
{
    // #region early return
    if(!(radius > 0) || !Number.isInteger(segments))
    {
        console.error("[voxel-channels] generateChannelCrossSection: radius must be above 0 and segments must be a whole number");
        return [];
    }
    if(kind === "gutter" && segments < 2)
    {
        console.error("[voxel-channels] generateChannelCrossSection: a gutter needs at least 2 segments");
        return [];
    }
    if(kind === "tube" && segments < 3)
    {
        console.error("[voxel-channels] generateChannelCrossSection: a tube needs at least 3 segments");
        return [];
    }
    if(kind !== "gutter" && kind !== "tube")
    {
        console.error("[voxel-channels] generateChannelCrossSection: kind must be 'gutter' or 'tube'");
        return [];
    }
    // #endregion early return

    //
    const points = [];

    //
    if(kind === "gutter")
    {
        for(let i = 0; i <= segments; i++)
        {
            const angle = Math.PI * i / segments;
            points.push([radius * Math.cos(angle), -radius * Math.sin(angle)]);
        }

        // the rims lie exactly on the surface line
        points[0] = [radius, 0];
        points[segments] = [-radius, 0];

        return points;
    }

    //
    for(let i = 0; i < segments; i++)
    {
        const angle = 2 * Math.PI * i / segments;
        points.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
    }

    return points;

    // the stub lines below are now unreachable
    console.error("[voxel-channels] not implemented: generateChannelCrossSection");
    return [];
}

// #region scratch vectors
// reused by every addTriangle() call instead of allocating new ones
// their values are only valid inside that call
const scratchPositionA = new THREE.Vector3();
const scratchPositionB = new THREE.Vector3();
const scratchPositionC = new THREE.Vector3();
const scratchNormalSum = new THREE.Vector3();
const scratchNormalPart = new THREE.Vector3();
// #endregion scratch vectors

// #region mesh builder
// collects vertices and triangles ; every vertex carries its own normal
// so that flat faces stay crisp and the groove can be smooth
function createMeshBuilder()
{
    const positions = [];
    const normals = [];
    const indices = [];

    function addVertex(position, normal)
    {
        positions.push(position[0], position[1], position[2]);
        normals.push(normal[0], normal[1], normal[2]);
        return positions.length / 3 - 1;
    }

    // the winding is corrected so that the triangle faces the same way as its vertex normals
    function addTriangle(a, b, c)
    {
        scratchPositionA.fromArray(positions, a * 3);
        scratchPositionB.fromArray(positions, b * 3);
        scratchPositionC.fromArray(positions, c * 3);
        scratchNormalSum.fromArray(normals, a * 3);
        scratchNormalSum.add(scratchNormalPart.fromArray(normals, b * 3));
        scratchNormalSum.add(scratchNormalPart.fromArray(normals, c * 3));

        const geometricNormal = scratchPositionB.sub(scratchPositionA).cross(scratchPositionC.sub(scratchPositionA));
        if(geometricNormal.dot(scratchNormalSum) < 0)
        {
            indices.push(a, c, b);
        }
        else
        {
            indices.push(a, b, c);
        }
    }

    function toBufferGeometry()
    {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
        geometry.setIndex(indices);
        return geometry;
    }

    return {addVertex, addTriangle, toBufferGeometry};
}

function cross(a, b)
{
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
// #endregion mesh builder

// #region faces
// also used for every face that no arm touches
function addPlainFace(builder, face)
{
    const normal = FACE_NORMALS[face];
    const axis = Math.floor(face / 2);
    const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);

    const ids = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([u, v]) =>
    {
        const position = [0, 0, 0];
        position[axis] = normal[axis] * 0.5;
        position[axisU] = u;
        position[axisV] = v;
        return builder.addVertex(position, normal);
    });

    builder.addTriangle(ids[0], ids[1], ids[2]);
    builder.addTriangle(ids[0], ids[2], ids[3]);
}

// the local axes an arm is described in : a point is d*t + w*s + n*q
// an arm is a half-width gutter, running from the face's center to the edge it exits through
// n is the face's normal, d the direction the arm runs (toward its exit edge), w the direction across it
function getArmLocalAxes(face, arm)
{
    const n = FACE_NORMALS[face];
    const d = getArmDirection(face, arm);
    const w = cross(n, d);

    function toWorld(t, s, q)
    {
        return [d[0] * t + w[0] * s + n[0] * q, d[1] * t + w[1] * s + n[1] * q, d[2] * t + w[2] * s + n[2] * q];
    }

    return {n, d, w, toWorld};
}

// the groove of an arm : one vertex per ring point at each end of the run, from tStart to tEnd along the arm's direction
// the normal points from the groove wall toward the circle's centre, which is in the air
function addGroove(builder, axes, ring, radius, tStart, tEnd)
{
    const {n, w, toWorld} = axes;

    const startIds = [];
    const endIds = [];
    for(const [across, depth] of ring)
    {
        const normal = [
            n[0] * (-depth / radius) + w[0] * (-across / radius),
            n[1] * (-depth / radius) + w[1] * (-across / radius),
            n[2] * (-depth / radius) + w[2] * (-across / radius),
        ];
        startIds.push(builder.addVertex(toWorld(tStart, across, 0.5 + depth), normal));
        endIds.push(builder.addVertex(toWorld(tEnd, across, 0.5 + depth), normal));
    }
    for(let i = 0; i < ring.length - 1; i++)
    {
        builder.addTriangle(startIds[i], endIds[i], endIds[i + 1]);
        builder.addTriangle(startIds[i], endIds[i + 1], startIds[i + 1]);
    }
}

// a face that carries two opposite arms, which together run straight across it : two flat strips and the groove between them
// armA is either of the two arms ; the other one is its opposite
function addOppositeArmsFace(builder, face, armA, ring, radius)
{
    const axes = getArmLocalAxes(face, armA);
    const {n, toWorld} = axes;

    // the two flat strips beside the groove, from its rim to the cube's edge
    for(const [from, to] of [[radius, 0.5], [-0.5, -radius]])
    {
        const ids = [[-0.5, from], [0.5, from], [0.5, to], [-0.5, to]].map(([t, s]) => builder.addVertex(toWorld(t, s, 0.5), n));
        builder.addTriangle(ids[0], ids[1], ids[2]);
        builder.addTriangle(ids[0], ids[2], ids[3]);
    }

    // the groove, all the way across
    addGroove(builder, axes, ring, radius, -0.5, 0.5);
}

// a face that arms exit through : a square with one half-circle notch per arm, each along the edge it shares with that arm's face
// every notch's points come from the same ring as its groove, so they are identical to the groove's end vertices
function addNotchedFace(builder, face, notches, ring)
{
    const normal = FACE_NORMALS[face];
    const axis = Math.floor(face / 2);
    const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);

    // the square's four edges in walking order :
    //   edge 0 : v = -0.5, u increasing      edge 1 : u = +0.5, v increasing
    //   edge 2 : v = +0.5, u decreasing      edge 3 : u = -0.5, v decreasing
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const alongEdge = [0, 1, 0, 1];
    const walkingSign = [1, 1, -1, -1];

    // the notch points, collected per edge, as [u, v]
    const notchPoints = [[], [], [], []];
    for(const notch of notches)
    {
        const {n, w} = getArmLocalAxes(notch.armFace, notch.arm);

        // the notch lies on the edge toward the arm's own face, which is the face with normal n
        const nAxis = Math.floor(notch.armFace / 2);
        const edge = nAxis === axisV ? (n[axisV] > 0 ? 2 : 0) : (n[axisU] > 0 ? 1 : 3);

        for(const [across, depth] of ring)
        {
            const q = 0.5 + depth;
            const position = [0, 1, 2].map((a) => normal[a] * 0.5 + w[a] * across + n[a] * q);
            notchPoints[edge].push([position[axisU], position[axisV]]);
        }
    }

    // the outline : each corner, then the notch points of the edge that follows it, in walking order
    const contour = [];
    for(let edge = 0; edge < 4; edge++)
    {
        contour.push(corners[edge]);
        notchPoints[edge].sort((a, b) => (a[alongEdge[edge]] - b[alongEdge[edge]]) * walkingSign[edge]);
        contour.push(...notchPoints[edge]);
    }

    const ids = contour.map(([u, v]) =>
    {
        const position = [0, 0, 0];
        position[axis] = normal[axis] * 0.5;
        position[axisU] = u;
        position[axisV] = v;
        return builder.addVertex(position, normal);
    });

    const triangles = THREE.ShapeUtils.triangulateShape(contour.map(([u, v]) => new THREE.Vector2(u, v)), []);
    for(const [a, b, c] of triangles)
    {
        builder.addTriangle(ids[a], ids[b], ids[c]);
    }
}
// cosine and sine of an angle, with the tiny leftovers at multiples of a quarter turn snapped to exactly 0
// so that points on the axes match the groove's points exactly
function getDirection(angle)
{
    const directionU = Math.cos(angle);
    const directionV = Math.sin(angle);
    return [Math.abs(directionU) < 1e-12 ? 0 : directionU, Math.abs(directionV) < 1e-12 ? 0 : directionV];
}

// a dome in the center of a face : the gutter's half-circle ring turned around the face's normal, from startAngle to endAngle
// the ring's x is the distance from the axis, its y the depth ; a full turn is 0 to 2 * PI, and a partial range leaves an open side
// the angle is measured in the face's (axisU, axisV) plane, from axisU toward axisV, and the range must be a whole number of steps
// the vertex normals point toward the face's center, which is in the air
// returns false and adds nothing when the ring or the range cannot be used
function addDome(builder, face, ring, radius, startAngle, endAngle)
{
    // #region early return
    // the dome needs the ring's lowest point at x = 0, which only exists when the segment count is even
    if(ring.length % 2 === 0)
    {
        console.error("[voxel-channels] addDome: a dome needs a ring with an even segment count");
        return false;
    }
    const around = (ring.length - 1) * 2;
    const steps = Math.round(around * (endAngle - startAngle) / (2 * Math.PI));
    if(!(endAngle > startAngle) || steps < 1 || steps > around || Math.abs(around * (endAngle - startAngle) / (2 * Math.PI) - steps) > 1e-6)
    {
        console.error("[voxel-channels] addDome: the angle range must be above 0, at most a full turn, and a whole number of steps");
        return false;
    }
    // #endregion early return

    //
    const normal = FACE_NORMALS[face];
    const axis = Math.floor(face / 2);
    const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);

    // from the rim (index 0, on the surface) down to the apex (the last index, at the bottom of the pit)
    const half = (ring.length - 1) / 2;
    const isFullTurn = steps === around;
    const columns = isFullTurn ? around : steps + 1;

    // one vertex per (ring step, angle), apart from the apex, which is a single vertex
    const ids = [];
    for(let k = 0; k <= half; k++)
    {
        const distance = k === half ? 0 : ring[k][0];
        const depth = ring[k][1];
        const row = [];
        for(let j = 0; j < (k === half ? 1 : columns); j++)
        {
            const [directionU, directionV] = getDirection(startAngle + 2 * Math.PI * j / around);
            const position = [0, 0, 0];
            position[axis] = normal[axis] * (0.5 + depth);
            position[axisU] = distance * directionU;
            position[axisV] = distance * directionV;

            const domeNormal = [0, 0, 0];
            domeNormal[axis] = (normal[axis] * 0.5 - position[axis]) / radius;
            domeNormal[axisU] = -position[axisU] / radius;
            domeNormal[axisV] = -position[axisV] / radius;

            row.push(builder.addVertex(position, domeNormal));
        }
        ids.push(row);
    }

    for(let k = 0; k < half; k++)
    {
        for(let j = 0; j < steps; j++)
        {
            const next = isFullTurn ? (j + 1) % around : j + 1;
            if(k + 1 === half)
            {
                builder.addTriangle(ids[k][j], ids[k][next], ids[k + 1][0]);
            }
            else
            {
                builder.addTriangle(ids[k][j], ids[k][next], ids[k + 1][next]);
                builder.addTriangle(ids[k][j], ids[k + 1][next], ids[k + 1][j]);
            }
        }
    }

    return true;
}

// a face with a hemisphere-like pit in its center, nothing else : a square with a round hole, and the dome that closes the hole
function addPitFace(builder, face, ring, radius)
{
    // the full dome ; when it cannot be built (addDome has logged why) the face is left plain
    if(!addDome(builder, face, ring, radius, 0, 2 * Math.PI))
    {
        addPlainFace(builder, face);
        return;
    }

    const normal = FACE_NORMALS[face];
    const axis = Math.floor(face / 2);
    const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);
    const around = (ring.length - 1) * 2;

    // the face : the square, with the dome's rim as a hole
    const contour = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const hole = [];
    for(let j = 0; j < around; j++)
    {
        const [directionU, directionV] = getDirection(2 * Math.PI * j / around);
        hole.push([ring[0][0] * directionU, ring[0][0] * directionV]);
    }

    const ids = [...contour, ...hole].map(([u, v]) =>
    {
        const position = [0, 0, 0];
        position[axis] = normal[axis] * 0.5;
        position[axisU] = u;
        position[axisV] = v;
        return builder.addVertex(position, normal);
    });

    // the indices refer to the contour's points followed by the hole's
    const triangles = THREE.ShapeUtils.triangulateShape(contour.map(([u, v]) => new THREE.Vector2(u, v)), [hole.map(([u, v]) => new THREE.Vector2(u, v))]);
    for(const [a, b, c] of triangles)
    {
        builder.addTriangle(ids[a], ids[b], ids[c]);
    }
}
// a face that carries a single arm : the groove from the face's center to the exit edge, the half of the center pit that closes its end,
// and the flat face around them, a square with a slot cut in from the exit edge that ends in the pit's half-circle rim
function addSingleArmFace(builder, face, arm, ring, radius)
{
    const axes = getArmLocalAxes(face, arm);
    const normal = FACE_NORMALS[face];
    const axis = Math.floor(face / 2);
    const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);

    // the half of the pit that lies opposite the arm : a half turn, centered on the direction away from the arm
    const armAngle = Math.atan2(axes.d[axisV], axes.d[axisU]);
    const startAngle = armAngle + Math.PI / 2;
    const endAngle = armAngle + 3 * Math.PI / 2;
    if(!addDome(builder, face, ring, radius, startAngle, endAngle))
    {
        addPlainFace(builder, face);
        return;
    }

    // the groove, from the center to the edge ; its first ring is the dome's open side
    addGroove(builder, axes, ring, radius, 0, 0.5);

    // the half-circle rim of the dome, from startAngle to endAngle, in the face's (u, v) plane
    const around = (ring.length - 1) * 2;
    const rim = [];
    for(let j = 0; j <= around / 2; j++)
    {
        const [directionU, directionV] = getDirection(startAngle + 2 * Math.PI * j / around);
        rim.push([ring[0][0] * directionU, ring[0][0] * directionV]);
    }

    // the slot's two points on the exit edge : the arm's direction, to the edge, plus or minus the radius to either side
    // slotStart is beside the rim's first point and slotEnd beside its last
    const d = [axes.d[axisU], axes.d[axisV]];
    const side = [-d[1], d[0]];
    const slotStart = [0.5 * d[0] + radius * side[0], 0.5 * d[1] + radius * side[1]];
    const slotEnd = [0.5 * d[0] - radius * side[0], 0.5 * d[1] - radius * side[1]];

    // the square's four edges in walking order, as in addNotchedFace :
    //   edge 0 : v = -0.5      edge 1 : u = +0.5      edge 2 : v = +0.5      edge 3 : u = -0.5
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const exitEdge = d[0] > 0 ? 1 : (d[0] < 0 ? 3 : (d[1] > 0 ? 2 : 0));

    // the walk along the exit edge meets the slot point nearer to its starting corner first, then the rim, then the other slot point
    const startCorner = corners[exitEdge];
    const getSquaredDistance = (point) => (point[0] - startCorner[0]) ** 2 + (point[1] - startCorner[1]) ** 2;
    const slot = getSquaredDistance(slotStart) < getSquaredDistance(slotEnd)
        ? [slotStart, ...rim, slotEnd]
        : [slotEnd, ...[...rim].reverse(), slotStart];

    const contour = [];
    for(let edge = 0; edge < 4; edge++)
    {
        contour.push(corners[edge]);
        if(edge === exitEdge)
        {
            contour.push(...slot);
        }
    }

    const ids = contour.map(([u, v]) =>
    {
        const position = [0, 0, 0];
        position[axis] = normal[axis] * 0.5;
        position[axisU] = u;
        position[axisV] = v;
        return builder.addVertex(position, normal);
    });

    const triangles = THREE.ShapeUtils.triangulateShape(contour.map(([u, v]) => new THREE.Vector2(u, v)), []);
    for(const [a, b, c] of triangles)
    {
        builder.addTriangle(ids[a], ids[b], ids[c]);
    }
}
// #endregion faces

// position, normal, index ; unit cube spanning [-0.5, 0.5]
// supports a plain cube (mask 0n) and, on each face, a single arm or a pair of opposite arms (a straight run across it) so far
export function generateBlockGeometry(mask, options)
{
    const settings = {...DEFAULT_GEOMETRY_OPTIONS, ...options};
    const builder = createMeshBuilder();

    // #region find the arms
    // an arm is a half-width gutter, from an edge to the center of its face ; a straight run across a face is two opposite arms
    // for now : a face carries either a single arm or a pair of opposite arms
    // arms that meet at an angle (an L, a T or a plus shape) would need a crossing in the middle, which is not built yet
    // the scan takes the first complete pair on a face, or else a lone arm, and the rest of that face's bits are reported as unsupported
    const candidates = [];
    for(let face = 0; face < 6; face++)
    {
        const arms = [0, 1, 2, 3].filter((arm) => hasBit(mask, getArmBitIndex(face, arm)));
        const pair = [[0, 1], [2, 3]].find(([armA, armB]) => arms.includes(armA) && arms.includes(armB));
        if(pair != null)
        {
            candidates.push({face: face, arms: pair});
        }
        else if(arms.length === 1)
        {
            candidates.push({face: face, arms: arms});
        }
    }

    const armsByFace = new Map();
    const notchesByFace = new Map();
    let supportedBits = 0n;
    for(const candidate of candidates)
    {
        const exits = candidate.arms.map((arm) => [arm, getArmTargetFace(candidate.face, arm)]);

        // for now : a face may not carry arms and also be notched by another face's arms
        // that case needs the groove and the notch merged into one outline, which is not built yet
        const conflicts = notchesByFace.has(candidate.face) || exits.some(([arm, exitFace]) => armsByFace.has(exitFace));
        if(conflicts)
        {
            continue;
        }

        armsByFace.set(candidate.face, candidate.arms);
        for(const [arm, exitFace] of exits)
        {
            if(!notchesByFace.has(exitFace))
            {
                notchesByFace.set(exitFace, []);
            }
            notchesByFace.get(exitFace).push({armFace: candidate.face, arm: arm});
            supportedBits |= 1n << BigInt(getArmBitIndex(candidate.face, arm));
        }
    }

    // anything else in the mask is not supported yet
    if((mask & ~supportedBits) !== 0n)
    {
        console.error("[voxel-channels] generateBlockGeometry: only a single arm or a pair of opposite arms per face is supported so far, and no face may carry arms and also be notched ; the other mask bits are ignored");
    }
    // #endregion find the arms

    // #region plain cube, or a cube with center pits
    if(armsByFace.size === 0)
    {
        const ring = settings.pitFaces.length > 0 ? generateChannelCrossSection(settings.gutterRadius, settings.segments, "gutter") : null;
        for(let face = 0; face < 6; face++)
        {
            if(settings.pitFaces.includes(face))
            {
                addPitFace(builder, face, ring, settings.gutterRadius);
            }
            else
            {
                addPlainFace(builder, face);
            }
        }
        return builder.toBufferGeometry();
    }

    // for now : pits are only built on a cube without arms
    if(settings.pitFaces.length > 0)
    {
        console.error("[voxel-channels] generateBlockGeometry: pitFaces is only used on a cube without arms for now, it is ignored");
    }
    // #endregion plain cube, or a cube with center pits

    //
    const ring = generateChannelCrossSection(settings.gutterRadius, settings.segments, "gutter");

    for(let face = 0; face < 6; face++)
    {
        const arms = armsByFace.get(face);
        const notches = notchesByFace.get(face);

        if(arms != null && arms.length === 2)
        {
            addOppositeArmsFace(builder, face, arms[0], ring, settings.gutterRadius);
        }
        else if(arms != null)
        {
            addSingleArmFace(builder, face, arms[0], ring, settings.gutterRadius);
        }
        else if(notches != null)
        {
            addNotchedFace(builder, face, notches, ring);
        }
        else
        {
            addPlainFace(builder, face);
        }
    }

    return builder.toBufferGeometry();

    // the stub lines below are now unreachable
    console.error("[voxel-channels] not implemented: generateBlockGeometry");
    return new THREE.BufferGeometry();
}
