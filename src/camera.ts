/** How far the camera is from the ship, in its size. */
const DISTANCE = 2.8;
const [NEAREST, FARTHEST] = [1.42, 5.5];
const [YAW, PITCH] = [0.628, 0.5];
const STEEPEST = 1.5;

/** How fast the camera moves to where it should be, per millisecond. */
const SPEED = 0.006;

export interface Eye {
  position: number[];
  /** Turns to right, up and forward; WebGL takes the columns first. */
  view: number[];
}

/** A camera around the ship that glides to where it should be. */
export class Camera {
  readonly #nearest: number;
  #target = [YAW, PITCH, Math.log(DISTANCE)] as const;
  #current = [YAW + 0.8, PITCH + 0.2, Math.log(FARTHEST)] as const;

  /**
   * `reach` is how far the ship reaches from its centre, in its size; the camera stays outside. With `glide`, it comes
   * in from afar; without, it starts where it should be.
   */
  constructor(reach: number, glide = true) {
    this.#nearest = Math.log(Math.max(NEAREST, reach * 1.1));
    if (!glide) this.#current = this.#target;
  }

  rotate(yaw: number, pitch: number) {
    const [oldYaw, oldPitch, distance] = this.#target;
    this.#target = [oldYaw + yaw, clamp(oldPitch + pitch, -STEEPEST, STEEPEST), distance];
  }

  zoom(factor: number) {
    const [yaw, pitch, distance] = this.#target;
    this.#target = [yaw, pitch, clamp(distance + Math.log(factor), this.#nearest, Math.log(FARTHEST))];
  }

  /** Moves on; false when it is where it should be. */
  move(milliseconds: number): boolean {
    const left = Math.exp(-SPEED * milliseconds);
    const step = (i: 0 | 1 | 2) => this.#target[i] + (this.#current[i] - this.#target[i]) * left;
    this.#current = [step(0), step(1), step(2)];
    return this.#current.some((value, i) => Math.abs(value - this.#target[i]!) > 0.0002);
  }

  get eye(): Eye {
    const [yaw, pitch, distance] = this.#current;
    const [sinYaw, cosYaw, sinPitch, cosPitch] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
    const back = [sinYaw * cosPitch, sinPitch, cosYaw * cosPitch];
    const right = [cosYaw, 0, -sinYaw];
    const up = [-sinYaw * sinPitch, cosPitch, -cosYaw * sinPitch];
    return {
      position: back.map((value) => value * Math.exp(distance)),
      view: [0, 1, 2].flatMap((axis) => [right[axis]!, up[axis]!, -back[axis]!]),
    };
  }
}

function clamp(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}
