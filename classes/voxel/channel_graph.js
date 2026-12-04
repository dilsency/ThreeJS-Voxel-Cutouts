export class ChannelGraph
{
    hasNode(id)
    {
        console.error("[voxel-channels] not implemented: ChannelGraph.hasNode");
        return false;
    }

    neighbors(id)
    {
        console.error("[voxel-channels] not implemented: ChannelGraph.neighbors");
        return [];
    }

    connected(a, b)
    {
        console.error("[voxel-channels] not implemented: ChannelGraph.connected");
        return false;
    }
}

export function coreId(x, y, z)
{
    console.error("[voxel-channels] not implemented: coreId");
    return "";
}

export function facePortId(x, y, z, face)
{
    console.error("[voxel-channels] not implemented: facePortId");
    return "";
}

// world edge midpoint in doubled coordinates : 2 * (x,y,z) + normal(f) + normal(g)
// so every cell around an edge line yields the same id
export function edgeNodeId(x, y, z, edge)
{
    console.error("[voxel-channels] not implemented: edgeNodeId");
    return "";
}

// bounds : {min: number[], max: number[]}
export function buildGraph(world, bounds)
{
    console.error("[voxel-channels] not implemented: buildGraph");
    return new ChannelGraph();
}
