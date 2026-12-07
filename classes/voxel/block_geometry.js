import * as THREE from "three";
import polygonClipping from "polygon-clipping";
import {FACE_NORMALS, EDGES, getArmDirection, getArmTargetFace, getArmIndexFor, getEdgeIndex} from "./cube_topology.js";
import {getTubeBitIndex, getArmBitIndex, getCarveBitIndex, hasBit} from "./mask.js";
import {getMaskWithoutRoundedEdgeBits} from "./rounded_edges.js";

// pitFaces is TEMPORARY : the faces that get a hemisphere-like pit in their center, and nothing else
// a pit without arms has no state in the mask, so it is requested here instead
// style picks how the gutters are built :
//   "trough" (the default, and the main way) : the faces with the openings cut out of them, plus vertical walls and a flat floor as deep as gutterRadius under every opening, with rectangular notches ; works for any arm data, and the mesh is closed
//   "shell" (a debug view) : only the faces with the openings cut out, no walls or floor, so the mesh is open
//   "swept" (not expected to be used in the future) : the gutters as round swept rings with a dome pit ; only a single arm or a pair of opposite arms per face, other masks fall back to the trough
// the wall of a tube's cylinder is drawn in this many bands, each with its own brightness
const TUBE_SHADE_BANDS = 6;

export const DEFAULT_GEOMETRY_OPTIONS = { gutterRadius: 0.1, tubeRadiusFactor: 1, funnelRadiusFactor: 1, segments: 4, pitFaces: [], style: "trough", troughWallFraction: 0.5, troughInsetFraction: 0.5, rampSegments: 3, lipRadius: 0.1, lipSegments: 4, shaftDepth: 0.3, tubeTaper: 0.55, roundedEdges: [], roundRadius: 0.2, roundSegments: 4 };
// tubeRadiusFactor : the width of a tube's entrance (the funnel on its face) as a multiple of the gutter radius ; 1 is what the main design says (gutters and tubes share one radius, so the channels line up), and the settings panel moves it for testing ; the entrance is kept two gutter radii short of the cube's edge, and never narrower than the gutters
// tubeTaper : how much narrower the tube is at its deepest point than at its mouth, as a fraction of the radius (0 is a straight cylinder, 0.55 a cone that ends at 45 percent of the radius)
// shaftDepth : how far below the floor of a tube's funnel its blind shaft goes (the shaft is kept clear of the shafts of the other faces)
// lipRadius, lipSegments : the bend where the two troughs of an outside edge meet (an edge with the carve bit and an arm on its faces, see getLipEdges) is rounded : the inside of the bend is a quarter circle of lipRadius, drawn as lipSegments flat pieces ; the radius is kept under 0.5 minus twice the gutter radius
// roundedEdges : the cube's edges that are rounded, as indices into EDGES (a quarter circle of roundRadius, drawn as roundSegments flat pieces with smooth normals) ; the arms that run into a rounded edge are left out, with the carve of that edge ; roundRadius is kept under 0.5 minus one and a half gutter radii, so the rounding stays clear of the arms and the pit
// rampSegments : how many flat faces the curved ramp of a concave corner has, from the floor trough's floor to the wall trough's floor (at least 1 ; with an odd number the middle face crosses the mitre line, so it is built as two coplanar pieces, one per half)
// the trough's profile : the wall is vertical down to troughWallFraction of the depth (1 : no slope), then slopes in to a flat floor that is troughInsetFraction of the radius narrower on each side (at most 0.9)

