import { Camera } from "./camera.ts";
import { addControls } from "./controls.ts";
import type { Hologram } from "./index.ts";
import { loadFiles } from "./load.ts";
import { createScene } from "./scene.ts";

export interface ShowOptions {
  /** Stops showing it. */
  signal: AbortSignal;
  /**
   * The element on which dragging rotates it, and scrolling or pinching zooms; the canvas by default. Pass
   * another when an element lies over the canvas, or `null` for none. While it shows, a finger that goes up or
   * down over it still scrolls the page.
   */
  controls?: HTMLElement | null;
  /**
   * Whether the camera glides in from afar, as in EVE; true by default. Without, it shows at rest at once, as on
   * its screenshot, so it can take the place of the screenshot without a jump.
   */
  glide?: boolean;
}

/**
 * Shows a ship, structure, deployable or container on a canvas, until the signal aborts. Resolves once it shows; rejects when it cannot,
 * like when the browser has no WebGL 2, or the type has no hologram.
 *
 * The canvas is kept square, as wide as it is shown. Each call takes a canvas of its own: aborting frees its WebGL
 * context. When the browser loses the WebGL context, it stops showing; show it again on a new canvas.
 */
export async function showShip(
  canvas: HTMLCanvasElement,
  hologram: Hologram,
  typeId: number,
  { signal, controls = canvas, glide = true }: ShowOptions,
): Promise<void> {
  signal.throwIfAborted();
  // EVE has no smooth edges here either.
  const gl = canvas.getContext("webgl2", { alpha: false, depth: false, antialias: false });
  if (gl === null) throw new Error("This browser has no WebGL 2");
  // Frees all it holds at once, rather than when the canvas is collected.
  const free = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  signal.addEventListener("abort", free, { once: true });

  let draw: ReturnType<typeof createScene>;
  let files: Awaited<ReturnType<typeof loadFiles>>;
  try {
    files = await loadFiles(hologram, typeId, signal);
    try {
      signal.throwIfAborted();
      draw = createScene(gl, files);
    } finally {
      // On the GPU now, or not needed.
      for (const bitmap of [...files.normalMaps, ...files.nebula, files.grid]) bitmap.close();
    }
  } catch (error) {
    free();
    throw error;
  }
  const camera = new Camera(files.hull.radius / files.hull.size, glide);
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
