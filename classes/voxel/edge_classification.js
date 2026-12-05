// cells lists the four cells around an edge line in cyclic order ; true is solid
// returns 'empty' | 'solid' | 'flush' | 'convex' | 'concave' | 'saddle'
//   none solid : empty, all four : solid
//   one solid : convex (an outside corner, a lip)
//   three solid : concave (an inside corner)
//   two solid, next to each other in the cycle : flush (a flat surface)
//   two solid, opposite in the cycle : saddle (blocks touching only along the edge, no connection)
export function classifyEdgeCells(cells)
{
    const solidCount = cells.filter((cell) => cell).length;
    if(solidCount === 0){return "empty";}
    if(solidCount === 4){return "solid";}
    if(solidCount === 1){return "convex";}
    if(solidCount === 3){return "concave";}

    // two solid cells : in a cycle of four, the cells at 0 and 2, or 1 and 3, are opposite
    const saddle = (cells[0] && cells[2]) || (cells[1] && cells[3]);
    return saddle ? "saddle" : "flush";
}
