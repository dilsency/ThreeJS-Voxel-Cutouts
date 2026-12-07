// voxel channel blocks, scaffolding
// spec and plan: see md/VOXEL_CHANNEL_BLOCKS_DESIGN.md and md/VOXEL_CHANNEL_BLOCKS_PLAN.md

// imports
// base
import * as THREE from "three";
import {FirstPersonController} from "./classes/voxel/first_person_controller.js";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GUI} from "three/addons/libs/lil-gui.module.min.js";
// voxel
import {World} from "./classes/voxel/world.js";
import {getArmBitIndex, getMaskWithBit, getRandomBaseMask, getTubeBitIndex} from "./classes/voxel/mask.js";
import {MeshCache} from "./classes/voxel/mesh_cache.js";
import {generateBlockGeometry, DEFAULT_GEOMETRY_OPTIONS} from "./classes/voxel/block_geometry.js";
import {ChunkRenderer, SHOW_WIREFRAME} from "./classes/voxel/chunk_renderer.js";
import {TunnelOverlay} from "./classes/voxel/tunnel_overlay.js";
import {EDGES} from "./classes/voxel/cube_topology.js";

// bare minimum
var scene;
var renderer;

var clock;
var clockTimeDelta = 0;
var clockTimeElapsed = 0;

var cameraPivot;
var camera;
var controls;
var firstPerson;

