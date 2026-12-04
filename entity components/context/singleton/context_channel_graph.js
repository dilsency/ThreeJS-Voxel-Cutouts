// the channel graph as a singleton context
// it will extend EntityComponent once the ECS base classes are brought into this project

export class EntityComponentSingletonContextChannelGraph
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
    methodGetGraph()
    {
        console.error("[voxel-channels] not implemented: EntityComponentSingletonContextChannelGraph.methodGetGraph");
        return null;
    }
    // #endregion methods public
}