// the ring of 2D points describing a channel sliced across
// x : across the groove ; y : depth, 0 at the cube's surface and negative going into the block
// 'gutter' : a half-circle of segments + 1 points, from the +x rim to the -x rim, both rims exactly on the surface line
// 'tube' : a full circle around the origin of segments points, closed (the first point is not repeated at the end)
export function generateChannelCrossSection(radius, segments, kind)
{
    // #region early return
    if(!(radius > 0) || !Number.isInteger(segments))
    {
        console.error("[voxel-cutouts] generateChannelCrossSection: radius must be above 0 and segments must be a whole number");
        return [];
    }
    if(kind === "gutter" && segments < 2)
    {
        console.error("[voxel-cutouts] generateChannelCrossSection: a gutter needs at least 2 segments");
        return [];
    }
    if(kind === "tube" && segments < 3)
    {
        console.error("[voxel-cutouts] generateChannelCrossSection: a tube needs at least 3 segments");
        return [];
    }
    if(kind !== "gutter" && kind !== "tube")
    {
        console.error("[voxel-cutouts] generateChannelCrossSection: kind must be 'gutter' or 'tube'");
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
    console.error("[voxel-cutouts] not implemented: generateChannelCrossSection");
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
    // the material group of each triangle, in the order they were added
    const triangleGroups = [];
    // a brightness per vertex, 1 for everything but the inside of tubes (which gets darker with depth) ; the gutter material multiplies its color by it
    const shades = [];
    let currentGroup = 0;

    function addVertex(position, normal, shade = 1)
    {
        positions.push(...position.map((value) => (Math.abs(value) < 1e-12 ? 0 : value)));
        normals.push(normal[0], normal[1], normal[2]);
        shades.push(shade, shade, shade);
        return positions.length / 3 - 1;
    }

    // the winding is corrected so that the triangle faces the same way as its vertex normals
    function addTriangle(a, b, c)
    {
        scratchPositionA.fromArray(positions, a * 3);
        scratchPositionB.fromArray(positions, b * 3);
        scratchPositionC.fromArray(positions, c * 3);
        // a triangle with two corners at the same place (where mitred edges collapse into a line) draws nothing, and its edges would be counted twice ; a triangle with three collinear corners is kept, it closes a T-junction
        if(scratchPositionA.distanceToSquared(scratchPositionB) < 1e-18 || scratchPositionB.distanceToSquared(scratchPositionC) < 1e-18 || scratchPositionA.distanceToSquared(scratchPositionC) < 1e-18){return;}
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
        triangleGroups.push(currentGroup);
    }

    // everything added from here on is gutter : the walls, slopes and floors of the troughs, drawn with the second material
    // what was added before it (the cube faces) uses the first material
    function markGutterStart()
    {
        currentGroup = 1;
    }

    // the triangles added from here on use another group (and material) : 2 and up are the faces of the ramps of concave corners (2 + the face's number along the ramp), 1 the rest of the gutter
    function setGroup(group)
    {
        currentGroup = group;
    }

    function toBufferGeometry()
    {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
        geometry.setAttribute("color", new THREE.Float32BufferAttribute(shades, 3));
        // group 0 : the cube faces (material 0), group 1 : the gutter (material 1), groups 2 and up : the faces of the ramps, one group each, counted from the floor trough's side ; a mesh with an array of materials draws only what its groups cover
        // the index list is put in group order, a group being a range of it
        const sorted = [];
        for(let group = 0; group <= Math.max(...triangleGroups, 1); group++)
        {
            const start = sorted.length;
            for(let i = 0; i < triangleGroups.length; i++)
            {
                if(triangleGroups[i] === group){sorted.push(indices[i * 3], indices[i * 3 + 1], indices[i * 3 + 2]);}
            }
            if(sorted.length > start){geometry.addGroup(start, sorted.length - start, group);}
        }
        geometry.setIndex(sorted);
        return geometry;
    }

    return {addVertex, addTriangle, markGutterStart, setGroup, toBufferGeometry};
}

function cross(a, b)
{
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
// #endregion mesh builder

// #region tube cylinders cut into troughs
// the triangles of a face's trough, kept apart so that the cylinder of a tube can be cut out of them before they reach the mesh
function createCapture()
{
    const vertices = [];
    const triangles = [];
    return {
        addVertex(position, normal, shade = 1){ vertices.push({p: position, n: normal, s: shade}); return vertices.length - 1; },
        addTriangle(a, b, c){ triangles.push([vertices[a], vertices[b], vertices[c]]); },
        triangles: triangles,
    };
}

// keeps the part of a convex polygon of vertices ({p, n, s}) where distance(vertex) * sign >= 0, with a tolerance ; positions, normals and shades are interpolated at the cut
function clipPolygon(polygon, distance, sign, tolerance)
{
    const result = [];
    for(let i = 0; i < polygon.length; i++)
    {
        const current = polygon[i];
        const next = polygon[(i + 1) % polygon.length];
        const currentDistance = distance(current) * sign;
        const nextDistance = distance(next) * sign;
        if(currentDistance >= -tolerance){result.push(current);}
        if((currentDistance > tolerance && nextDistance < -tolerance) || (currentDistance < -tolerance && nextDistance > tolerance))
        {
            const t = currentDistance / (currentDistance - nextDistance);
            result.push({
                p: current.p.map((value, k) => value + (next.p[k] - value) * t),
                n: current.n.map((value, k) => value + (next.n[k] - value) * t),
                s: current.s + (next.s - current.s) * t,
            });
        }
    }
    return result;
}

// the area of a flat polygon in 3D (0 for fewer than 3 corners)
function getPolygonArea(polygon)
{
    let x = 0;
    let y = 0;
    let z = 0;
    for(let i = 0; i < polygon.length; i++)
    {
        const a = polygon[i].p;
        const b = polygon[(i + 1) % polygon.length].p;
        x += a[1] * b[2] - a[2] * b[1];
        y += a[2] * b[0] - a[0] * b[2];
        z += a[0] * b[1] - a[1] * b[0];
    }
    return Math.hypot(x, y, z) / 2;
}

// a triangle of the trough minus the ring, as triangles, or null when it has no area in the (u, v) plane (a wall) or the cut fails
// the new corners are on the ring or where the ring crosses the triangle's edges ; the depth of a new corner comes from the triangle's plane
function cutFlatTriangle(triangle, ringPoints, getUV, makePoint, getDepth)
{
    const corners = triangle.map((vertex) => getUV(vertex.p));
    const area = ((corners[1][0] - corners[0][0]) * (corners[2][1] - corners[0][1]) - (corners[1][1] - corners[0][1]) * (corners[2][0] - corners[0][0])) / 2;
    if(Math.abs(area) < 1e-10){return null;}

    // the plane : depth = a * u + b * v + c
    const depths = triangle.map((vertex) => getDepth(vertex.p));
    const determinant = 2 * area;
    const a = ((depths[1] - depths[0]) * (corners[2][1] - corners[0][1]) - (depths[2] - depths[0]) * (corners[1][1] - corners[0][1])) / determinant;
    const b = ((corners[1][0] - corners[0][0]) * (depths[2] - depths[0]) - (corners[2][0] - corners[0][0]) * (depths[1] - depths[0])) / determinant;
    const c = depths[0] - a * corners[0][0] - b * corners[0][1];

    let result;
    try
    {
        result = polygonClipping.difference([[...corners, corners[0]]], [[...ringPoints, ringPoints[0]]]);
    }
    catch(error)
    {
        return null;
    }

    const makeVertex = ([u, v]) =>
    {
        // a corner of the triangle itself stays exactly where it was
        const index = corners.findIndex(([cu, cv]) => Math.abs(cu - u) < 1e-12 && Math.abs(cv - v) < 1e-12);
        if(index >= 0){return triangle[index];}
        return {p: makePoint(u, v, a * u + b * v + c), n: triangle[0].n, s: triangle[0].s};
    };
    const pieces = [];
    for(const polygon of result)
    {
        const rings = polygon.map((points) => ((points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1]) ? points.slice(0, -1) : points));
        const all = rings.flat();
        for(const [i, j, k] of THREE.ShapeUtils.triangulateShape(rings[0].map(([u, v]) => new THREE.Vector2(u, v)), rings.slice(1).map((ring) => ring.map(([u, v]) => new THREE.Vector2(u, v)))))
        {
            pieces.push([makeVertex(all[i]), makeVertex(all[j]), makeVertex(all[k])]);
        }
    }
    return pieces;
}

// the trough of a face with a tube : removes everything inside the tube's vertical cylinder (a convex ring of points, in the face's (u, v) plane) from the captured triangles, adds what is left to the builder,
// then builds the cylinder's wall along every edge where the trough now ends at the ring, from the trough's surface down to cylinderDepth, with the brightness falling off with depth, and the pitch black cap
function cutCylinderOutOfTrough(builder, capture, ringPoints, cylinderDepth, {axis, axisU, axisV, normal}, taper)
{
    const ringRadius = Math.hypot(ringPoints[0][0], ringPoints[0][1]);
    const tolerance = 1e-9;
    const count = ringPoints.length;
    const getUV = (point) => [point[axisU], point[axisV]];
    const getDepth = (point) => 0.5 - normal[axis] * point[axis];
    const makePoint = (u, v, down) => { const point = [0, 0, 0]; point[axis] = normal[axis] * (0.5 - down); point[axisU] = u; point[axisV] = v; return point; };

    // each ring edge : its outward direction, a point on it, and its length
    const sides = ringPoints.map(([pu, pv], i) =>
    {
        const [qu, qv] = ringPoints[(i + 1) % count];
        const length = Math.hypot(qu - pu, qv - pv);
        let outU = (qv - pv) / length;
        let outV = -(qu - pu) / length;
        if(outU * (pu + qu) + outV * (pv + qv) < 0){outU = -outU; outV = -outV;}
        return {pu, pv, qu, qv, outU, outV, length};
    });
    const sideDistance = (side) => (vertex) => { const [u, v] = getUV(vertex.p); return (u - side.pu) * side.outU + (v - side.pv) * side.outV; };

    // the kept pieces : outside of the ring, or lying in one of its planes (the walls of the pit's own outline)
    let kept = [];
    for(const triangle of capture.triangles)
    {
        // a triangle that lies wholly outside one of the ring's planes is not cut, so that its edges stay whole
        if(sides.some((side) => triangle.every((vertex) => sideDistance(side)(vertex) > tolerance)))
        {
            kept.push(triangle);
            continue;
        }
        const flatPieces = cutFlatTriangle(triangle, ringPoints, getUV, makePoint, getDepth);
        if(flatPieces != null)
        {
            kept.push(...flatPieces);
            continue;
        }
        let remaining = triangle;
        const pieces = [];
        let coplanar = false;
        for(const side of sides)
        {
            const distance = sideDistance(side);
            if(remaining.every((vertex) => Math.abs(distance(vertex)) <= tolerance))
            {
                coplanar = true;
                break;
            }
            const outside = clipPolygon(remaining, distance, 1, tolerance);
            if(outside.length >= 3 && outside.some((vertex) => distance(vertex) > tolerance)){pieces.push(outside);}
            remaining = clipPolygon(remaining, distance, -1, tolerance);
            if(remaining.length < 3){break;}
        }
        // a triangle that only touches the ring, with nothing of it inside, is kept whole, so that its edges are not split for nothing
        const touchesOnly = !coplanar && getPolygonArea(remaining) < 1e-12;
        if(coplanar || touchesOnly){kept.push(triangle);}
        else{kept.push(...pieces);}
    }

    // a sliver with no area (a spike the cut can leave along an edge) is dropped, it would only add edges
    kept = kept.filter((polygon) => getPolygonArea(polygon) > 1e-12);

    // cutting along the ring's planes can split an edge of a piece where the piece next to it is not split : every vertex that lies on the inside of another piece's edge is added to that edge
    const allVertices = kept.flat();
    for(let index = 0; index < kept.length; index++)
    {
        const polygon = kept[index];
        const healed = [];
        for(let i = 0; i < polygon.length; i++)
        {
            const a = polygon[i];
            const b = polygon[(i + 1) % polygon.length];
            healed.push(a);
            const edge = b.p.map((value, k) => value - a.p[k]);
            const edgeLengthSquared = edge[0] * edge[0] + edge[1] * edge[1] + edge[2] * edge[2];
            if(edgeLengthSquared < 1e-18){continue;}
            const onEdge = [];
            for(const vertex of allVertices)
            {
                const offset = vertex.p.map((value, k) => value - a.p[k]);
                const t = (offset[0] * edge[0] + offset[1] * edge[1] + offset[2] * edge[2]) / edgeLengthSquared;
                if(t <= 1e-6 || t >= 1 - 1e-6){continue;}
                const distanceSquared = offset.reduce((sum, value, k) => sum + (value - edge[k] * t) ** 2, 0);
                if(distanceSquared < 1e-14 && !onEdge.some((entry) => entry.t > t - 1e-6 && entry.t < t + 1e-6)){onEdge.push({t, vertex});}
            }
            onEdge.sort((x, y) => x.t - y.t);
            for(const {vertex} of onEdge){healed.push(vertex);}
        }
        kept[index] = healed;
    }

    // the kept pieces go to the mesh as triangle fans, and their edges are counted
    const edgeCounts = new Map();
    const keyOf = (point) => point.map((value) => Math.round(value * 1e7)).join(",");
    for(const polygon of kept)
    {
        for(let k = 1; k + 1 < polygon.length; k++)
        {
            const corners = [polygon[0], polygon[k], polygon[k + 1]];
            const ids = corners.map((vertex) => builder.addVertex(vertex.p, vertex.n, vertex.s));
            builder.addTriangle(ids[0], ids[1], ids[2]);
        }
        for(let i = 0; i < polygon.length; i++)
        {
            const a = polygon[i];
            const b = polygon[(i + 1) % polygon.length];
            if(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) < 1e-9){continue;}
            const key = [keyOf(a.p), keyOf(b.p)].sort().join("|");
            const entry = edgeCounts.get(key) ?? {count: 0, a, b};
            entry.count++;
            edgeCounts.set(key, entry);
        }
    }

    // the wall of the cylinder : under every edge used once that lies along a ring edge and is not at the face's own level
    const bottomPoints = [];
    const shadeAt = (down) => (1 - down / cylinderDepth) ** 2;
    const getColumn = (down) =>
    {
        const depths = [down];
        for(let band = 1; band < TUBE_SHADE_BANDS; band++)
        {
            const bandDepth = band * cylinderDepth / TUBE_SHADE_BANDS;
            if(bandDepth > down + 1e-9){depths.push(bandDepth);}
        }
        if(cylinderDepth > down + 1e-9){depths.push(cylinderDepth);}
        return depths;
    };
    for(const {count: uses, a, b} of edgeCounts.values())
    {
        if(uses !== 1){continue;}
        const [au, av] = getUV(a.p);
        const [bu, bv] = getUV(b.p);
        if(Math.hypot(au - bu, av - bv) < 1e-9){continue;}
        const downA = getDepth(a.p);
        const downB = getDepth(b.p);
        if(downA < 1e-9 && downB < 1e-9){continue;}
        const side = sides.find((candidate) =>
        {
            const along = (u, v) => ((u - candidate.pu) * (candidate.qu - candidate.pu) + (v - candidate.pv) * (candidate.qv - candidate.pv)) / candidate.length;
            const onPlane = (u, v) => Math.abs((u - candidate.pu) * candidate.outU + (v - candidate.pv) * candidate.outV) < 1e-7;
            const within = (u, v) => along(u, v) > -1e-7 && along(u, v) < candidate.length + 1e-7;
            return onPlane(au, av) && onPlane(bu, bv) && within(au, av) && within(bu, bv);
        });
        if(side == null){continue;}

        // the wall leans in as it goes down : it faces a little toward the tube's mouth
        const tilt = taper * ringRadius / cylinderDepth;
        const tiltLength = Math.hypot(1, tilt);
        const wallNormal = [0, 0, 0];
        wallNormal[axisU] = -side.outU / tiltLength;
        wallNormal[axisV] = -side.outV / tiltLength;
        wallNormal[axis] = normal[axis] * tilt / tiltLength;
        const columnA = getColumn(downA);
        const columnB = getColumn(downB);
        bottomPoints.push([au, av], [bu, bv]);
        // a column starts on the ring, where the trough ends at the cylinder, and narrows from there down to the cap's ring
        const scaleAt = (down, top) => (cylinderDepth > top + 1e-9 ? 1 - taper * (down - top) / (cylinderDepth - top) : 1);
        const idsA = columnA.map((down) => builder.addVertex(makePoint(au * scaleAt(down, downA), av * scaleAt(down, downA), down), wallNormal, shadeAt(down)));
        const idsB = columnB.map((down) => builder.addVertex(makePoint(bu * scaleAt(down, downB), bv * scaleAt(down, downB), down), wallNormal, shadeAt(down)));
        // a strip between the two columns : each step advances the column whose next point is higher up
        let i = 0;
        let j = 0;
        while(i + 1 < columnA.length || j + 1 < columnB.length)
        {
            const advanceA = j + 1 >= columnB.length || (i + 1 < columnA.length && columnA[i + 1] <= columnB[j + 1]);
            if(advanceA)
            {
                builder.addTriangle(idsA[i], idsB[j], idsA[i + 1]);
                i++;
            }
            else
            {
                builder.addTriangle(idsA[i], idsB[j], idsB[j + 1]);
                j++;
            }
        }
    }

    // the pitch black cap
    // the cap's outline has a point wherever the wall's bottom has one
    const capRing = [];
    for(const side of sides)
    {
        capRing.push([side.pu, side.pv]);
        const along = (point) => ((point[0] - side.pu) * (side.qu - side.pu) + (point[1] - side.pv) * (side.qv - side.pv)) / side.length;
        const onSide = [];
        for(const point of bottomPoints)
        {
            const t = along(point) / side.length;
            const offPlane = Math.abs((point[0] - side.pu) * side.outU + (point[1] - side.pv) * side.outV);
            if(offPlane < 1e-7 && t > 1e-6 && t < 1 - 1e-6 && !onSide.some((entry) => Math.abs(entry.t - t) < 1e-6)){onSide.push({t, point});}
        }
        onSide.sort((x, y) => x.t - y.t);
        for(const {point} of onSide){capRing.push(point);}
    }
    const capScale = 1 - taper;
    const capIds = capRing.map(([u, v]) => builder.addVertex(makePoint(u * capScale, v * capScale, cylinderDepth), normal, 0));
    for(const [a, b, c] of THREE.ShapeUtils.triangulateShape(capRing.map(([u, v]) => new THREE.Vector2(u * capScale, v * capScale)), []))
    {
        builder.addTriangle(capIds[a], capIds[b], capIds[c]);
    }
}
// #endregion tube cylinders cut into troughs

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
        console.error("[voxel-cutouts] addDome: a dome needs a ring with an even segment count");
        return false;
    }
    const around = (ring.length - 1) * 2;
    const steps = Math.round(around * (endAngle - startAngle) / (2 * Math.PI));
    if(!(endAngle > startAngle) || steps < 1 || steps > around || Math.abs(around * (endAngle - startAngle) / (2 * Math.PI) - steps) > 1e-6)
    {
        console.error("[voxel-cutouts] addDome: the angle range must be above 0, at most a full turn, and a whole number of steps");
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

// #region rounded edges
// a rounded edge replaces the sharp corner of faces A and B by a quarter circle of the given radius, drawn as a polyline of flat pieces
// in the plane of the two faces, with the edge at (nA * 0.5, nB * 0.5) (nA and nB are the faces' normals along their axes), the circle's center is the radius in from both faces
// the polyline's points are the same on the two end faces and on the curved strip, so the mesh stays closed
function getRoundedEdgeArc(edge, radius, segments)
{
    const [faceA, faceB] = EDGES[edge];
    const axisA = Math.floor(faceA / 2);
    const axisB = Math.floor(faceB / 2);
    const axisC = 3 - axisA - axisB;
    const signA = FACE_NORMALS[faceA][axisA];
    const signB = FACE_NORMALS[faceB][axisB];
    // an even count, at least 2 : where three rounded edges meet at a corner, their three strips meet at the middle of the arcs, which has to be a point of the arc (see getStripReach)
    const count = Math.max(2, 2 * Math.ceil(Math.round(segments) / 2));
    // the points on the arc, from face A's surface to face B's, each with its outward normal (in the plane's two axes)
    const points = [];
    for(let i = 0; i <= count; i++)
    {
        const angle = (Math.PI / 2) * i / count;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        points.push({a: signA * (0.5 - radius + radius * cos), b: signB * (0.5 - radius + radius * sin), normalA: signA * cos, normalB: signB * sin});
    }
    return {faceA, faceB, axisA, axisB, axisC, signA, signB, points};
}

// the shapes cut out of the faces, in each face's (u, v) plane, reaching past the square by the margin
function addRoundedEdgeShapes(shapesByFace, roundedEdges, radius, segments, margin)
{
    for(const edge of roundedEdges)
    {
        const {faceA, faceB, axisA, axisB, axisC, signA, signB, points} = getRoundedEdgeArc(edge, radius, segments);
        // a shape given by its points as {axis: value} is read in a face's (u, v) plane
        const addShape = (face, corners) =>
        {
            const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== Math.floor(face / 2));
            shapesByFace[face].push(corners.map((corner) => [corner[axisU], corner[axisV]]));
        };
        const corner = (valueA, valueB, valueC) =>
        {
            const result = [0, 0, 0];
            result[axisA] = valueA;
            result[axisB] = valueB;
            result[axisC] = valueC;
            return result;
        };
        const reach = 0.5 + margin;
        // face A : the strip from the radius in from the edge out past it, along the whole edge
        // (the face's own axis is axisA, so its (u, v) plane has axisB and axisC)
        addShape(faceA, [corner(0, signB * (0.5 - radius), -reach), corner(0, signB * reach, -reach), corner(0, signB * reach, reach), corner(0, signB * (0.5 - radius), reach)]);
        addShape(faceB, [corner(signA * (0.5 - radius), 0, -reach), corner(signA * reach, 0, -reach), corner(signA * reach, 0, reach), corner(signA * (0.5 - radius), 0, reach)]);
        // the two end faces : the corner outside the arc
        const outside = [corner(signA * reach, signB * (0.5 - radius), 0), corner(signA * reach, signB * reach, 0), corner(signA * (0.5 - radius), signB * reach, 0)];
        const shape = [...points.map((point) => corner(point.a, point.b, 0)), ...outside.slice(2), ...outside.slice(0, 2).reverse()];
        for(const endFace of [axisC * 2, axisC * 2 + 1])
        {
            addShape(endFace, shape);
        }
    }
}

