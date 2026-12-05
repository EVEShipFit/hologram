/**
 * Shows ships and structures at rest, for `pipeline/screenshots.ts`: `?size=<pixels>`. Sets `data-ready` on the body
 * once `take` can be called, or `data-error` when it cannot.
 */

import { loadHologram, showShip, type Hologram } from "../src/index.ts";

const size = Number(new URLSearchParams(location.search).get("size"));

/**
 * Shows a ship or structure on a canvas of its own, and returns its pixels: 4 bytes each, from the bottom row up, as
 * WebGL has them; in base64.
 */
async function take(hologram: Hologram, typeId: number): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.style.width = canvas.style.height = `${size}px`;
  document.body.replaceChildren(canvas);
  // Ahead of `showShip`, which then takes this context: one that keeps what it drew, so it can be read back.
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    depth: false,
    antialias: false,
    preserveDrawingBuffer: true,
  })!;
  const controller = new AbortController();
  try {
    await showShip(canvas, hologram, typeId, { signal: controller.signal, controls: null, glide: false });
    // The first frame is drawn when the canvas has its size.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const bytes = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    // Newer than the types TypeScript has.
    return (bytes as Uint8Array & { toBase64(): string }).toBase64();
  } finally {
    controller.abort();
    canvas.remove();
  }
}

try {
  const hologram = await loadHologram({ url: "/hologram.dat" }, { baseUrl: "/hologram/" });
  Object.assign(window, { take: (typeId: number) => take(hologram, typeId) });
  document.body.dataset.ready = "";
} catch (error) {
  document.body.dataset.error = String(error);
}
