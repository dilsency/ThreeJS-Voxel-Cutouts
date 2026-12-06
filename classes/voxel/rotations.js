import {FACE_NORMALS, EDGES, getArmDirection, getEdgeIndex} from "./cube_topology.js";
import {getArmBitIndex, getCarveBitIndex} from "./mask.js";

// the 24 rotations of the cube (the signed axis permutations whose matrix has determinant 1), and what each does to the bits of a shape
// a shape is the 42 bits of a combined mask, then 12 more bits for the block's rounded edges (bit 42 + e for the edge EDGES[e], see World.getRoundedEdges)
// a rotation turns a face into another face, an arm into another arm, an edge into another edge ; the bits follow
// rotation 0 is the identity ; the rest are in a fixed order, generated below
export const ROTATION_COUNT = 24;
const MASK_BITS = 42;
export const ROUNDED_EDGE_SHIFT = 42n;
const SHAPE_BITS = 54;

// #region the matrices
// row-major, 9 numbers : the image of the unit vector along axis j is sign[j] times the unit vector along axis permutation[j]
function getMatrix(permutation, signs)
{
    const matrix = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for(let axis = 0; axis < 3; axis++)
    {
        matrix[permutation[axis] * 3 + axis] = signs[axis];
    }
    return matrix;
}

function getDeterminant(m)
{
    return m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
}

function multiply(m, vector)
{
    return [0, 1, 2].map((row) => m[row * 3] * vector[0] + m[row * 3 + 1] * vector[1] + m[row * 3 + 2] * vector[2]);
}

const MATRICES = [];
for(const permutation of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]])
{
    for(const signs of [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]])
    {
        const matrix = getMatrix(permutation, signs);
        // the first one found is the identity
        if(getDeterminant(matrix) === 1){MATRICES.push(matrix);}
    }
}
// #endregion the matrices

// #region the bit permutations
function getFaceOf(vector)
{
    const axis = vector.findIndex((component) => component !== 0);
    return axis * 2 + (vector[axis] > 0 ? 0 : 1);
}

function getArmOf(face, direction)
{
    for(let arm = 0; arm < 4; arm++)
    {
        if(getArmDirection(face, arm).every((component, axis) => component === direction[axis])){return arm;}
    }
    return -1;
}

// for each rotation, the bit that each bit of the mask moves to
const BIT_TARGETS = MATRICES.map((matrix) =>
{
    const targets = new Array(SHAPE_BITS);
    const faceTargets = FACE_NORMALS.map((normal) => getFaceOf(multiply(matrix, normal)));
    // the tube bits 0-5 : the bit of a face (see mask.js)
    for(let face = 0; face < 6; face++)
    {
        targets[face] = faceTargets[face];
    }
    for(let face = 0; face < 6; face++)
    {
        for(let arm = 0; arm < 4; arm++)
        {
            const turned = faceTargets[face];
            targets[getArmBitIndex(face, arm)] = getArmBitIndex(turned, getArmOf(turned, multiply(matrix, getArmDirection(face, arm))));
        }
    }
    for(let edge = 0; edge < EDGES.length; edge++)
    {
        const [faceA, faceB] = EDGES[edge];
        const turnedEdge = getEdgeIndex(faceTargets[faceA], faceTargets[faceB]);
        targets[getCarveBitIndex(edge)] = getCarveBitIndex(turnedEdge);
        targets[MASK_BITS + edge] = MASK_BITS + turnedEdge;
    }
    return targets;
});
// #endregion the bit permutations

// a combined mask and the block's rounded edges in one number : the mask in the low 42 bits, the 12 edge bits above
export function combineShape(mask, roundedEdgeBits = 0)
{
    return mask | (BigInt(roundedEdgeBits) << ROUNDED_EDGE_SHIFT);
}

// the other way : {mask, roundedEdgeBits}
export function splitShape(shape)
{
    return {mask: shape & ((1n << ROUNDED_EDGE_SHIFT) - 1n), roundedEdgeBits: Number(shape >> ROUNDED_EDGE_SHIFT)};
}

// the same cube turned : every set bit moves to the bit its rotation gives it ; rotation 0 is the identity
// works on a shape too (see combineShape) : the rounded edges turn with the arms
export function rotateMask(mask, rotation)
{
    const targets = BIT_TARGETS[rotation];
    let result = 0n;
    for(let bit = 0; bit < SHAPE_BITS; bit++)
    {
        if((mask >> BigInt(bit)) & 1n){result |= 1n << BigInt(targets[bit]);}
    }
    return result;
}

// key is the smallest value among the 24 rotations of the mask
// rotateMask(key, rotation) === mask
export function canonicalize(mask)
{
    let key = rotateMask(mask, 0);
    for(let rotation = 1; rotation < ROTATION_COUNT; rotation++)
    {
        const turned = rotateMask(mask, rotation);
        if(turned < key){key = turned;}
    }
    // the rotation that turns the key back into the mask
    for(let rotation = 0; rotation < ROTATION_COUNT; rotation++)
    {
        if(rotateMask(key, rotation) === mask){return {key, rotation};}
    }
    throw new Error("canonicalize: no rotation turns the key back into the mask");
}

// 9 numbers, row-major, proper rotation matrix for the instance transform
// it turns the geometry of a mask into the geometry of rotateMask(mask, rotation)
export function rotationMatrix(rotation)
{
    return [...MATRICES[rotation]];
}
