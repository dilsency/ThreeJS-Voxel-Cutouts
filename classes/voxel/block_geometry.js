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

// the face that carries the gutter : two flat strips and the groove between them
// a point is described in a small frame : d*t + w*s + n*q
// n is the face's normal, d the direction the gutter runs, w the direction across it
function addGutterFace(builder, face, runArm, ring, radius)
{
    const n = FACE_NORMALS[face];
    const d = getArmDirection(face, runArm);
    const w = cross(n, d);

    function toWorld(t, s, q)
    {
        return [d[0] * t + w[0] * s + n[0] * q, d[1] * t + w[1] * s + n[1] * q, d[2] * t + w[2] * s + n[2] * q];
    }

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

// a face the gutter exits through : a square with a half-circle notch along the edge it shares with the gutter's face
// the notch comes from the same ring as the groove, so its vertices are identical to the groove's end vertices
function addNotchedEndFace(builder, endFace, face, runArm, ring)
{
    const n = FACE_NORMALS[face];
    const endNormal = FACE_NORMALS[endFace];
    const w = cross(n, getArmDirection(face, runArm));

    // outline in (across, along-the-gutter-face's-normal) coordinates : the square's corners, with the ring along its top edge
    const contour = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5]];
    for(const [across, depth] of ring)
    {
        contour.push([across, 0.5 + depth]);
    }
    contour.push([-0.5, 0.5]);

    const ids = contour.map(([s, q]) => builder.addVertex(
        [endNormal[0] * 0.5 + w[0] * s + n[0] * q, endNormal[1] * 0.5 + w[1] * s + n[1] * q, endNormal[2] * 0.5 + w[2] * s + n[2] * q],
        endNormal));

    const triangles = THREE.ShapeUtils.triangulateShape(contour.map(([s, q]) => new THREE.Vector2(s, q)), []);
    for(const [a, b, c] of triangles)
    {
        builder.addTriangle(ids[a], ids[b], ids[c]);
    }
}
// #endregion faces

// position, normal, index ; unit cube spanning [-0.5, 0.5]
// supports a plain cube (mask 0n) and one straight gutter (both opposite arms on one face) so far
export function generateBlockGeometry(mask, options)
{
    const settings = {...DEFAULT_GEOMETRY_OPTIONS, ...options};
    const builder = createMeshBuilder();

    // find the one straight gutter this version supports : both opposite arms on one face
    let gutter = null;
    for(let face = 0; face < 6 && gutter == null; face++)
    {
        for(const [armA, armB] of [[0, 1], [2, 3]])
        {
            if(hasBit(mask, getArmBitIndex(face, armA)) && hasBit(mask, getArmBitIndex(face, armB)))
            {
                gutter = {face: face, armA: armA, armB: armB};
                break;
            }
        }
    }

    // anything else in the mask is not supported yet
    const supportedBits = gutter == null ? 0n : (1n << BigInt(getArmBitIndex(gutter.face, gutter.armA))) | (1n << BigInt(getArmBitIndex(gutter.face, gutter.armB)));
    if((mask & ~supportedBits) !== 0n)
    {
        console.error("[voxel-channels] generateBlockGeometry: only one straight gutter is supported so far, the other mask bits are ignored");
    }

    // #region plain cube
    if(gutter == null)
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
    const endFaceA = getArmTargetFace(gutter.face, gutter.armA);
    const endFaceB = getArmTargetFace(gutter.face, gutter.armB);

    for(let face = 0; face < 6; face++)
    {
        if(face === gutter.face)
        {
            addGutterFace(builder, face, gutter.armA, ring, settings.gutterRadius);
        }
        else if(face === endFaceA || face === endFaceB)
        {
            addNotchedEndFace(builder, face, gutter.face, gutter.armA, ring);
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
