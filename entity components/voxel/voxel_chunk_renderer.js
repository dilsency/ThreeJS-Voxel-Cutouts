// wraps the plain ChunkRenderer class as an entity-component
// it will extend EntityComponent once the ECS base classes are brought into this project

export class EntityComponentVoxelChunkRenderer
{
    // #region construct
    constructor(params)
    {
    }
    // #endregion construct

    // #region lifecycle
    methodInitialize() { }
    methodUpdate(timeElapsed, timeDelta) { }
    methodDispose() { }
    // #endregion lifecycle

    // #region methods public
    // reacts to "world.blockChanged"
    methodOnBlockChanged(x, y, z)
    {
        console.error("[voxel-channels] not implemented: EntityComponentVoxelChunkRenderer.methodOnBlockChanged");
    }
    // #endregion methods public
}