// the curved strips between the faces, one flat quad per piece of the arc, with the normals of the circle at each point
// a strip runs the whole length of its edge, except at a corner where another rounded edge meets it : there the two strips meet along a mitre line (see getStripReach)
function addRoundedEdgeStrips(builder, roundedEdges, radius, segments)
{
    for(const edge of roundedEdges)
    {
        const {faceA, faceB, axisA, axisB, axisC, points} = getRoundedEdgeArc(edge, radius, segments);
        const addPoint = (point, along) =>
        {
            const position = [0, 0, 0];
            position[axisA] = point.a;
            position[axisB] = point.b;
            position[axisC] = along;
            const normal = [0, 0, 0];
            normal[axisA] = point.normalA;
            normal[axisB] = point.normalB;
            return builder.addVertex(position, normal);
        };
        // how far the strip reaches from the middle of the edge at each point of the arc, at the end on the +axisC side and the -axisC side
        const reachHigh = getStripReach(roundedEdges, faceA, faceB, axisC * 2, radius, points.length - 1);
        const reachLow = getStripReach(roundedEdges, faceA, faceB, axisC * 2 + 1, radius, points.length - 1);
        for(let i = 0; i < points.length - 1; i++)
        {
            const ids = [addPoint(points[i], -reachLow[i]), addPoint(points[i + 1], -reachLow[i + 1]), addPoint(points[i + 1], reachHigh[i + 1]), addPoint(points[i], reachHigh[i])];
            builder.addTriangle(ids[0], ids[1], ids[2]);
            builder.addTriangle(ids[0], ids[2], ids[3]);
        }
    }
}

// how far (along the edge, from the middle, at most 0.5) a rounded edge's strip reaches at each point of its arc, at the end that lies on endFace
// the end's corner has three edges, this one (faces A and B), one between A and endFace, one between B and endFace
// when the one between A and endFace is rounded too, the strip stops where that edge's rounding begins, which is the radius in from the end where the strip is on face A and all the way out where it is on face B ; the other way round for the edge between B and endFace
// where both are rounded the strip stops at the nearer of the two, so the three strips meet on three mitre lines at the corner
// the arc points are shared with the other edges' arcs (same radius, same segments), so the mitre lines join up vertex to vertex
function getStripReach(roundedEdges, faceA, faceB, endFace, radius, count)
{
    const reach = [];
    const roundedAtA = roundedEdges.includes(getEdgeIndex(faceA, endFace));
    const roundedAtB = roundedEdges.includes(getEdgeIndex(faceB, endFace));
    for(let i = 0; i <= count; i++)
    {
        const angle = (Math.PI / 2) * i / count;
        let value = 0.5;
        if(roundedAtA){value = Math.min(value, 0.5 - radius + radius * Math.sin(angle));}
        if(roundedAtB){value = Math.min(value, 0.5 - radius + radius * Math.cos(angle));}
        reach.push(value);
    }
    return reach;
}
// #endregion rounded edges

