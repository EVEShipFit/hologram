/**
 * Shows one ship or structure at rest, for `pipeline/screenshots.ts`: `?type=<type ID>&size=<pixels>`. Sets `data-ready` on the
 * body once it shows, or `data-error` when it cannot.
 */

import { loadHologram, showShip } from "../src/index.ts";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("canvas") as HTMLCanvasElement;
canvas.style.width = canvas.style.height = `${params.get("size")}px`;

// Ahead of `showShip`, which then takes this context: one that keeps what it drew, so it can be read back.
canvas.getContext("webgl2", { alpha: false, depth: false, antialias: false, preserveDrawingBuffer: true });

/** The pixels of the canvas, 4 bytes each, from the bottom row up, as WebGL has them; in base64. */
function pixels(): string {
  const gl = canvas.getContext("webgl2")!;
  const bytes = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
  gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  // Newer than the types TypeScript has.
  return (bytes as Uint8Array & { toBase64(): string }).toBase64();
}
Object.assign(window, { pixels });

try {
  const hologram = await loadHologram({ url: "/hologram.dat" }, { baseUrl: "/hologram/" });
  await showShip(canvas, hologram, Number(params.get("type")), {
    signal: new AbortController().signal,
    controls: null,
    glide: false,
  });
  // The first frame is drawn when the canvas has its size.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  document.body.dataset.ready = "";
} catch (error) {
  document.body.dataset.error = String(error);
}