// voxel
var world;
var meshCache;
var chunkRenderer;
// the x-ray view of the tunnels of the chunk the camera is in, drawn on top of everything ; switched on in the settings panel
var tunnelOverlay;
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

        // the world starts empty : T makes blocks, R gives them arms, E rounds their edges (see the keys below)
        world = new World();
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
        // the gutters (the walls, slopes and floors inside the cutouts) get their own color, to tell them from the cube faces ; vertexColors lets the inside of tubes darken with depth (every generated geometry has a color attribute, 1 everywhere else)
        const gutterMaterial = new THREE.MeshStandardMaterial({color: 0xd9822b, vertexColors: true, polygonOffset: SHOW_WIREFRAME, polygonOffsetFactor: 1, polygonOffsetUnits: 1});
        // the ramps of concave corners use the gutter material ; pass a third material to color them (each ramp face gets a darker shade of it)
        chunkRenderer = new ChunkRenderer(scene, world, meshCache, material, gutterMaterial);
        tunnelOverlay = new TunnelOverlay(world);
        firstPerson = new FirstPersonController(camera, renderer.domElement, world);
        // first person is the default ; the checkbox in the panel switches back to orbiting
        firstPerson.setEnabled(true);
        controls.enabled = false;

        // TEMPORARY : lets the browser console reach the world and the renderer, to try rebuilds by hand
        // the world starts empty, so press T first to make blocks, or place one : voxel.world.setBlock(1, 0, 0, 1); voxel.world.setBaseMask(1, 0, 0, voxel.getMaskWithBit(0n, voxel.getArmBitIndex(4, 0), true)); voxel.chunkRenderer.rebuildBlock(1, 0, 0);
        // or, for a block that exists : voxel.randomizeBlock(0, 0, 0) ; voxel.randomizeBlock(0, 0, 0, 0.5) for more arms ; voxel.randomizeBlock(0, 0, 0, 0) to clear them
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

        // gives the arms (gutters) on some faces of every solid block of a chunk a random value, then redraws the chunk once
        // faces is the list of faces whose 4 arms each are randomized (0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z) ; armChance is the chance of each of those arms, 0.5 by default
        // every other bit of the base mask (the arms of the other faces, the tubes) is kept as it was
        function randomizeChunkArmsOnFaces(cx, cy, cz, faces, armChance = 0.5)
        {
            const positions = [];
            world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) => { positions.push([x, y, z]); });
            for(const [x, y, z] of positions)
            {
                let mask = world.getBaseMask(x, y, z);
                for(const face of faces)
                {
                    for(let arm = 0; arm < 4; arm++)
                    {
                        mask = getMaskWithBit(mask, getArmBitIndex(face, arm), Math.random() < armChance);
                    }
                }
                world.setBaseMask(x, y, z, mask);
            }
            rebuildChunkAndBorders(cx, cy, cz);
            return positions.length;
        }

        // the arms on the faces at the sides of the blocks (+X, -X, +Z, -Z)
        function randomizeChunkSideArms(cx, cy, cz, armChance = 0.5)
        {
            return randomizeChunkArmsOnFaces(cx, cy, cz, [0, 1, 4, 5], armChance);
        }

        // the arms on the faces at the tops of the blocks (+Y) ; the bottoms (-Y) are not randomized, for now
        function randomizeChunkTopArms(cx, cy, cz, armChance = 0.5)
        {
            return randomizeChunkArmsOnFaces(cx, cy, cz, [2], armChance);
        }

        // clears the given bits of the base mask of every solid block of a chunk, then redraws the chunk once ; every other bit is kept
        function clearChunkMaskBits(cx, cy, cz, bits)
        {
            const positions = [];
            world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) => { positions.push([x, y, z]); });
            for(const [x, y, z] of positions)
            {
                let mask = world.getBaseMask(x, y, z);
                for(const bit of bits){mask = getMaskWithBit(mask, bit, false);}
                world.setBaseMask(x, y, z, mask);
            }
            rebuildChunkAndBorders(cx, cy, cz);
            return positions.length;
        }

        // removes all arms (gutters, troughs) from the blocks of a chunk ; the tubes stay
        function clearChunkArms(cx, cy, cz)
        {
            const bits = [];
            for(let face = 0; face < 6; face++)
            {
                for(let arm = 0; arm < 4; arm++){bits.push(getArmBitIndex(face, arm));}
            }
            return clearChunkMaskBits(cx, cy, cz, bits);
        }

        // removes all tubes (tunnels, holes) from the blocks of a chunk ; the arms stay
        function clearChunkTubes(cx, cy, cz)
        {
            return clearChunkMaskBits(cx, cy, cz, [0, 1, 2, 3, 4, 5].map(getTubeBitIndex));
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

        // makes the cells of a footprint at the chunk's low corner solid or air at random, one horizontal slice at a time from the lowest y, then redraws the chunk once
        // the lowest slice grows outwards from the footprint's center in rings : the innermost ring is solid for sure, and every cell of the next rings looks at its neighbour toward the center (the one next to it on the inner ring ; a corner cell looks at the one diagonally toward the center) :
        //   a solid neighbour makes it solid with the chance solidNearChance (0.9), an air neighbour with airNearChance (0.5)
        // the second slice starts at secondChance (0.5) and each slice above that is lower by chanceDrop (0.05) ; a cell above the lowest slice can only be solid when the cell under it is solid, otherwise it stays air
        // size is the side of the footprint in cells, 8 by default (so the center is between four cells, and the innermost ring is those four) ; layers is how many slices, 8 by default (the whole chunk is 16) ; the chance never goes below 0
        // cells in the region are all set (solid or air), so the region is replaced ; blocks outside it are left alone
        function randomizeChunkLayers(cx, cy, cz, secondChance = 0.5, chanceDrop = 0.05, size = 8, layers = 8, solidNearChance = 0.9, airNearChance = 0.5)
        {
            const chunkSize = 16;
            let solidCount = 0;
            const center = (size - 1) / 2;

            // the lowest slice, ring by ring from the center ; a cell's ring is its distance from the center along the axis it is furthest on
            const cells = [];
            for(let lz = 0; lz < size; lz++)
            {
                for(let lx = 0; lx < size; lx++)
                {
                    cells.push({lx, lz, ring: Math.max(Math.abs(lx - center), Math.abs(lz - center))});
                }
            }
            cells.sort((first, second) => first.ring - second.ring);
            const innermostRing = cells[0].ring;
            for(const {lx, lz, ring} of cells)
            {
                const x = cx * chunkSize + lx;
                const z = cz * chunkSize + lz;
                const y = cy * chunkSize;
                let chance = 1;
                if(ring > innermostRing)
                {
                    // the neighbour toward the center : one step along each axis on which the cell is as far out as its ring, so it is always on the ring inside, which is decided already
                    const stepX = Math.abs(lx - center) === ring ? Math.sign(lx - center) : 0;
                    const stepZ = Math.abs(lz - center) === ring ? Math.sign(lz - center) : 0;
                    chance = world.isSolid(x - stepX, y, z - stepZ) ? solidNearChance : airNearChance;
                }
                const isSolid = Math.random() < chance;
                world.setBlock(x, y, z, isSolid ? 1 : 0);
                if(isSolid){solidCount++;}
            }

            // the slices above it
            for(let ly = 1; ly < layers; ly++)
            {
                const chance = Math.max(0, secondChance - chanceDrop * (ly - 1));
                for(let lz = 0; lz < size; lz++)
                {
                    for(let lx = 0; lx < size; lx++)
                    {
                        const x = cx * chunkSize + lx;
                        const y = cy * chunkSize + ly;
                        const z = cz * chunkSize + lz;
                        // the slice below is already decided, so the cell under this one can be asked
                        const isSolid = world.isSolid(x, y - 1, z) && Math.random() < chance;
                        world.setBlock(x, y, z, isSolid ? 1 : 0);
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

        // gives every solid block of a chunk random tube bits (one per face), keeping its arms, then redraws the chunk once
        // tubeChance is the chance of each of the 6 faces of each block ; a tube only shows on a face that is not covered (see combined mask)
        function randomizeChunkTubes(cx, cy, cz, tubeChance = 0.3)
        {
            const positions = [];
            world.forEachBlockInChunk(cx, cy, cz, (x, y, z, id) => { positions.push([x, y, z]); });
            for(const [x, y, z] of positions)
            {
                let mask = world.getBaseMask(x, y, z);
                for(let face = 0; face < 6; face++)
                {
                    const bit = 1n << BigInt(getTubeBitIndex(face));
                    mask = Math.random() < tubeChance ? (mask | bit) : (mask & ~bit);
                }
                world.setBaseMask(x, y, z, mask);
            }
            rebuildChunkAndBorders(cx, cy, cz);
            return positions.length;
        }

        // rebuilds a chunk and the six chunks around it : a block at the border looks at its neighbour in the next chunk, and that one can have changed
        function rebuildChunkAndBorders(cx, cy, cz)
        {
            chunkRenderer.rebuildChunk(cx, cy, cz);
            tunnelOverlay.refresh();
            for(const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
            {
                chunkRenderer.rebuildChunk(cx + dx, cy + dy, cz + dz);
            }
        }
        window.voxel = {tunnelOverlay, scene, camera, controls, world, chunkRenderer, getArmBitIndex, getMaskWithBit, getRandomBaseMask, randomizeBlock, clearChunkArms, clearChunkTubes, randomizeChunkArmsOnFaces, randomizeChunkSideArms, randomizeChunkTopArms, randomizeChunkSolidity, randomizeChunkLayers, randomizeChunkRoundedEdges, randomizeChunkTubes};

        // the randomize functions are buttons in the settings panel (the "Randomize chunk" folder), so they work on a phone too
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
        // TEMPORARY : buttons that randomize chunk (0, 0, 0), in this order : there are no blocks at the start, so "blocks" comes first
        const randomize = gui.addFolder("Randomize chunk");
        randomize.add({run: () => window.voxel.randomizeChunkSolidity(0, 0, 0)}, "run").name("blocks (solid or air)");
        randomize.add({run: () => window.voxel.randomizeChunkLayers(0, 0, 0)}, "run").name("blocks (layers, growing up)");
        randomize.add({run: () => window.voxel.randomizeChunkSideArms(0, 0, 0)}, "run").name("arms (gutters) on the sides");
        randomize.add({run: () => window.voxel.randomizeChunkTopArms(0, 0, 0)}, "run").name("arms (gutters) on the tops");
        randomize.add({run: () => window.voxel.randomizeChunkRoundedEdges(0, 0, 0)}, "run").name("rounded edges");
        randomize.add({run: () => window.voxel.randomizeChunkTubes(0, 0, 0)}, "run").name("tubes");
        randomize.add({run: () => window.voxel.clearChunkArms(0, 0, 0)}, "run").name("CLEAR all arms (gutters)");
        randomize.add({run: () => window.voxel.clearChunkTubes(0, 0, 0)}, "run").name("CLEAR all tubes (holes)");
        const gutter = gui.addFolder("Gutters");
        gutter.add(geometrySettings, "gutterRadius", 0.02, 0.2, 0.01).onChange(apply);
        gutter.add(geometrySettings, "troughWallFraction", 0, 1, 0.05).onChange(apply);
        gutter.add(geometrySettings, "troughInsetFraction", 0, 0.7, 0.05).onChange(apply);
        const tubes = gui.addFolder("Tubes");
        // the x-ray view : the tunnels of the chunk the camera is in, as plain pipes drawn on top of everything
        gui.add({firstPerson: true}, "firstPerson").name("first person camera (WASD, arrows, Space/C)").onChange((on) => { firstPerson.setEnabled(on); controls.enabled = !on; });
        tubes.add({showTunnels: false}, "showTunnels").name("show tunnels (x-ray)").onChange((enabled) => { tunnelOverlay.setEnabled(enabled); });
        tubes.add(geometrySettings, "tubeRadiusFactor", 1, 4, 0.1).name("hole radius x gutter (tube alone)").onChange(apply);
        tubes.add(geometrySettings, "funnelRadiusFactor", 1, 4, 0.1).name("hole radius x gutter (with trough)").onChange(apply);
        tubes.add(geometrySettings, "tubeTaper", 0, 0.9, 0.05).name("taper (narrower at the bottom)").onChange(apply);
        tubes.add(geometrySettings, "shaftDepth", 0.05, 0.3, 0.01).onChange(apply);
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
    if(firstPerson.enabled){firstPerson.update(clockTimeDelta);}
    else{controls.update();}

    // the tunnels follow the chunk the camera orbits around (its target) : orbiting moves the camera itself across chunk borders, and the tunnels must not vanish then
    tunnelOverlay.update(firstPerson.enabled ? camera.position : controls.target);

    // must be last
    // the tunnels are a second pass : the depth buffer is cleared, so they are always on top of the blocks, and they still hide each other
    renderer.autoClear = true;
    renderer.render(scene, camera);
    if(tunnelOverlay.enabled)
    {
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(tunnelOverlay.scene, camera);
        renderer.autoClear = true;
    }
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