// #region ramps
// the carve edges that get a ramp pocket : the ones whose two faces have no arm of their own
// (with an arm on one of the faces, the carve slots join that arm's trough instead, see the slots in generateShellGeometry)
function getRampEdges(mask)
{
    const hasOwnArm = (face) => [0, 1, 2, 3].some((arm) => hasBit(mask, getArmBitIndex(face, arm)));
    const edges = new Set();
    for(const [edge, [faceA, faceB]] of EDGES.entries())
    {
        if(hasBit(mask, getCarveBitIndex(edge)) && !hasOwnArm(faceA) && !hasOwnArm(faceB))
        {
            edges.add(edge);
        }
    }
    return edges;
}

// the pocket of a concave corner, where the floor's trough turns up into the wall's trough
// da and db are the depths below the two faces of the edge, so the crease is at (0, 0) and the pocket lies in the triangle da + db <= radius :
// the ramp is a quarter circle around the crease, radius = the gutter radius, from the floor trough's floor up to the wall trough's floor, drawn as a polyline of rampSegments flat faces (each at its own angle, so it reads as a curve)
// the region is split by the mitre line da = db into two halves, each the continuation of one of the two troughs :
// the half with da <= db continues the floor trough (it enters through the da = 0 side, its cross-section follows the depth db), the half with db <= da continues the wall trough (depth da)
// so at both entrances the pocket has exactly the trough's trapezoid cross-section, which is also what the faces are cut with (the notch shapes, see the slots in generateShellGeometry)
// the cross-section across the edge is the trough profile : half-width radius down to the wall depth, then narrowing to the floor's half-width
// every vertex comes from the same formulas on both sides of a seam, so the mesh stays closed
function addRampPockets(builder, rampEdges, radius, wallDepth, floorInset, rampSegments = 2)
{
    const getHalfWidth = (depth) => (radius - wallDepth > 1e-9 && depth > wallDepth) ? radius - floorInset * (depth - wallDepth) / (radius - wallDepth) : radius;
    // the profile depths where a surface changes direction : the side walls break where the profile does
    // (levels in between, from the ramp's corners, are only added away from the cut face's straight edge, where a vertex would not be matched)
    const wallLevels = [0];
    if(wallDepth > 1e-9 && wallDepth < radius - 1e-9){wallLevels.push(wallDepth);}
    wallLevels.push(radius);

    // the ramp's polyline, in one half's (t, s) coordinates : points on the circle of the gutter radius around the crease, from the mitre line (t = s) to the entrance (t = 0, s = radius)
    // rampPoints[0] is on the mitre line, the last one is at the entrance ; s grows along the list
    // the polyline has rampSegments flat pieces over the whole quarter circle, so an odd count has a piece that crosses the mitre line : each half then starts at the point where that piece meets the line (its midpoint, by symmetry)
    const pieces = Math.max(1, Math.round(rampSegments));
    const rampSegmentsTotal = pieces;
    const rampPoints = [];
    for(let i = 0; i <= pieces; i++)
    {
        const angle = Math.PI / 2 - (Math.PI / 2) * i / pieces;
        if(angle > Math.PI / 4 + 1e-9)
        {
            rampPoints.push(i === 0 ? [0, radius] : [radius * Math.cos(angle), radius * Math.sin(angle)]);
            continue;
        }
        const [t, s] = rampPoints[rampPoints.length - 1];
        rampPoints.push(Math.abs(angle - Math.PI / 4) < 1e-9 ? [radius * Math.SQRT1_2, radius * Math.SQRT1_2] : [(t + s) / 2, (t + s) / 2]);
        break;
    }
    rampPoints.reverse();
    const mitreDepth = rampPoints[0][1];
    // where the ramp is, at a profile depth s (at least the mitre's) : the t along the polyline
    const getRampT = (s) =>
    {
        for(let i = 0; i < rampPoints.length - 1; i++)
        {
            const [ta, sa] = rampPoints[i];
            const [tb, sb] = rampPoints[i + 1];
            if(s <= sb + 1e-12){return ta + (tb - ta) * (s - sa) / (sb - sa);}
        }
        return 0;
    };
    // how far a half reaches in the other depth at a profile depth s : up the mitre line to the polyline, then back along it
    const getReach = (s) => (s <= mitreDepth ? s : getRampT(s));
    // the corners of the half's outline strictly between two profile depths
    const getBreaks = (s0, s1) => rampPoints.filter(([t, s]) => s > s0 + 1e-9 && s < s1 - 1e-9);

    for(const edge of rampEdges)
    {
        const [faceA, faceB] = EDGES[edge];
        const axisA = Math.floor(faceA / 2);
        const axisB = Math.floor(faceB / 2);
        const axisC = 3 - axisA - axisB;
        const signA = FACE_NORMALS[faceA][axisA];
        const signB = FACE_NORMALS[faceB][axisB];

        for(const profileIsB of [true, false])
        {
            // s is the depth the profile follows (the larger one), t the other depth, z the position along the edge
            // the half that continues the floor trough follows the depth below face B, the other one the depth below face A
            const toPosition = (t, s, z) =>
            {
                const depthA = profileIsB ? t : s;
                const depthB = profileIsB ? s : t;
                const position = [0, 0, 0];
                position[axisA] = signA * (0.5 - depthA);
                position[axisB] = signB * (0.5 - depthB);
                position[axisC] = z;
                return position;
            };
            // a normal given in (t, s, z) turned into the world's axes ; moving deeper moves against the face's normal
            const toNormal = (nt, ns, nz) =>
            {
                const length = Math.hypot(nt, ns, nz);
                const normal = [0, 0, 0];
                normal[axisA] = -signA * (profileIsB ? nt : ns) / length;
                normal[axisB] = -signB * (profileIsB ? ns : nt) / length;
                normal[axisC] = nz / length;
                return normal;
            };
            // a flat convex polygon, as a fan
            const addPolygon = (corners, normal) =>
            {
                const ids = corners.map(([t, s, z]) => builder.addVertex(toPosition(t, s, z), normal));
                for(let i = 1; i < ids.length - 1; i++)
                {
                    builder.addTriangle(ids[0], ids[i], ids[i + 1]);
                }
            };

            // the two side walls : the profile's wall or slope, over the strip of the triangle from profile depth s0 to s1
            // a strip that contains corners of the ramp's polyline also has them as corners
            for(let i = 0; i < wallLevels.length - 1; i++)
            {
                const s0 = wallLevels[i];
                const s1 = wallLevels[i + 1];
                const w0 = getHalfWidth(s0);
                const w1 = getHalfWidth(s1);
                const slope = (w1 - w0) / (s1 - s0);
                for(const side of [1, -1])
                {
                    const corners = [[0, s0, side * w0], [getReach(s0), s0, side * w0]];
                    for(const [t, s] of getBreaks(s0, s1))
                    {
                        corners.push([t, s, side * getHalfWidth(s)]);
                    }
                    corners.push([getReach(s1), s1, side * w1], [0, s1, side * w1]);
                    addPolygon(corners, toNormal(0, slope, -side));
                }
            }

            // the ramp itself, facing the crease : one flat face for each piece of the polyline, from the mitre line out to the entrance
            // a piece that crosses the profile's wall depth gets a corner there on both sides, matching the side walls
            for(let i = 0; i < rampPoints.length - 1; i++)
            {
                // the face's number along the whole quarter circle, from the entrance of the half that follows the depth below face B (the floor trough's) ; the other half counts back from the other end, so the two pieces of a face that crosses the mitre line agree
                const pieceCount = rampPoints.length - 1;
                builder.setGroup(2 + (profileIsB ? pieceCount - 1 - i : rampSegmentsTotal - pieceCount + i));
                const [ta, sa] = rampPoints[i];
                const [tb, sb] = rampPoints[i + 1];
                const levels = [sa];
                if(wallDepth > sa + 1e-9 && wallDepth < sb - 1e-9){levels.push(wallDepth);}
                levels.push(sb);
                const corners = [];
                for(const side of [1, -1])
                {
                    for(const s of (side === 1 ? levels : [...levels].reverse()))
                    {
                        corners.push([s === sa ? ta : (s === sb ? tb : getRampT(s)), s, side * getHalfWidth(s)]);
                    }
                }
                addPolygon(corners, toNormal(-(sb - sa), tb - ta, 0));
            }
            builder.setGroup(1);
        }
    }
}
// #endregion ramps

