import * as THREE from "three";
import {FACE_NORMALS, getArmDirection, getArmTargetFace} from "./cube_topology.js";
import {getArmBitIndex, hasBit} from "./mask.js";

export const DEFAULT_GEOMETRY_OPTIONS = { gutterRadius: 0.1, tubeRadius: 0.25, segments: 4 };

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
// also used for every face that the gutter does not touch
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

// the local axes a gutter is described in : a point is d*t + w*s + n*q
// n is the face's normal, d the direction the gutter runs, w the direction across it
function getGutterLocalAxes(face, runArm)
{
    const n = FACE_NORMALS[face];
    const d = getArmDirection(face, runArm);
    const w = cross(n, d);

    function toWorld(t, s, q)
    {
        return [d[0] * t + w[0] * s + n[0] * q, d[1] * t + w[1] * s + n[1] * q, d[2] * t + w[2] * s + n[2] * q];
    }

    return {n, d, w, toWorld};
}

// the face that carries the gutter : two flat strips and the groove between them
function addGutterFace(builder, face, runArm, ring, radius)
{
    const {n, w, toWorld} = getGutterLocalAxes(face, runArm);

    // the two flat strips beside the groove, from its rim to the cube's edge
    for(const [from, to] of [[radius, 0.5], [-0.5, -radius]])
    {
        const ids = [[-0.5, from], [0.5, from], [0.5, to], [-0.5, to]].map(([t, s]) => builder.addVertex(toWorld(t, s, 0.5), n));
        builder.addTriangle(ids[0], ids[1], ids[2]);
        builder.addTriangle(ids[0], ids[2], ids[3]);
    }

    // the groove : one vertex per ring point at each end of the run
    // the normal points from the groove wall toward the circle's centre, which is in the air
    const startIds = [];
    const endIds = [];
    for(const [across, depth] of ring)
    {
        const normal = [
            n[0] * (-depth / radius) + w[0] * (-across / radius),
            n[1] * (-depth / radius) + w[1] * (-across / radius),
            n[2] * (-depth / radius) + w[2] * (-across / radius),
        ];
        startIds.push(builder.addVertex(toWorld(-0.5, across, 0.5 + depth), normal));
        endIds.push(builder.addVertex(toWorld(0.5, across, 0.5 + depth), normal));
    }
    for(let i = 0; i < ring.length - 1; i++)
    {
        builder.addTriangle(startIds[i], endIds[i], endIds[i + 1]);
        builder.addTriangle(startIds[i], endIds[i + 1], startIds[i + 1]);
    }
}

// a face that gutters exit through : a square with one half-circle notch per gutter, each along the edge it shares with that gutter's face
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
        const {n, w} = getGutterLocalAxes(notch.gutterFace, notch.arm);

        // the notch lies on the edge toward the gutter's own face, which is the face with normal n
        const nAxis = Math.floor(notch.gutterFace / 2);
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
// #endregion faces

// position, normal, index ; unit cube spanning [-0.5, 0.5]
// supports a plain cube (mask 0n) and straight gutters (both opposite arms on a face) so far
export function generateBlockGeometry(mask, options)
{
    const settings = {...DEFAULT_GEOMETRY_OPTIONS, ...options};
    const builder = createMeshBuilder();

    // #region find the gutters
    // for now : straight gutters only, found as both opposite arms set on one face
    // a face with arms on both axes (a plus shape) would need a crossing in the middle, which is not built yet
    // the scan takes the first complete pair on a face and the rest of that face's bits are reported as unsupported
    const candidates = [];
    for(let face = 0; face < 6; face++)
    {
        for(const [armA, armB] of [[0, 1], [2, 3]])
        {
            if(hasBit(mask, getArmBitIndex(face, armA)) && hasBit(mask, getArmBitIndex(face, armB)))
            {
                candidates.push({face: face, armA: armA, armB: armB});
                break;
            }
        }
    }

    const gutterByFace = new Map();
    const notchesByFace = new Map();
    let supportedBits = 0n;
    for(const gutter of candidates)
    {
        const exits = [[gutter.armA, getArmTargetFace(gutter.face, gutter.armA)], [gutter.armB, getArmTargetFace(gutter.face, gutter.armB)]];

        // for now : a face may not carry a gutter and also be notched
        // that case needs the groove and the notch merged into one outline, which is not built yet
        const conflicts = notchesByFace.has(gutter.face) || exits.some(([arm, exitFace]) => gutterByFace.has(exitFace));
        if(conflicts)
        {
            continue;
        }

        gutterByFace.set(gutter.face, gutter);
        for(const [arm, exitFace] of exits)
        {
            if(!notchesByFace.has(exitFace))
            {
                notchesByFace.set(exitFace, []);
            }
            notchesByFace.get(exitFace).push({gutterFace: gutter.face, arm: arm});
            supportedBits |= 1n << BigInt(getArmBitIndex(gutter.face, arm));
        }
    }

    // anything else in the mask is not supported yet
    if((mask & ~supportedBits) !== 0n)
    {
        console.error("[voxel-channels] generateBlockGeometry: only straight gutters are supported so far, and no face may carry a gutter and also be notched ; the other mask bits are ignored");
    }
    // #endregion find the gutters

    // #region plain cube
    if(gutterByFace.size === 0)
    {
        for(let face = 0; face < 6; face++)
        {
            addPlainFace(builder, face);
        }
        return builder.toBufferGeometry();
    }
    // #endregion plain cube

    //
    const ring = generateChannelCrossSection(settings.gutterRadius, settings.segments, "gutter");

    for(let face = 0; face < 6; face++)
    {
        const gutter = gutterByFace.get(face);
        const notches = notchesByFace.get(face);

        if(gutter != null)
        {
            addGutterFace(builder, face, gutter.armA, ring, settings.gutterRadius);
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
