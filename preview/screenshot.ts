/**
 * Shows one ship or structure at rest, for `pipeline/screenshots.ts`: `?type=<type ID>&size=<pixels>`. Sets `data-ready` on the
 * body once it shows, or `data-error` when it cannot.
 */

import { loadHologram, showShip } from "../src/index.ts";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("canvas") as HTMLCanvasElement;
canvas.style.width = canvas.style.height = `${params.get("size")}px`;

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