// whether a point lies inside a ring (a list of [u, v]), by counting the ring's edges that a ray along +u crosses
function isPointInRing(point, ring)
{
    let inside = false;
    for(let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    {
        const [ui, vi] = ring[i];
        const [uj, vj] = ring[j];
        if((vi > point[1]) !== (vj > point[1]) && point[0] < (uj - ui) * (point[1] - vi) / (vj - vi) + ui)
        {
            inside = !inside;
        }
    }
    return inside;
}

// #region lips
// the edges that get a rounded bend : the carve edges that are not ramps, so at least one of the two faces has an arm of its own (an outside corner, where the two troughs meet)
// it needs a slope or a wall in the profile : without a wall the corner would have no flat start for the arc
function getLipEdges(mask, rampEdges, wallDepth)
{
    const edges = new Set();
    if(!(wallDepth > 1e-9)){return edges;}
    for(const edge of EDGES.keys())
    {
        if(hasBit(mask, getCarveBitIndex(edge)) && !rampEdges.has(edge))
        {
            edges.add(edge);
        }
    }
    return edges;
}

// the bend of an outside edge : the two troughs would meet on the mitre plane, in a sharp inside corner (the solid left between them is da >= h and db >= h, with da and db the depths below the two faces and h the depth of the profile there)
// with a rounded bend the solid's corner is cut away by a quarter circle around (h + radius, h + radius), tangent to both floors, so the two troughs stop radius further out (getPosition shifts them by depth + radius) and this fills in between
// the profile has a slice at each of its points below the surface (the foot of the wall, the two ends of the floor, the foot of the other wall), each with its own h ; between two slices the arcs are joined by quads, and each end gets a fan in the plane of its wall
// the normals are those of the flat pieces, so the bend reads as a curve like the ramp does
function addLipFillets(builder, lipEdges, troughRing, lipRadius, lipSegments)
{
    const slices = troughRing.filter(([across, depth]) => depth < -1e-9).map(([across, depth]) => ({z: across, h: -depth}));
    if(slices.length < 2){return;}
    const pieces = Math.max(1, Math.round(lipSegments));

    for(const edge of lipEdges)
    {
        const [faceA, faceB] = EDGES[edge];
        const axisA = Math.floor(faceA / 2);
        const axisB = Math.floor(faceB / 2);
        const axisC = 3 - axisA - axisB;
        const signA = FACE_NORMALS[faceA][axisA];
        const signB = FACE_NORMALS[faceB][axisB];
        const toPosition = (da, db, z) =>
        {
            const position = [0, 0, 0];
            position[axisA] = signA * (0.5 - da);
            position[axisB] = signB * (0.5 - db);
            position[axisC] = z;
            return position;
        };
        // a point of the arc of a slice, and the direction away from the arc's center (out of the solid), as a world vector
        const arcPoint = (slice, k) =>
        {
            const angle = (Math.PI / 2) * k / pieces;
            const da = slice.h + lipRadius - lipRadius * Math.cos(angle);
            const db = slice.h + lipRadius - lipRadius * Math.sin(angle);
            const away = [0, 0, 0];
            away[axisA] = -signA * (da - slice.h - lipRadius);
            away[axisB] = -signB * (db - slice.h - lipRadius);
            return {position: toPosition(da, db, slice.z), away: away};
        };
        const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const normalize = (v) => { const length = Math.hypot(...v) || 1; return v.map((value) => value / length); };
        const arcs = slices.map((slice) => Array.from({length: pieces + 1}, (unused, k) => arcPoint(slice, k)));

        // between two slices : a quad for each piece of the arc, with its own flat normal (the part of the sphere-ish sweep that faces out of the solid)
        for(let j = 0; j < slices.length - 1; j++)
        {
            for(let i = 0; i < pieces; i++)
            {
                const corners = [arcs[j][i], arcs[j][i + 1], arcs[j + 1][i + 1], arcs[j + 1][i]];
                let normal = normalize(cross(sub(corners[2].position, corners[0].position), sub(corners[3].position, corners[1].position)));
                const away = corners.reduce((sum, corner) => [sum[0] + corner.away[0], sum[1] + corner.away[1], sum[2] + corner.away[2]], [0, 0, 0]);
                if(normal[0] * away[0] + normal[1] * away[1] + normal[2] * away[2] < 0){normal = normal.map((value) => -value);}
                const ids = corners.map((corner) => builder.addVertex(corner.position, normal));
                builder.addTriangle(ids[0], ids[1], ids[2]);
                builder.addTriangle(ids[0], ids[2], ids[3]);
            }
        }

        // the two ends, in the plane of the wall : a fan from the corner on the cube's edge to the arc
        for(const end of [0, slices.length - 1])
        {
            const slice = slices[end];
            const normal = [0, 0, 0];
            normal[axisC] = slice.z > 0 ? -1 : 1;
            const top = builder.addVertex(toPosition(0, 0, slice.z), normal);
            const ids = arcs[end].map((point) => builder.addVertex(point.position, normal));
            for(let k = 0; k < pieces; k++)
            {
                builder.addTriangle(top, ids[k], ids[k + 1]);
            }
        }
    }
}
// #endregion lips

// TEMPORARY test version, used by the skipInterior and trough options : the six faces with every opening cut out of them
// with skipInterior nothing else is built, so the mesh is open ; with trough each opening also gets vertical walls and a flat floor (see the troughs region below)
// it works for any arm data, including what generateBlockGeometry does not build yet
// each face is the square minus the 2D shapes of its openings, computed with polygon-clipping, so arms, the pit and notches may overlap freely :
//   an arm is a slot from the face's center out past its exit edge, any face with arms also has the pit's disc,
//   and an arm's exit face gets a notch, the groove's half-circle ring along the edge it shares with the arm's face
function generateShellGeometry(mask, settings)
{
    const builder = createMeshBuilder();
    const radius = settings.gutterRadius;
    const ring = generateChannelCrossSection(radius, settings.segments, "gutter");
    // the arms that run into a rounded edge and the carves of a rounded edge are left out (the rounding removes the edge they would exit through), every other arm is kept
    mask = getMaskWithoutRoundedEdgeBits(mask, settings.roundedEdges);

    // #region early return
    // a ring that could not be made has already been reported ; the plain cube is returned
    if(ring.length === 0)
    {
        for(let face = 0; face < 6; face++)
        {
            addPlainFace(builder, face);
        }
        return builder.toBufferGeometry();
    }
    // #endregion early return

    // #region the shapes of the openings, per face, in the face's (u, v) plane
    // they reach past the square, which the difference cuts away, so that no edge of a shape lies exactly along the square's edge
    const margin = 0.25;
    const around = settings.segments * 2;
    // shapesByFace holds everything cut out of a face ; openingsByFace only the slots and discs, which are the trough's outline (a notch belongs to the arm's own face)
    const shapesByFace = [[], [], [], [], [], []];
    const openingsByFace = [[], [], [], [], [], []];
    // the inner end lines of the carve slots, per face : the coordinate k (0 for u, 1 for v) of the line and its value
    const carveEndsByFace = [[], [], [], [], [], []];
    // the cross-section at a cube edge : the groove's half-circle, or with trough a rectangle as wide as the slot and as deep as the trough
    // the trough's profile : a vertical wall down to wallDepth, a slope in to the flat floor at the full depth (the radius), which is floorInset narrower on each side
    // without a slope (wallDepth equal to the radius) there is no inset, since nothing would join the floor to the wall
    // kept clear of the arms and the pit by half a gutter radius : at exactly 0.5 minus the radius the strip's edge lies along the arms' edges, which polygon-clipping cannot cut
    // a block with a tube also keeps clear of the tube's entrance, which is as wide as the tube radius
    // the tube radius is kept two gutter radii short of the cube's edge, so the funnel stays clear of the notches that arms on the neighbouring faces cut there, and is never narrower than the gutters' own pit
    const hasTubes = (mask & 0b111111n) !== 0n;
    // a tube alone on its face is a cylinder of tubeRadius ; a tube on a face that also has a trough (arms) is a funnel of funnelRadius, with its own factor so the two can be tuned apart
    const tubeRadius = Math.max(radius, Math.min(radius * settings.tubeRadiusFactor, 0.5 - 2 * radius));
    const funnelRadius = Math.max(radius, Math.min(radius * settings.funnelRadiusFactor, 0.5 - 2 * radius));
    // the floor of 0.02 keeps the radius above 0 when the tube radius is very large
    const roundRadius = Math.max(0.02, Math.min(settings.roundRadius, 0.5 - 1.5 * Math.max(radius, hasTubes ? Math.max(tubeRadius, funnelRadius) : 0)));
    const wallDepth = radius * Math.min(Math.max(settings.troughWallFraction, 0), 1);
    const floorInset = (radius - wallDepth > 1e-9) ? radius * Math.min(Math.max(settings.troughInsetFraction, 0), 0.9) : 0;
    // points that coincide are dropped, so a profile without a slope is the plain rectangle
    const troughRing = [[radius, 0], [radius, -wallDepth], [radius - floorInset, -radius], [-(radius - floorInset), -radius], [-radius, -wallDepth], [-radius, 0]]
        .filter((point, index, points) => index === 0 || Math.hypot(point[0] - points[index - 1][0], point[1] - points[index - 1][1]) > 1e-9);
    const notchRing = settings.style === "trough" ? troughRing : ring;
    // the carve edges that get a ramp : the trough style, when neither of the edge's two faces has an arm of its own (see getRampEdges)
    const rampEdges = settings.style === "trough" ? getRampEdges(mask) : new Set();
    for(let face = 0; face < 6; face++)
    {
        const axis = Math.floor(face / 2);
        const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);

        // the arms of this face, as slots : a real arm runs from the center, a carve (the concave corner, see below) is a short slot that reaches radius in from the edge, which makes its pocket the radius by radius square where the two gutters meet
        const slots = [];
        for(let arm = 0; arm < 4; arm++)
        {
            if(hasBit(mask, getArmBitIndex(face, arm)))
            {
                slots.push({arm: arm, start: 0, carve: false});
            }
        }
        const hasArm = slots.length > 0;
        for(const [edge, [faceA, faceB]] of EDGES.entries())
        {
            // a carve bit on the edge of faces A and B acts as a short arm on A toward B and a short arm on B toward A : each notches the other face, and where they meet the two troughs are mitred
            // a ramp edge (see getRampEdges) only cuts the faces here, its pocket is built by the ramp code in the troughs region
            if(!hasBit(mask, getCarveBitIndex(edge))){continue;}
            const isRamp = rampEdges.has(edge);
            if(face === faceA){slots.push({arm: getArmIndexFor(face, faceB), start: 0.5 - radius, carve: true, isRamp: isRamp});}
            if(face === faceB){slots.push({arm: getArmIndexFor(face, faceA), start: 0.5 - radius, carve: true, isRamp: isRamp});}
        }
        for(const {arm, start, carve, isRamp} of slots)
        {
            const {n, d, w} = getArmLocalAxes(face, arm);

            // the slot, from its start (the center, for a real arm) out past the exit edge
            const direction = [d[axisU], d[axisV]];
            const side = [-direction[1], direction[0]];
            const length = 0.5 + margin;
            const slot = [
                [direction[0] * start + side[0] * radius, direction[1] * start + side[1] * radius],
                [direction[0] * length + side[0] * radius, direction[1] * length + side[1] * radius],
                [direction[0] * length - side[0] * radius, direction[1] * length - side[1] * radius],
                [direction[0] * start - side[0] * radius, direction[1] * start - side[1] * radius],
            ];
            // a ramp edge cuts no slot of its own : the face is cut by the other face's notch, which has the trough's trapezoid cross-section, the same the ramp pocket has at that entrance
            if(!isRamp)
            {
                shapesByFace[face].push(slot);
                openingsByFace[face].push(slot);
            }
            // the inner end of a carve slot is a plain vertical wall : the mitred floor meets it in a line, so it is not pulled in
            if(carve && !isRamp)
            {
                const k = direction[0] !== 0 ? 0 : 1;
                carveEndsByFace[face].push({k: k, value: direction[k] * start});
            }

            // the notch on the exit face : the ring along the shared edge, closed outside the square
            // a ring point is described like in addNotchedFace : w * across + n * (0.5 + depth), read in the exit face's (u, v) plane
            const exitFace = getArmTargetFace(face, arm);
            const [exitU, exitV] = [0, 1, 2].filter((candidate) => candidate !== Math.floor(exitFace / 2));
            const notch = notchRing.map(([across, depth]) => [w[exitU] * across + n[exitU] * (0.5 + depth), w[exitV] * across + n[exitV] * (0.5 + depth)]);
            const first = notch[0];
            const last = notch[notch.length - 1];
            notch.push([last[0] + n[exitU] * margin, last[1] + n[exitV] * margin]);
            notch.push([first[0] + n[exitU] * margin, first[1] + n[exitV] * margin]);
            shapesByFace[exitFace].push(notch);
        }

        // the pit's disc, in the center of a face with arms, or of a face asked for in pitFaces
        // a face with a tube has the tube's entrance instead, the same polygon as wide as the tube radius : the trough builder makes it a funnel (a wall, a slope and a flat floor), and arms on the face run into it
        const hasTube = hasBit(mask, getTubeBitIndex(face));
        if(hasArm || hasTube || settings.pitFaces.includes(face))
        {
            const discRadius = hasTube ? funnelRadius : radius;
            const disc = [];
            for(let j = 0; j < around; j++)
            {
                const [directionU, directionV] = getDirection(2 * Math.PI * j / around);
                disc.push([discRadius * directionU, discRadius * directionV]);
            }
            shapesByFace[face].push(disc);
            openingsByFace[face].push(disc);
        }
    }
    // a face with a tube and nothing else cut into it gets a straight cylinder : the same radius from the face down to the flat cap
    const tubeOnlyFaces = new Set();
    for(let face = 0; face < 6; face++)
    {
        if(hasBit(mask, getTubeBitIndex(face)) && openingsByFace[face].length === 1)
        {
            tubeOnlyFaces.add(face);
            // the disc was made with the funnel radius ; this face gets the cylinder radius (the same array is in the shapes and in the openings)
            const disc = openingsByFace[face][0];
            for(let j = 0; j < disc.length; j++)
            {
                const [directionU, directionV] = getDirection(2 * Math.PI * j / around);
                disc[j] = [tubeRadius * directionU, tubeRadius * directionV];
            }
        }
    }
    // the rounded edges cut their strips out of the two faces along each edge, and the corner outside the arc out of the two end faces
    addRoundedEdgeShapes(shapesByFace, settings.roundedEdges, roundRadius, settings.roundSegments, margin);
    // #endregion the shapes of the openings

    // #region the faces
    const square = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for(let face = 0; face < 6; face++)
    {
        const normal = FACE_NORMALS[face];
        const axis = Math.floor(face / 2);
        const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);

        // the square minus every opening : a list of polygons, each an outer ring followed by its holes, with every ring closed by repeating its first point
        const polygons = shapesByFace[face].length === 0 ? [[square]] : polygonClipping.difference([square], ...shapesByFace[face].map((shape) => [shape]));

        for(const polygon of polygons)
        {
            const rings = polygon.map((points) =>
            {
                const first = points[0];
                const last = points[points.length - 1];
                return (first[0] === last[0] && first[1] === last[1]) ? points.slice(0, -1) : points;
            });
            const contour = rings[0];
            const holes = rings.slice(1);

            const ids = [...contour, ...holes.flat()].map(([u, v]) =>
            {
                const position = [0, 0, 0];
                position[axis] = normal[axis] * 0.5;
                position[axisU] = u;
                position[axisV] = v;
                return builder.addVertex(position, normal);
            });

            // the indices refer to the contour's points followed by each hole's
            const triangles = THREE.ShapeUtils.triangulateShape(contour.map(([u, v]) => new THREE.Vector2(u, v)), holes.map((hole) => hole.map(([u, v]) => new THREE.Vector2(u, v))));
            for(const [a, b, c] of triangles)
            {
                builder.addTriangle(ids[a], ids[b], ids[c]);
            }
        }
    }
    // #endregion the faces

    addRoundedEdgeStrips(builder, settings.roundedEdges, roundRadius, settings.roundSegments);

    // #region the troughs
    builder.markGutterStart();
    // each face's openings, as one outline cut to the square, get a flat floor and vertical walls, down to the radius
    // an outline edge that lies along the cube's boundary has no wall : that is where the trough opens into the next block, and the notch there has the same rectangle
    // the outline comes from the same union as the faces, so any combination of arms works without special cases
    if(settings.style === "trough")
    {
        addRampPockets(builder, rampEdges, radius, wallDepth, floorInset, settings.rampSegments);
        // the rounded bends of the outside edges (see getLipEdges) ; the troughs on both sides stop lipRadius further out, see getPosition
        const lipRadius = Math.max(0, Math.min(settings.lipRadius, 0.5 - 2 * radius));
        const lipEdges = lipRadius > 1e-9 ? getLipEdges(mask, rampEdges, wallDepth) : new Set();
        // lipBetween[a][b] : the edge between faces a and b has a rounded bend
        const lipBetween = [0, 1, 2, 3, 4, 5].map(() => [0, 1, 2, 3, 4, 5].map(() => false));
        for(const edge of lipEdges)
        {
            const [faceA, faceB] = EDGES[edge];
            lipBetween[faceA][faceB] = true;
            lipBetween[faceB][faceA] = true;
        }
        addLipFillets(builder, lipEdges, troughRing, lipRadius, settings.lipSegments);

        // armsMeet[a][b] : face a has an arm that exits through face b, and face b has an arm that exits through face a, so their troughs both reach the edge they share
        const armsExitTo = [0, 1, 2, 3, 4, 5].map((face) => [0, 1, 2, 3].filter((arm) => hasBit(mask, getArmBitIndex(face, arm))).map((arm) => getArmTargetFace(face, arm)));
        // a carve bit counts as a short arm on each of its two faces toward the other
        for(const [edge, [faceA, faceB]] of EDGES.entries())
        {
            if(hasBit(mask, getCarveBitIndex(edge)) && !rampEdges.has(edge))
            {
                armsExitTo[faceA].push(faceB);
                armsExitTo[faceB].push(faceA);
            }
        }
        const armsMeet = [0, 1, 2, 3, 4, 5].map((a) => [0, 1, 2, 3, 4, 5].map((b) => armsExitTo[a].includes(b) && armsExitTo[b].includes(a)));

        for(let face = 0; face < 6; face++)
        {
            if(openingsByFace[face].length === 0)
            {
                continue;
            }

            const normal = FACE_NORMALS[face];
            const axis = Math.floor(face / 2);
            const [axisU, axisV] = [0, 1, 2].filter((candidate) => candidate !== axis);

            // a tube on its own : walls straight down at the tube radius, and a pitch black flat cap ; the deeper, the darker
            if(tubeOnlyFaces.has(face))
            {
                const cylinderDepth = Math.min(radius + settings.shaftDepth, 0.5 - tubeRadius - 0.02);
                const cylinderPosition = (u, v, down) => { const position = [0, 0, 0]; position[axis] = normal[axis] * (0.5 - down); position[axisU] = u; position[axisV] = v; return position; };
                const ring = openingsByFace[face][0];
                for(let i = 0; i < ring.length; i++)
                {
                    const [pu, pv] = ring[i];
                    const [qu, qv] = ring[(i + 1) % ring.length];
                    const middleLength = Math.hypot(pu + qu, pv + qv);
                    const taper = Math.max(0, Math.min(0.9, settings.tubeTaper));
                    const tilt = taper * tubeRadius / cylinderDepth;
                    const tiltLength = Math.hypot(1, tilt);
                    const wallNormal = [0, 0, 0];
                    wallNormal[axisU] = -(pu + qu) / middleLength / tiltLength;
                    wallNormal[axisV] = -(pv + qv) / middleLength / tiltLength;
                    wallNormal[axis] = normal[axis] * tilt / tiltLength;
                    // a few bands, so that the brightness falls off faster than a straight line (squared) : it is dim quickly and black at the bottom
                    for(let band = 0; band < TUBE_SHADE_BANDS; band++)
                    {
                        const upper = band / TUBE_SHADE_BANDS;
                        const lower = (band + 1) / TUBE_SHADE_BANDS;
                        const ids = [
                            builder.addVertex(cylinderPosition(pu * (1 - taper * upper), pv * (1 - taper * upper), upper * cylinderDepth), wallNormal, (1 - upper) ** 2),
                            builder.addVertex(cylinderPosition(qu * (1 - taper * upper), qv * (1 - taper * upper), upper * cylinderDepth), wallNormal, (1 - upper) ** 2),
                            builder.addVertex(cylinderPosition(qu * (1 - taper * lower), qv * (1 - taper * lower), lower * cylinderDepth), wallNormal, (1 - lower) ** 2),
                            builder.addVertex(cylinderPosition(pu * (1 - taper * lower), pv * (1 - taper * lower), lower * cylinderDepth), wallNormal, (1 - lower) ** 2),
                        ];
                        builder.addTriangle(ids[0], ids[1], ids[2]);
                        builder.addTriangle(ids[0], ids[2], ids[3]);
                    }
                }
                const capScale = 1 - Math.max(0, Math.min(0.9, settings.tubeTaper));
                const capIds = ring.map(([u, v]) => builder.addVertex(cylinderPosition(u * capScale, v * capScale, cylinderDepth), normal, 0));
                for(const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring.map(([u, v]) => new THREE.Vector2(u * capScale, v * capScale)), []))
                {
                    builder.addTriangle(capIds[a], capIds[b], capIds[c]);
                }
                continue;
            }
            // a tube on a face that also has arms : the trough of this face is built into a capture, then the cylinder of the tube is cut out of it (see cutCylinderOutOfTrough)
            const cutFace = hasBit(mask, getTubeBitIndex(face));
            const sink = cutFace ? createCapture() : builder;
            // where this face's trough meets the trough of a neighbor face at their shared cube edge, the two stop where the other one's removed volume begins
            // with the same profile on both, that is the diagonal plane through the edge : a point on the edge, at a depth below the face, moves that far along the face, away from the edge
            // so the walls, the slopes and the floor of both troughs meet along the same lines, like the bend of a pipe
            const meetsNeighborTrough = (neighborAxis, sign) => armsMeet[face][2 * neighborAxis + (sign > 0 ? 0 : 1)];
            // with a rounded bend the two troughs stop lipRadius further out than the mitre plane
            const lipShift = (neighborAxis, sign) => (lipBetween[face][2 * neighborAxis + (sign > 0 ? 0 : 1)] ? lipRadius : 0);
            const getPosition = (u, v, down) =>
            {
                let shiftedU = u;
                let shiftedV = v;
                if(down > 0)
                {
                    if(Math.abs(Math.abs(u) - 0.5) < 1e-9 && meetsNeighborTrough(axisU, u))
                    {
                        shiftedU = u - Math.sign(u) * (down + lipShift(axisU, u));
                    }
                    if(Math.abs(Math.abs(v) - 0.5) < 1e-9 && meetsNeighborTrough(axisV, v))
                    {
                        shiftedV = v - Math.sign(v) * (down + lipShift(axisV, v));
                    }
                }
                const position = [0, 0, 0];
                position[axis] = normal[axis] * (0.5 - down);
                position[axisU] = shiftedU;
                position[axisV] = shiftedV;
                return position;
            };

            const opening = polygonClipping.intersection(polygonClipping.union(...openingsByFace[face].map((shape) => [shape])), [square]);
            for(const polygon of opening)
            {
                const rings = polygon.map((points) =>
                {
                    const first = points[0];
                    const last = points[points.length - 1];
                    return (first[0] === last[0] && first[1] === last[1]) ? points.slice(0, -1) : points;
                });
                const contour = rings[0];
                const holes = rings.slice(1);

                // for each ring : the direction into the opening of every edge, and the ring pulled inwards for the flat floor
                // an edge on the cube's boundary is not pulled in, so that the floor's edge there matches the notch's profile
                const insetRings = rings.map((points, ringIndex) =>
                {
                    let area = 0;
                    for(let i = 0; i < points.length; i++)
                    {
                        const [pu, pv] = points[i];
                        const [qu, qv] = points[(i + 1) % points.length];
                        area += (pu * qv - qu * pv) / 2;
                    }
                    // the opening lies to the left of a counter-clockwise outer ring and of a clockwise hole ring ; the other way round it lies to the right
                    const flip = (ringIndex === 0) !== (area > 0);

                    const qk = (i, k) => points[(i + 1) % points.length][k];
                    const edges = points.map(([pu, pv], i) =>
                    {
                        const [qu, qv] = points[(i + 1) % points.length];
                        const length = Math.hypot(qu - pu, qv - pv);
                        const onBoundaryU = Math.abs(Math.abs(pu) - 0.5) < 1e-9 && Math.abs(pu - qu) < 1e-9;
                        const onBoundaryV = Math.abs(Math.abs(pv) - 0.5) < 1e-9 && Math.abs(pv - qv) < 1e-9;
                        const inward = length < 1e-12 ? [0, 0] : (flip ? [(qv - pv) / length, -(qu - pu) / length] : [-(qv - pv) / length, (qu - pu) / length]);
                        const onCarveEnd = carveEndsByFace[face].some(({k, value}) => Math.abs(points[i][k] - value) < 1e-9 && Math.abs(qk(i, k) - value) < 1e-9);
                        return {skip: length < 1e-12 || onBoundaryU || onBoundaryV, inward: inward, inset: (onBoundaryU || onBoundaryV || onCarveEnd) ? 0 : floorInset};
                    });

                    // each corner moves to where its two edges' pulled-in lines meet ; with parallel edges it moves straight in
                    const inset = points.map(([pu, pv], i) =>
                    {
                        const before = edges[(i + points.length - 1) % points.length];
                        const after = edges[i];
                        const determinant = before.inward[0] * after.inward[1] - before.inward[1] * after.inward[0];
                        if(Math.abs(determinant) < 1e-9)
                        {
                            return [pu + after.inward[0] * after.inset, pv + after.inward[1] * after.inset];
                        }
                        const moveU = (before.inset * after.inward[1] - after.inset * before.inward[1]) / determinant;
                        const moveV = (before.inward[0] * after.inset - after.inward[0] * before.inset) / determinant;
                        return [pu + moveU, pv + moveV];
                    });
                    return {points: points, edges: edges, inset: inset};
                });

                // the floor, facing up out of the cube : the pulled-in rings, flat at the full depth
                const floorContour = insetRings[0].inset;
                const floorHoles = insetRings.slice(1).map((entry) => entry.inset);
                const floorIds = [...floorContour, ...floorHoles.flat()].map(([u, v]) => sink.addVertex(getPosition(u, v, radius), normal));
                const floorTriangles = THREE.ShapeUtils.triangulateShape(floorContour.map(([u, v]) => new THREE.Vector2(u, v)), floorHoles.map((hole) => hole.map(([u, v]) => new THREE.Vector2(u, v))));
                for(const [a, b, c] of floorTriangles)
                {
                    sink.addTriangle(floorIds[a], floorIds[b], floorIds[c]);
                }

                // the walls and the slopes, quads per outline edge, facing into the opening
                // the wall is vertical from the face down to the wall depth, the slope runs from there to the pulled-in floor edge at the full depth
                for(const {points, edges, inset} of insetRings)
                {
                    for(let i = 0; i < points.length; i++)
                    {
                        const edge = edges[i];
                        if(edge.skip)
                        {
                            continue;
                        }
                        const [pu, pv] = points[i];
                        const [qu, qv] = points[(i + 1) % points.length];
                        const [pInU, pInV] = inset[i];
                        const [qInU, qInV] = inset[(i + 1) % points.length];

                        const wallNormal = [0, 0, 0];
                        wallNormal[axisU] = edge.inward[0];
                        wallNormal[axisV] = edge.inward[1];

                        if(wallDepth > 1e-9)
                        {
                            const ids = [
                                sink.addVertex(getPosition(pu, pv, 0), wallNormal),
                                sink.addVertex(getPosition(qu, qv, 0), wallNormal),
                                sink.addVertex(getPosition(qu, qv, wallDepth), wallNormal),
                                sink.addVertex(getPosition(pu, pv, wallDepth), wallNormal),
                            ];
                            sink.addTriangle(ids[0], ids[1], ids[2]);
                            sink.addTriangle(ids[0], ids[2], ids[3]);
                        }

                        if(radius - wallDepth > 1e-9)
                        {
                            // a slope falls (radius - wallDepth) over floorInset, so it faces up and into the opening
                            const slopeNormal = [0, 0, 0];
                            slopeNormal[axisU] = edge.inward[0] * (radius - wallDepth);
                            slopeNormal[axisV] = edge.inward[1] * (radius - wallDepth);
                            slopeNormal[axis] = normal[axis] * floorInset;
                            const slopeLength = Math.hypot(...slopeNormal);
                            const unitSlopeNormal = slopeNormal.map((value) => value / slopeLength);
                            const ids = [
                                sink.addVertex(getPosition(pu, pv, wallDepth), unitSlopeNormal),
                                sink.addVertex(getPosition(qu, qv, wallDepth), unitSlopeNormal),
                                sink.addVertex(getPosition(qInU, qInV, radius), unitSlopeNormal),
                                sink.addVertex(getPosition(pInU, pInV, radius), unitSlopeNormal),
                            ];
                            sink.addTriangle(ids[0], ids[1], ids[2]);
                            sink.addTriangle(ids[0], ids[2], ids[3]);
                        }
                    }
                }
            }
            if(cutFace)
            {
                const cylinderDepth = Math.min(radius + settings.shaftDepth, 0.5 - funnelRadius - 0.02);
                const ringPoints = Array.from({length: around}, (unused, j) => { const [directionU, directionV] = getDirection(2 * Math.PI * j / around); return [funnelRadius * directionU, funnelRadius * directionV]; });
                cutCylinderOutOfTrough(builder, sink, ringPoints, cylinderDepth, {axis, axisU, axisV, normal}, Math.max(0, Math.min(0.9, settings.tubeTaper)));
            }
        }
    }
    // #endregion the troughs

    return builder.toBufferGeometry();
}

