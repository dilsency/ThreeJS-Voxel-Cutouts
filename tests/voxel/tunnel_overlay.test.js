import {describe, it, expect} from "vitest";
import * as THREE from "three";
import {World} from "../../classes/voxel/world.js";
import {TunnelOverlay} from "../../classes/voxel/tunnel_overlay.js";
import {getArmBitIndex, getMaskWithBit, getTubeBitIndex} from "../../classes/voxel/mask.js";

const tubeMask = (...faces) => faces.reduce((mask, face) => getMaskWithBit(mask, getTubeBitIndex(face), true), 0n);

function createSetup()
{
    const world = new World();
    const overlay = new TunnelOverlay(world);
    return {world, overlay};
}

function place(world, x, y, z, mask)
{
    world.setBlock(x, y, z, 1);
    world.setBaseMask(x, y, z, mask);
}

describe("TunnelOverlay", () =>
{
    it("draws nothing while it is off, and nothing for blocks without tubes", () =>
    {
        const {world, overlay} = createSetup();
        place(world, 0, 0, 0, tubeMask(2));
        overlay.update(new THREE.Vector3(0, 0, 0));
        expect(overlay.scene.children.length).toBe(0);
        overlay.setEnabled(true);
        place(world, 1, 0, 0, getMaskWithBit(0n, getArmBitIndex(2, 1), true));
        overlay.update(new THREE.Vector3(0, 0, 0));
        expect(overlay.mesh.count).toBe(1);
    });

    it("has one box for each tube bit of the chunk the point is in, and none from other chunks", () =>
    {
        const {world, overlay} = createSetup();
        place(world, 0, 0, 0, tubeMask(0, 1, 2));
        place(world, 3, 3, 3, tubeMask(4));
        place(world, 20, 0, 0, tubeMask(0, 1, 2, 3, 4, 5));
        overlay.setEnabled(true);
        overlay.update(new THREE.Vector3(2.2, 1.6, 3.2));
        expect(overlay.mesh.count).toBe(4);
        overlay.update(new THREE.Vector3(20, 0, 0));
        expect(overlay.mesh.count).toBe(6);
    });

    it("runs each pipe from its face's center to just past the block's center, and thinner than a tube hole", () =>
    {
        const {world, overlay} = createSetup();
        place(world, 2, 3, 4, tubeMask(1));
        overlay.setEnabled(true);
        overlay.update(new THREE.Vector3(2, 3, 4));
        const matrix = new THREE.Matrix4();
        overlay.mesh.getMatrixAt(0, matrix);
        overlay.geometry.computeBoundingBox();
        const box = overlay.geometry.boundingBox.clone().applyMatrix4(matrix);
        // the -X face of the block at (2, 3, 4) is at x = 1.5
        // the pipe stops where the cap begins, 0.03 inside the face
        expect(box.min.x).toBeCloseTo(1.5 + 0.03, 6);
        expect(box.max.x).toBeCloseTo(2 + 0.06, 6);
        // the pipe is no wider than twice its radius, and the six sides are not much narrower
        for(const width of [box.max.y - box.min.y, box.max.z - box.min.z])
        {
            expect(width).toBeLessThanOrEqual(0.12 + 1e-9);
            expect(width).toBeGreaterThan(0.12 * 0.85);
        }
        expect((box.min.y + box.max.y) / 2).toBeCloseTo(3, 6);
        expect((box.min.z + box.max.z) / 2).toBeCloseTo(4, 6);
    });

    it("turns each pipe onto its axis : along X, Y and Z the long side is the one of the face", () =>
    {
        const {world, overlay} = createSetup();
        place(world, 0, 0, 0, tubeMask(0, 2, 4));
        overlay.setEnabled(true);
        overlay.update(new THREE.Vector3(0, 0, 0));
        overlay.geometry.computeBoundingBox();
        const matrix = new THREE.Matrix4();
        const sizes = [];
        for(let i = 0; i < 3; i++)
        {
            overlay.mesh.getMatrixAt(i, matrix);
            const box = overlay.geometry.boundingBox.clone().applyMatrix4(matrix);
            sizes.push([box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z]);
        }
        for(const [i, axis] of [[0, 0], [1, 1], [2, 2]])
        {
            expect(sizes[i][axis]).toBeCloseTo(0.53, 6);
            expect(sizes[i][(axis + 1) % 3]).toBeLessThan(0.13);
            expect(sizes[i][(axis + 2) % 3]).toBeLessThan(0.13);
        }
    });

    it("caps each pipe with a flat disc just inside its face, wider than the pipe", () =>
    {
        const {world, overlay} = createSetup();
        place(world, 2, 3, 4, tubeMask(1, 4));
        overlay.setEnabled(true);
        overlay.update(new THREE.Vector3(2, 3, 4));
        expect(overlay.capMesh.count).toBe(2);
        overlay.geometry.computeBoundingBox();
        const matrix = new THREE.Matrix4();
        overlay.capMesh.getMatrixAt(0, matrix);
        const box = overlay.geometry.boundingBox.clone().applyMatrix4(matrix);
        // the -X face is at x = 1.5 ; the disc is 0.03 thick and about 0.1 in radius
        expect(box.min.x).toBeCloseTo(1.5, 6);
        expect(box.max.x).toBeCloseTo(1.53, 6);
        expect(box.max.y - box.min.y).toBeGreaterThan(0.17);
        expect(box.max.y - box.min.y).toBeLessThanOrEqual(0.2 + 1e-9);
        overlay.setEnabled(false);
        expect(overlay.scene.children.length).toBe(0);
        expect(overlay.capMesh).toBe(null);
    });

    it("draws no cap on a tube whose face touches another solid block, and runs that pipe on to the face", () =>
    {
        const {world, overlay} = createSetup();
        place(world, 0, 0, 0, tubeMask(0, 1));
        place(world, 1, 0, 0, 0n);
        overlay.setEnabled(true);
        overlay.update(new THREE.Vector3(0, 0, 0));
        // block (1, 0, 0) is also a tube-less solid block : the +X face of block 0 is covered, the -X face is open
        expect(overlay.mesh.count).toBe(2);
        expect(overlay.capMesh.count).toBe(1);
        overlay.geometry.computeBoundingBox();
        const matrix = new THREE.Matrix4();
        overlay.mesh.getMatrixAt(0, matrix);
        const covered = overlay.geometry.boundingBox.clone().applyMatrix4(matrix);
        expect(covered.max.x).toBeCloseTo(0.5, 6);
        overlay.mesh.getMatrixAt(1, matrix);
        const open = overlay.geometry.boundingBox.clone().applyMatrix4(matrix);
        expect(open.min.x).toBeCloseTo(-0.5 + 0.03, 6);
    });

    it("redraws on refresh after a mask changes, and clears when turned off", () =>
    {
        const {world, overlay} = createSetup();
        place(world, 0, 0, 0, tubeMask(2));
        overlay.setEnabled(true);
        overlay.update(new THREE.Vector3(0, 0, 0));
        expect(overlay.mesh.count).toBe(1);
        world.setBaseMask(0, 0, 0, tubeMask(2, 3));
        overlay.refresh();
        expect(overlay.mesh.count).toBe(2);
        overlay.setEnabled(false);
        expect(overlay.scene.children.length).toBe(0);
    });
});
