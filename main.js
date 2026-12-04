// voxel channel blocks, scaffolding
// spec and plan: see md/VOXEL_CHANNEL_BLOCKS_DESIGN.md and md/VOXEL_CHANNEL_BLOCKS_PLAN.md

// imports
// base
import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
// voxel
import {World} from "./classes/voxel/world.js";
import {getArmBitIndex, getMaskWithBit} from "./classes/voxel/mask.js";
import {MeshCache} from "./classes/voxel/mesh_cache.js";
import {ChunkRenderer, SHOW_WIREFRAME} from "./classes/voxel/chunk_renderer.js";
import {generateBlockGeometry, generateLShapeSpikeGeometry} from "./classes/voxel/block_geometry.js";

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
        console.error("[voxel-channels] not implemented: initECS");
    }

    function initSingletonContextEngine()
    {
        console.error("[voxel-channels] not implemented: initSingletonContextEngine");
    }

    function initContextComponents()
    {
        console.error("[voxel-channels] not implemented: initContextComponents");
    }

    function initEntityComponents()
    {
        console.error("[voxel-channels] not implemented: initEntityComponents");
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
        world.setAuthoredMask(0, 0, 0, mask);

        // a second block, to the left : a single arm on its front (+Z) face, arm 1 (-X), from the left edge to the center
        // the arm ends in half of the center pit, and exits through the -X face, which gets one notch
        world.setBlock(-2, 0, 0, 1);
        world.setAuthoredMask(-2, 0, 0, getMaskWithBit(0n, getArmBitIndex(4, 1), true));

        // a third block, further left : the front and back pairs of the first block, plus a single arm on its top (+Y) face going left
        // face 2 is +Y, its arms are [+X, -X, +Z, -Z] ; arm 1 is -X, so the arm also exits through the -X face, which is already notched by the pairs
        world.setBlock(-4, 0, 0, 1);
        world.setAuthoredMask(-4, 0, 0, getMaskWithBit(mask, getArmBitIndex(2, 1), true));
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
        chunkRenderer = new ChunkRenderer(scene, world, meshCache, material);
        chunkRenderer.rebuildChunk(0, 0, 0);
        // the block at x = -2 lives in chunk -1
        chunkRenderer.rebuildChunk(-1, 0, 0);

        // TEMPORARY : a cube with only a center pit on its front (+Z) face, next to the cube with arms
        // a pit without arms has no state in the mask, so it is built directly and does not go through the world
        const pitMesh = new THREE.Mesh(generateBlockGeometry(0n, {pitFaces: [4]}), material);
        pitMesh.position.set(2, 0, 0);
        pitMesh.add(new THREE.Mesh(pitMesh.geometry, new THREE.MeshBasicMaterial({color: 0x000000, wireframe: true})));
        scene.add(pitMesh);

        // TEMPORARY SPIKE : an L, an arm from the left to the center and an arm from the top to the center, with the pit in the middle
        // the crossing of the two arms is only approximated, so the corner may look strange ; it is built directly and does not go through the world
        const lShapeMesh = new THREE.Mesh(generateLShapeSpikeGeometry(), material);
        lShapeMesh.position.set(0, 1.4, 0);
        lShapeMesh.add(new THREE.Mesh(lShapeMesh.geometry, new THREE.MeshBasicMaterial({color: 0x000000, wireframe: true})));
        scene.add(lShapeMesh);

        // TEMPORARY : a row of shell-only blocks below, built with the skipInterior option : the faces with the openings cut out, no groove walls and no pit
        // they show arm data that the full builder does not support yet ; the inside is drawn dark through the openings
        // they are built directly and do not go through the world
        // a second row below that uses the trough option instead : the same openings, with vertical walls and a flat floor, so the mesh is closed
        function addShellTestBlock(arms, x, y, geometryOptions)
        {
            let mask = 0n;
            for(const [face, arm] of arms)
            {
                mask = getMaskWithBit(mask, getArmBitIndex(face, arm), true);
            }
            const shellMesh = new THREE.Mesh(generateBlockGeometry(mask, geometryOptions), material);
            shellMesh.position.set(x, y, 0);
            if(geometryOptions.skipInterior)
            {
                shellMesh.add(new THREE.Mesh(shellMesh.geometry, new THREE.MeshBasicMaterial({color: 0x202020, side: THREE.BackSide})));
            }
            shellMesh.add(new THREE.Mesh(shellMesh.geometry, new THREE.MeshBasicMaterial({color: 0x000000, wireframe: true})));
            scene.add(shellMesh);
        }
        // from left to right : an L, a T, a plus, and a pair on the front face with an arm on the -X face that the pair exits through
        // face 4 is +Z, its arms are [+X, -X, +Y, -Y] ; face 1 is -X, its arms are [+Y, -Y, +Z, -Z]
        const shellTestBlocks = [
            [[[4, 1], [4, 2]], -4],
            [[[4, 0], [4, 1], [4, 2]], -2],
            [[[4, 0], [4, 1], [4, 2], [4, 3]], 0],
            [[[4, 0], [4, 1], [1, 1]], 2],
        ];
        for(const [arms, x] of shellTestBlocks)
        {
            addShellTestBlock(arms, x, -2.2, {skipInterior: true});
            addShellTestBlock(arms, x, -4.4, {trough: true});
        }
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
