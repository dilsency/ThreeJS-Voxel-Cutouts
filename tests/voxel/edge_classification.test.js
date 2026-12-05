import {describe, it, expect} from "vitest";
import {classifyEdgeCells} from "../../classes/voxel/edge_classification.js";

describe("classifyEdgeCells", () =>
{
    it("classifies all 16 patterns of the four cells around an edge line", () =>
    {
        // cells are in cyclic order around the edge, true is solid
        for(let pattern = 0; pattern < 16; pattern++)
        {
            const cells = [0, 1, 2, 3].map((bit) => ((pattern >> bit) & 1) === 1);
            const solidCount = cells.filter((cell) => cell).length;

            let expected;
            if(solidCount === 0){expected = "empty";}
            else if(solidCount === 4){expected = "solid";}
            else if(solidCount === 1){expected = "convex";}
            else if(solidCount === 3){expected = "concave";}
            else
            {
                // two solid cells : opposite in the cycle is a saddle, next to each other is flush
                const first = cells.indexOf(true);
                const second = cells.indexOf(true, first + 1);
                expected = (second - first) === 2 ? "saddle" : "flush";
            }
            // the cycle wraps, so cells 0 and 3 are neighbours
            expect(classifyEdgeCells(cells)).toBe(expected);
        }
    });

    it("gives the examples from the plan", () =>
    {
        expect(classifyEdgeCells([true, false, false, false])).toBe("convex");
        expect(classifyEdgeCells([true, true, false, false])).toBe("flush");
        expect(classifyEdgeCells([true, false, true, false])).toBe("saddle");
        expect(classifyEdgeCells([true, true, true, false])).toBe("concave");
        expect(classifyEdgeCells([true, false, false, true])).toBe("flush");
    });
});
