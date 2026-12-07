import * as THREE from "three";
import {snapToAxis, tryStep, findFreeCell} from "./player_movement.js";

// first person camera : free look with the arrow keys (yaw and pitch, no mouse : pointer lock proved erratic), grid movement
// WASD = one cell along the nearest horizontal axis of where the camera looks / its right side, Space = up, C = down
// while the camera slides to the next cell, movement input is ignored (look is not)
// touch input is planned but not implemented
export class FirstPersonController
{
    // #region privates
    #camera;
    #element;
    #world;
    #cell = [0, 0, 0];
    #from = new THREE.Vector3();
    #to = new THREE.Vector3();
    #slideTime = 0;
    #sliding = false;
    #yaw = 0;
    #pitch = 0;
    #enabled = false;
    #onKeyDown;
    #onKeyUp;
    #held = new Set();
    // #endregion privates

    // the camera is this much above the cell the player stands in ; collision only ever looks at the cell, so the eye never counts as closer to the block above
    eyeHeight = 0.3;
    slideDuration = 0.18;
    // radians per second while an arrow key is held
    lookSpeed = 1.6;

    constructor(camera, element, world)
    {
        this.#camera = camera;
        this.#element = element;
        this.#world = world;
        this.#onKeyDown = (e) => this.#handleKey(e);
        this.#onKeyUp = (e) => this.#held.delete(e.code);
    }

    get enabled(){return this.#enabled;}
    get cell(){return this.#cell;}
    get sliding(){return this.#sliding;}

    setEnabled(enabled)
    {
        if(enabled === this.#enabled){return;}
        this.#enabled = enabled;
        if(enabled)
        {
            // start in a free cell, looking where the camera already looks
            this.#cell = findFreeCell(this.#world, Math.round(this.#camera.position.x), Math.round(this.#camera.position.z));
            this.#camera.position.set(this.#cell[0], this.#cell[1] + this.eyeHeight, this.#cell[2]);
            const euler = new THREE.Euler().setFromQuaternion(this.#camera.quaternion, "YXZ");
            this.#yaw = euler.y;
            this.#pitch = euler.x;
            this.#sliding = false;
            document.addEventListener("keydown", this.#onKeyDown);
            this.#held.clear();
            document.addEventListener("keyup", this.#onKeyUp);
        }
        else
        {
            document.removeEventListener("keydown", this.#onKeyDown);
            document.removeEventListener("keyup", this.#onKeyUp);
            this.#held.clear();
        }
    }

    #handleKey(e)
    {
        // key events on the physical key, like the rest of the project
        if(e.code.startsWith("Arrow")){this.#held.add(e.code); e.preventDefault(); return;}
        let direction = null;
        // horizontal plane only : built from the yaw alone, so aiming up or down never changes where W goes (and straight up/down is not a degenerate case)
        const forward = new THREE.Vector3(-Math.sin(this.#yaw), 0, -Math.cos(this.#yaw));
        const right = new THREE.Vector3(Math.cos(this.#yaw), 0, -Math.sin(this.#yaw));
        switch(e.code)
        {
            case "KeyW": direction = snapToAxis(forward.x, 0, forward.z, true); break;
            case "KeyS": direction = snapToAxis(-forward.x, 0, -forward.z, true); break;
            case "KeyD": direction = snapToAxis(right.x, 0, right.z, true); break;
            case "KeyA": direction = snapToAxis(-right.x, 0, -right.z, true); break;
            case "Space": direction = [0, 1, 0]; e.preventDefault(); break;
            case "KeyC": direction = [0, -1, 0]; break;
            default: return;
        }
        // ignored while sliding
        if(this.#sliding){return;}
        const target = tryStep(this.#world, this.#cell, direction);
        if(target == null){return;}
        this.#cell = target;
        this.#from.copy(this.#camera.position);
        this.#to.set(target[0], target[1] + this.eyeHeight, target[2]);
        this.#slideTime = 0;
        this.#sliding = true;
    }

    #updateLook(delta)
    {
        const turn = this.lookSpeed * delta;
        if(this.#held.has("ArrowLeft")){this.#yaw += turn;}
        if(this.#held.has("ArrowRight")){this.#yaw -= turn;}
        if(this.#held.has("ArrowUp")){this.#pitch += turn;}
        if(this.#held.has("ArrowDown")){this.#pitch -= turn;}
        this.#pitch = Math.max(-1.55, Math.min(1.55, this.#pitch));
        this.#camera.quaternion.setFromEuler(new THREE.Euler(this.#pitch, this.#yaw, 0, "YXZ"));
    }

    update(delta)
    {
        if(!this.#enabled){return;}
        this.#updateLook(delta);
        if(!this.#sliding){return;}
        this.#slideTime += delta;
        const t = Math.min(1, this.#slideTime / this.slideDuration);
        const eased = t * t * (3 - 2 * t);
        this.#camera.position.lerpVectors(this.#from, this.#to, eased);
        if(t >= 1){this.#sliding = false;}
    }
}
