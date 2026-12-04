import * as THREE from "three";

export const DEFAULT_GEOMETRY_OPTIONS = { gutterRadius: 0.25, tubeRadius: 0.25, segments: 16 };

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

// position, normal, index ; unit cube spanning [-0.5, 0.5]
export function generateBlockGeometry(mask, options)
{
    console.error("[voxel-channels] not implemented: generateBlockGeometry");
    return new THREE.BufferGeometry();
}
