// voxel channel blocks, scaffolding
// spec and plan: see md/VOXEL_CHANNEL_BLOCKS_DESIGN.md and md/VOXEL_CHANNEL_BLOCKS_PLAN.md

// imports
// base
import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
// voxel
import {World} from "./classes/voxel/world.js";
import {getArmBitIndex, getMaskWithBit, getRandomBaseMask} from "./classes/voxel/mask.js";
import {MeshCache} from "./classes/voxel/mesh_cache.js";
import {ChunkRenderer, SHOW_WIREFRAME} from "./classes/voxel/chunk_renderer.js";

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
    }

    //
    function initChunkRenderer()
    {
        //
        console.log("init chunk renderer");

        //
        meshCache = new MeshCache();
        // the solid surface is pushed back a little in depth, so the wireframe lines on top of it do not flicker
        // this only changes the depth test, never the vertex data ; it is only needed while the wireframe is shown
        const material = new THREE.MeshStandardMaterial({color: 0xb0b0b0, polygonOffset: SHOW_WIREFRAME, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
        // the gutters (the walls, slopes and floors inside the cutouts) get their own color, to tell them from the cube faces
        const gutterMaterial = new THREE.MeshStandardMaterial({color: 0xd9822b, polygonOffset: SHOW_WIREFRAME, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
        // the ramps of concave corners get a third color
        const rampMaterial = new THREE.MeshStandardMaterial({color: 0xd92b2b, polygonOffset: SHOW_WIREFRAME, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
        chunkRenderer = new ChunkRenderer(scene, world, meshCache, material, gutterMaterial, rampMaterial);
        // both blocks live in chunk (0, 0, 0)
        chunkRenderer.rebuildChunk(0, 0, 0);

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
        window.voxel = {world, chunkRenderer, getArmBitIndex, getMaskWithBit, getRandomBaseMask, randomizeBlock, randomizeChunk};

        // TEMPORARY : the R key randomizes the masks of all blocks in chunk (0, 0, 0)
        // it is ignored while a modifier is held, so that the browser's own shortcuts (Ctrl+R or Cmd+R reloads the page) still work, and when the key is held down
        window.addEventListener("keydown", (event) =>
        {
            if(event.code !== "KeyR"){return;}
            if(event.repeat || event.ctrlKey || event.metaKey || event.altKey){return;}
            randomizeChunk(0, 0, 0);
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
