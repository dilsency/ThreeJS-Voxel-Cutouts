// the block mesh cache as a singleton context
// it will extend EntityComponent once the ECS base classes are brought into this project

export class EntityComponentSingletonContextBlockMeshCache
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
    methodGetMeshCache()
    {
        console.error("[voxel-channels] not implemented: EntityComponentSingletonContextBlockMeshCache.methodGetMeshCache");
        return null;
    }
    // #endregion methods public
}
