// pure grid movement helpers : no THREE, no DOM, so they are easy to test
// the player always stands at the centre of a cell (whole-number coordinates, like the blocks)

// the axis (and sign) a free direction is closest to ; returns [dx, dy, dz] with exactly one non-zero entry
// onlyHorizontal : ignore y (for strafing)
export function snapToAxis(x, y, z, onlyHorizontal = false)
{
    const ax = Math.abs(x);
    const ay = onlyHorizontal ? -1 : Math.abs(y);
    const az = Math.abs(z);
    if(ay > ax && ay > az){return [0, Math.sign(y), 0];}
    if(ax >= az){return [Math.sign(x) || 1, 0, 0];}
    return [0, 0, Math.sign(z) || 1];
}

// the cell one step further, or null when a solid block is in the way
export function tryStep(world, cell, step)
{
    const target = [cell[0] + step[0], cell[1] + step[1], cell[2] + step[2]];
    if(world.isSolid(target[0], target[1], target[2])){return null;}
    return target;
}

// a free cell to start in : the first air cell going up from (x, 0, z)
export function findFreeCell(world, x = 0, z = 0, maxY = 64)
{
    for(let y = 0; y <= maxY; y++)
    {
        if(!world.isSolid(x, y, z)){return [x, y, z];}
    }
    return [x, maxY, z];
}
