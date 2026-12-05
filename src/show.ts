import { Camera } from "./camera.ts";
import { addControls } from "./controls.ts";
import type { Hologram } from "./index.ts";
import { loadFiles } from "./load.ts";
import { createScene } from "./scene.ts";

export interface ShowOptions {
  /** Stops showing the ship. */
  signal: AbortSignal;
  /**
   * The element on which dragging rotates the ship, and scrolling or pinching zooms; the canvas by default. Pass
   * another when an element lies over the canvas, or `null` for none.
   */
  controls?: HTMLElement | null;
}

/**
 * Shows a ship on a canvas, until the signal aborts. Resolves once the ship shows; rejects when it cannot, like when
 * the browser has no WebGL 2, or the ship has no hologram.
 *
 * The canvas is kept square, as wide as it is shown. When the browser loses the WebGL context, the ship stops
 * showing; show it again on a new canvas.
 */
export async function showShip(
  canvas: HTMLCanvasElement,
  hologram: Hologram,
  typeId: number,
  { signal, controls = canvas }: ShowOptions,
): Promise<void> {
  // EVE has no smooth edges here either.
  const gl = canvas.getContext("webgl2", { alpha: false, depth: false, antialias: false });
  if (gl === null) throw new Error("This browser has no WebGL 2");
  const files = await loadFiles(hologram, typeId, signal);
  signal.throwIfAborted();

  const draw = createScene(gl, files);
  const camera = new Camera(files.hull.radius / files.hull.size);
  let frame: number | undefined;
  let last: number | undefined;
  const render = (now: number) => {
    const moving = camera.move(now - (last ?? now));
    draw(camera.eye);
    last = moving ? now : undefined;
    frame = moving ? requestAnimationFrame(render) : undefined;
  };
  const wake = () => {
    frame ??= requestAnimationFrame(render);
  };

  const observer = new ResizeObserver(() => {
    canvas.width = canvas.height = Math.round(canvas.clientWidth * devicePixelRatio);
    // Now, as the canvas is empty until then.
    draw(camera.eye);
    wake();
  });
  observer.observe(canvas);
  if (controls !== null) addControls(controls, camera, wake, signal);
  signal.addEventListener("abort", () => {
    observer.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
  });
}