// position, normal, index ; unit cube spanning [-0.5, 0.5]
// by default (style "trough") any arm data is built as cutouts with troughs, see generateShellGeometry
// style "swept" supports a plain cube (mask 0n) and, on each face, a single arm or a pair of opposite arms (a straight run across it), and falls back to the trough for the rest
export function generateBlockGeometry(mask, options)
{
    const settings = {...DEFAULT_GEOMETRY_OPTIONS, ...options};
    if(settings.style !== "swept")
    {
        return generateShellGeometry(mask, settings);
    }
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

    // anything else in the mask (an L, a T, a plus, or arms that meet notches) is not supported by the swept builder
    // the whole block then falls back to the trough : exact openings, vertical walls and a flat floor, an approximation of the gutter's round inside
    if((mask & ~supportedBits) !== 0n)
    {
        return generateShellGeometry(mask, {...settings, style: "trough"});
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
        console.error("[voxel-cutouts] generateBlockGeometry: pitFaces is only used on a cube without arms for now, it is ignored");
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
    console.error("[voxel-cutouts] not implemented: generateBlockGeometry");
    return new THREE.BufferGeometry();
}

// TEMPORARY SPIKE, not part of the pipeline : a cube whose +Z face carries two arms that meet at an angle, an L
// arm 1 (-X) runs from the left edge to the center, arm 2 (+Y) from the top edge to the center, with the pit in the middle
// the corner where the two arms cross is a small grid whose depth is that of the deeper arm at each point, which is an approximation of the real crossing
// it exists to see how the open problem of angled arms could look
export function generateLShapeSpikeGeometry(options)
{
    const settings = {...DEFAULT_GEOMETRY_OPTIONS, ...options};
    const builder = createMeshBuilder();
    const radius = settings.gutterRadius;
    const ring = generateChannelCrossSection(radius, settings.segments, "gutter");

    // the grid below needs the ring's lowest point at x = 0, which only exists when the segment count is even
    if(ring.length % 2 === 0)
    {
        console.error("[voxel-cutouts] generateLShapeSpikeGeometry: needs an even segment count, a plain cube is returned");
        for(let face = 0; face < 6; face++)
        {
            addPlainFace(builder, face);
        }
        return builder.toBufferGeometry();
    }

    // the other faces : -X and +Y are notched by the two arms, the rest are plain
    addNotchedFace(builder, 1, [{armFace: 4, arm: 1}], ring);
    addNotchedFace(builder, 2, [{armFace: 4, arm: 2}], ring);
    for(const face of [0, 3, 5])
    {
        addPlainFace(builder, face);
    }

    // #region the grooves, on the +Z face, written in x and y (the depth is measured down from the surface at z = 0.5)
    // lateral[i] : where ring point i lies across its groove, as a y for arm 1 or an x for arm 2 ; both run from -r to +r
    // depths[i] : how far below the surface it is
    const segments = ring.length - 1;
    const half = segments / 2;
    const lateral = ring.map(([across]) => -across);
    lateral[half] = 0;
    const depths = ring.map(([across, depth]) => -depth);

    // the normals point from the groove wall toward its axis, which is in the air
    const getArm1Normal = (y, depth) => [0, -y / radius, depth / radius];
    const getArm2Normal = (x, depth) => [-x / radius, 0, depth / radius];
    const addPoint = (x, y, depth, normal) => builder.addVertex([x, y, 0.5 - depth], normal);

    // a strip of two columns of ring points, joined by quads
    function addStrip(columns)
    {
        for(let i = 0; i < segments; i++)
        {
            builder.addTriangle(columns[0][i], columns[1][i], columns[1][i + 1]);
            builder.addTriangle(columns[0][i], columns[1][i + 1], columns[0][i + 1]);
        }
    }

    // arm 1 from the left edge to the corner : the full ring swept along x, from -0.5 to -r
    addStrip([-0.5, -radius].map((x) => ring.map((point, i) => addPoint(x, lateral[i], depths[i], getArm1Normal(lateral[i], depths[i])))));

    // arm 2 from the top edge to the corner : the full ring swept along y, from 0.5 down to r
    addStrip([0.5, radius].map((y) => ring.map((point, i) => addPoint(lateral[i], y, depths[i], getArm2Normal(lateral[i], depths[i])))));

    // the corner : x from -r to 0, y from -r to r, as a grid with a vertex at every ring point in each direction
    // below the middle only arm 1 is there ; above it the surface is as deep as the deeper of the two arms at that point
    const corner = [];
    for(let p = 0; p <= half; p++)
    {
        corner.push([]);
        for(let j = 0; j <= segments; j++)
        {
            const depth = j < half ? depths[j] : Math.max(depths[p], depths[j]);
            const normal = (j < half || depths[j] >= depths[p]) ? getArm1Normal(lateral[j], depth) : getArm2Normal(lateral[p], depth);
            corner[p].push(addPoint(lateral[p], lateral[j], depth, normal));
        }
    }
    for(let p = 0; p < half; p++)
    {
        for(let j = 0; j < segments; j++)
        {
            // the cells on the line where the two arms are equally deep are split along that line
            if(p + j + 1 === segments)
            {
                builder.addTriangle(corner[p + 1][j], corner[p][j + 1], corner[p][j]);
                builder.addTriangle(corner[p + 1][j], corner[p][j + 1], corner[p + 1][j + 1]);
            }
            else
            {
                builder.addTriangle(corner[p][j], corner[p + 1][j], corner[p + 1][j + 1]);
                builder.addTriangle(corner[p][j], corner[p + 1][j + 1], corner[p][j + 1]);
            }
        }
    }

    // arm 2 past the middle : x from 0 to r, y from 0 to r, where only arm 2 is there
    const beside = [];
    for(let i = half; i <= segments; i++)
    {
        beside.push([]);
        for(let j = half; j <= segments; j++)
        {
            beside[i - half].push(addPoint(lateral[i], lateral[j], depths[i], getArm2Normal(lateral[i], depths[i])));
        }
    }
    for(let a = 0; a < half; a++)
    {
        for(let b = 0; b < half; b++)
        {
            builder.addTriangle(beside[a][b], beside[a + 1][b], beside[a + 1][b + 1]);
            builder.addTriangle(beside[a][b], beside[a + 1][b + 1], beside[a][b + 1]);
        }
    }
    // #endregion the grooves

    // the quarter of the pit that neither arm covers : x > 0 and y < 0, so angles from -90 degrees to 0 (on the +Z face, u is X and v is Y)
    if(!addDome(builder, 4, ring, radius, -Math.PI / 2, 0))
    {
        return builder.toBufferGeometry();
    }

    // the rim of that quarter dome, from (0, -r) to (r, 0)
    const around = (ring.length - 1) * 2;
    const rim = [];
    for(let j = 0; j <= Math.round(around / 4); j++)
    {
        const [directionU, directionV] = getDirection(-Math.PI / 2 + 2 * Math.PI * j / around);
        rim.push([radius * directionU, radius * directionV]);
    }

    // the flat +Z face is two pieces : the big L-shaped one, and the small square left in the top-left corner, between the two arms and the cube's corner
    function addFlatPolygon(contour)
    {
        const ids = contour.map(([u, v]) => builder.addVertex([u, v, 0.5], FACE_NORMALS[4]));
        const triangles = THREE.ShapeUtils.triangulateShape(contour.map(([u, v]) => new THREE.Vector2(u, v)), []);
        for(const [a, b, c] of triangles)
        {
            builder.addTriangle(ids[a], ids[b], ids[c]);
        }
    }
    // its edges along the arms carry the same extra points as the grids beside them, so that no gaps open
    const wallPoints = [];
    for(let j = segments; j > half; j--)
    {
        wallPoints.push([radius, lateral[j]]);
    }
    const floorPoints = [];
    for(let p = half - 1; p >= 0; p--)
    {
        floorPoints.push([lateral[p], -radius]);
    }
    addFlatPolygon([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [radius, 0.5], ...wallPoints, ...[...rim].reverse(), ...floorPoints, [-0.5, -radius]]);
    addFlatPolygon([[-0.5, radius], [-radius, radius], [-radius, 0.5], [-0.5, 0.5]]);

    return builder.toBufferGeometry();
}
