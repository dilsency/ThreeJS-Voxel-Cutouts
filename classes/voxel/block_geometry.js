import * as THREE from "three";

export const DEFAULT_GEOMETRY_OPTIONS = { gutterRadius: 0.25, tubeRadius: 0.25, segments: 16 };

// the ring of 2D points describing a channel sliced across
// half-circle for kind 'gutter', full circle for kind 'tube'
export function channelCrossSection(radius, segments, kind)
{
    console.error("[voxel-channels] not implemented: channelCrossSection");
    return [];
}

// position, normal, index ; unit cube spanning [-0.5, 0.5]
export function generateBlockGeometry(mask, options)
{
    console.error("[voxel-channels] not implemented: generateBlockGeometry");
    return new THREE.BufferGeometry();
}
