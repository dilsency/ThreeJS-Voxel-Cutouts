// voxel channel blocks, scaffolding
// spec and plan: see md/VOXEL_CHANNEL_BLOCKS_DESIGN.md and md/VOXEL_CHANNEL_BLOCKS_PLAN.md

// imports
// base
import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GUI} from "three/addons/libs/lil-gui.module.min.js";
// voxel
import {World} from "./classes/voxel/world.js";
import {getArmBitIndex, getMaskWithBit, getRandomBaseMask} from "./classes/voxel/mask.js";
import {MeshCache} from "./classes/voxel/mesh_cache.js";
import {generateBlockGeometry, DEFAULT_GEOMETRY_OPTIONS} from "./classes/voxel/block_geometry.js";
import {ChunkRenderer, SHOW_WIREFRAME} from "./classes/voxel/chunk_renderer.js";
import {EDGES, getArmIndexFor} from "./classes/voxel/cube_topology.js";

// bare minimum
var scene;
var renderer;

var clock;
var clockTimeDelta = 0;
var clockTimeElapsed = 0;

var cameraPivot;
var camera;
var controls;

// voxel
var world;
var meshCache;
var chunkRenderer;
// the generator's settings, changed live by the settings panel (see initSettingsPanel)
var geometrySettings = {...DEFAULT_GEOMETRY_OPTIONS};

