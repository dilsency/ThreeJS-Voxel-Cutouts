// the voxel world as a singleton context
// blocks are never entities ; this component only holds the World
// it will extend EntityComponent once the ECS base classes are brought into this project

export class EntityComponentSingletonContextVoxelWorld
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
    methodGetWorld()
    {
        console.error("[voxel-channels] not implemented: EntityComponentSingletonContextVoxelWorld.methodGetWorld");
        return null;
    }

    // broadcasts "world.blockChanged" once the ECS messaging exists here
    methodSetBlock(x, y, z, id)
    {
        console.error("[voxel-channels] not implemented: EntityComponentSingletonContextVoxelWorld.methodSetBlock");
    }
    // #endregion methods public
}