//
init();
function init()
{
    //
    function initBareMinimum()
    {
        //
        console.log("init bare minimum");

        //
        clock = new THREE.Clock();
        clock.start();

        //
        scene = new THREE.Scene();
        scene.environment = null;

        //
        cameraPivot = new THREE.Object3D();
        cameraPivot.name = "cameraPivot";
        scene.add(cameraPivot);
        camera = new THREE.PerspectiveCamera( 60, window.innerWidth / window.innerHeight, 0.1, 1000 );
        camera.up.set(0,1,0);

        // angled view : slightly above and to one side
        // so that the +X and +Z side faces (and a little of the top face) are visible by default
        camera.position.set(2.2, 1.6, 3.2);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        cameraPivot.add(camera);

        //
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("webgl2");

        //
        renderer = new THREE.WebGLRenderer({ canvas, context });
        renderer.setSize( window.innerWidth, window.innerHeight );
        renderer.domElement.id = "canvas";
        document.body.appendChild( renderer.domElement );

        //
        controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 0, 0);
        controls.enableDamping = true;

        // the "empty space" background color is read from index.html's own CSS rule
        // so that the value only lives in one place
        scene.background = new THREE.Color(getComputedStyle(canvas).backgroundColor);
    }

    // #region ECS (empty for now)
    function initECS()
    {
        console.error("[voxel-cutouts] not implemented: initECS");
    }

    function initSingletonContextEngine()
    {
        console.error("[voxel-cutouts] not implemented: initSingletonContextEngine");
    }

    function initContextComponents()
    {
        console.error("[voxel-cutouts] not implemented: initContextComponents");
    }

    function initEntityComponents()
    {
        console.error("[voxel-cutouts] not implemented: initEntityComponents");
    }
    // #endregion ECS (empty for now)

    //
    function initLighting()
    {
        //
        console.log("init lighting");

        //
        const ambient = new THREE.AmbientLight(0xffffff, 0.6);
        scene.add(ambient);

        //
        const sun = new THREE.DirectionalLight(0xffffff, 1.5);
        sun.position.set(3, 5, 2);
        scene.add(sun);
    }

    //
    function initWorld()
    {
        //
        console.log("init world");

        // front (+Z) and back (-Z) faces : arms 0 and 1 (+X and -X) on each, which together run from the left edge to the right edge
        // the arms exit through the +X and -X faces, so each of those faces gets two notches, one along each edge
        world = new World();
        world.setBlock(0, 0, 0, 1);
        let mask = 0n;
        for(const face of [4, 5])
        {
            mask = getMaskWithBit(mask, getArmBitIndex(face, 0), true);
            mask = getMaskWithBit(mask, getArmBitIndex(face, 1), true);
        }
        world.setBaseMask(0, 0, 0, mask);

        // a second block, right next to the first one on the +X side, touching it : a single arm on its front (+Z) face, arm 1 (-X), from the center to the edge it shares with the first block
        // the arm ends in half of the center pit, and exits through the -X face, which meets the first block's +X face where its pair of arms exits, so the two gutters line up
        world.setBlock(1, 0, 0, 1);
        world.setBaseMask(1, 0, 0, getMaskWithBit(0n, getArmBitIndex(4, 1), true));

        // a third block, a plain cube right above the first one
        world.setBlock(0, 1, 0, 1);

        // TEMPORARY : a block with a rounded edge, away from the others, at x = -2
        // its upper x- edge (the -X face, 1, and the +Y face, 2) is rounded, and it has three arms : two on its +Y face, one toward -X, which runs into the rounded edge and is left out, and one toward +Z, which is kept ; and one on its +Z face toward -X
        // to see the rounding undone by a neighbour : voxel.world.setBlock(-2, 1, 0, 1); voxel.chunkRenderer.onBlockChanged(-2, 1, 0) (and setBlock(..., 0) to bring it back) ; the arm toward -X comes back then
        const roundedEdge = EDGES.findIndex(([faceA, faceB]) => faceA === 1 && faceB === 2);
        world.setBlock(-2, 0, 0, 1);
        world.setRoundedEdges(-2, 0, 0, 1 << roundedEdge);
        let roundedMask = 0n;
        roundedMask = getMaskWithBit(roundedMask, getArmBitIndex(2, getArmIndexFor(2, 1)), true);
        roundedMask = getMaskWithBit(roundedMask, getArmBitIndex(2, getArmIndexFor(2, 4)), true);
        roundedMask = getMaskWithBit(roundedMask, getArmBitIndex(4, getArmIndexFor(4, 1)), true);
        world.setBaseMask(-2, 0, 0, roundedMask);
    }

    //
    function initChunkRenderer()
    {
        //
        console.log("init chunk renderer");

        //
        meshCache = new MeshCache((mask, roundedEdges) => generateBlockGeometry(mask, {...geometrySettings, roundedEdges}));
        // the solid surface is pushed back a little in depth, so the wireframe lines on top of it do not flicker
        // this only changes the depth test, never the vertex data ; it is only needed while the wireframe is shown
        const material = new THREE.MeshStandardMaterial({color: 0xb0b0b0, polygonOffset: SHOW_WIREFRAME, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
        // the gutters (the walls, slopes and floors inside the cutouts) get their own color, to tell them from the cube faces
        const gutterMaterial = new THREE.MeshStandardMaterial({color: 0xd9822b, polygonOffset: SHOW_WIREFRAME, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
        // the ramps of concave corners use the gutter material ; pass a third material to color them (each ramp face gets a darker shade of it)
        chunkRenderer = new ChunkRenderer(scene, world, meshCache, material, gutterMaterial);
        // the first blocks live in chunk (0, 0, 0), the rounded test block at x = -2 in the chunk next to it
        chunkRenderer.rebuildChunk(0, 0, 0);
        chunkRenderer.rebuildChunk(-1, 0, 0);

        // TEMPORARY : lets the browser console reach the world and the renderer, to try rebuilds by hand
        // for example : voxel.world.setBaseMask(1, 0, 0, voxel.getMaskWithBit(0n, voxel.getArmBitIndex(4, 0), true)); voxel.chunkRenderer.rebuildBlock(1, 0, 0);
        // or : voxel.randomizeBlock(0, 0, 0) ; voxel.randomizeBlock(0, 0, 0, 0.5) for more arms ; voxel.randomizeBlock(0, 0, 0, 0) to clear them
        // randomizeBlock gives a solid block a random base mask (armChance is the chance of each of the 24 arms, 0.2 by default) and redraws it and its neighbours
        // it returns the new mask, or false when the block is air
        function randomizeBlock(x, y, z, armChance = 0.5)
        {
            if(!world.isSolid(x, y, z)){return false;}
            const mask = getRandomBaseMask(armChance);
            world.setBaseMask(x, y, z, mask);
            chunkRenderer.onBlockChanged(x, y, z);
            return mask;
        }

        // gives every solid block of a chunk a random base mask, then redraws the chunk once
        // armChance is the chance of each of the 24 arms of each block, 0.2 by default
        function randomizeChunk(cx, cy, cz, armChance = 0.5)
        {
            const positions = [];
            world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) => { positions.push([x, y, z]); });
            for(const [x, y, z] of positions)
            {
                world.setBaseMask(x, y, z, getRandomBaseMask(armChance));
            }
            chunkRenderer.rebuildChunk(cx, cy, cz);
            return positions.length;
        }

        // makes the cells of a small cube at the chunk's low corner solid or air at random, then redraws the chunk once
        // size is the side of the cube in cells, 3 by default (so 27 cells, the whole chunk is 16) ; solidChance is the chance of each cell to be solid, 0.5 by default
        // a cell that stays solid keeps its base mask and rounded edges, a cell that becomes air loses them (see World.setBlock), a new solid cell is a plain cube
        // the neighbours across the chunk border are redrawn too, since their combined masks can change
        function randomizeChunkSolidity(cx, cy, cz, solidChance = 0.5, size = 3)
        {
            const chunkSize = 16;
            let solidCount = 0;
            for(let lz = 0; lz < size; lz++)
            {
                for(let ly = 0; ly < size; ly++)
                {
                    for(let lx = 0; lx < size; lx++)
                    {
                        const isSolid = Math.random() < solidChance;
                        world.setBlock(cx * chunkSize + lx, cy * chunkSize + ly, cz * chunkSize + lz, isSolid ? 1 : 0);
                        if(isSolid){solidCount++;}
                    }
                }
            }
            rebuildChunkAndBorders(cx, cy, cz);
            return solidCount;
        }

        // gives every solid block of a chunk a random request of rounded edges, then redraws the chunk once
        // edgeChance is the chance of each of the 12 edges of each block, 0.2 by default ; which of them are really rounded still depends on the neighbours (see computeRoundedEdges)
        function randomizeChunkRoundedEdges(cx, cy, cz, edgeChance = 0.2)
        {
            const positions = [];
            world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) => { positions.push([x, y, z]); });
            for(const [x, y, z] of positions)
            {
                let edgeBits = 0;
                for(let edge = 0; edge < EDGES.length; edge++)
                {
                    if(Math.random() < edgeChance){edgeBits |= 1 << edge;}
                }
                world.setRoundedEdges(x, y, z, edgeBits);
            }
            rebuildChunkAndBorders(cx, cy, cz);
            return positions.length;
        }

        // rebuilds a chunk and the six chunks around it : a block at the border looks at its neighbour in the next chunk, and that one can have changed
        function rebuildChunkAndBorders(cx, cy, cz)
        {
            chunkRenderer.rebuildChunk(cx, cy, cz);
            for(const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
            {
                chunkRenderer.rebuildChunk(cx + dx, cy + dy, cz + dz);
            }
        }
        window.voxel = {camera, controls, world, chunkRenderer, getArmBitIndex, getMaskWithBit, getRandomBaseMask, randomizeBlock, randomizeChunk, randomizeChunkSolidity, randomizeChunkRoundedEdges};

        // TEMPORARY : keys that randomize chunk (0, 0, 0)
        //   R : the arm masks of all blocks
        //   T : which cells are solid and which are air
        //   E : the rounded edges of all blocks
        // they are ignored while a modifier is held, so that the browser's own shortcuts (Ctrl+R or Cmd+R reloads the page) still work, and when the key is held down
        window.addEventListener("keydown", (event) =>
        {
            if(event.repeat || event.ctrlKey || event.metaKey || event.altKey){return;}
            if(event.code === "KeyR"){randomizeChunk(0, 0, 0);}
            else if(event.code === "KeyT"){randomizeChunkSolidity(0, 0, 0);}
            else if(event.code === "KeyE"){randomizeChunkRoundedEdges(0, 0, 0);}
        });
    }

    //
    initBareMinimum();

    //
    initECS();
    initSingletonContextEngine();
    initContextComponents();
    initEntityComponents();

    //
    initLighting();
    initWorld();
    initChunkRenderer();

    // the settings panel : sliders for the geometry settings, which empty the cache and redraw every chunk when changed
    function initSettingsPanel()
    {
        const apply = () =>
        {
            meshCache.clear();
            chunkRenderer.rebuildAllChunks();
        };
        const gui = new GUI({title: "Geometry settings"});
        const gutter = gui.addFolder("Gutters");
        gutter.add(geometrySettings, "gutterRadius", 0.02, 0.2, 0.01).onChange(apply);
        gutter.add(geometrySettings, "troughWallFraction", 0, 1, 0.05).onChange(apply);
        gutter.add(geometrySettings, "troughInsetFraction", 0, 0.9, 0.05).onChange(apply);
        const lip = gui.addFolder("Lip (outside edge)");
        lip.add(geometrySettings, "lipRadius", 0, 0.3, 0.01).onChange(apply);
        lip.add(geometrySettings, "lipSegments", 1, 12, 1).onChange(apply);
        const ramp = gui.addFolder("Ramp (inside corner)");
        ramp.add(geometrySettings, "rampSegments", 1, 8, 1).onChange(apply);
        const rounded = gui.addFolder("Rounded edges");
        rounded.add(geometrySettings, "roundRadius", 0.05, 0.4, 0.01).onChange(apply);
        rounded.add(geometrySettings, "roundSegments", 2, 12, 1).onChange(apply);
        gui.add({reset: () => { Object.assign(geometrySettings, DEFAULT_GEOMETRY_OPTIONS); gui.controllersRecursive().forEach((controller) => controller.updateDisplay()); apply(); }}, "reset").name("Reset to defaults");
        // the panel starts folded away, so it does not cover the scene
        gui.close();
        return gui;
    }
    initSettingsPanel();

    //
    update();
}

function update()
{
    // must be first
    requestAnimationFrame((t) => {
        update();
      });

    //
    clockTimeDelta = clock.getDelta();
    clockTimeElapsed = clock.getElapsedTime();

    // https://threejs.org/manual/#en/responsive
    updateWindowSize();

    //
    updateEntityComponentSystem();

    //
    controls.update();

    // must be last
    renderer.render(scene, camera);
}

function resizeRendererToMatchDisplaySize(renderer)
{
    const canvas = renderer.domElement;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const needResize = canvas.width !== width || canvas.height !== height;
    if (needResize) {
        renderer.setSize(width, height, false);
    }
    return needResize;
}

function updateWindowSize()
{
    if(resizeRendererToMatchDisplaySize(renderer))
    {
        const canvas = renderer.domElement;
        camera.aspect = canvas.clientWidth / canvas.clientHeight;
        camera.updateProjectionMatrix();
    }
}

function updateEntityComponentSystem()
{
    // empty for now, the entity manager does not exist yet
}
