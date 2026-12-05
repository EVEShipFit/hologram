import type { Hologram } from "./index.ts";
import { unpackHull, type Hull } from "./hull.ts";

export interface Files {
  hull: Hull;
  /** One for each part of the hull. */
  normalMaps: ImageBitmap[];
  /** The faces of a cube. */
  nebula: ImageBitmap[];
  grid: ImageBitmap;
}

/** Loads the files of a ship, and those behind it. */
export async function loadFiles(hologram: Hologram, typeId: number, signal: AbortSignal): Promise<Files> {
  const ship = hologram.ship(typeId);
  if (ship === undefined) throw new Error(`No hologram for type ${typeId}`);
  const backdrop = hologram.backdrop();

  const load = async (url: string) => {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response;
  };
  const loadImage = async (url: string) =>
    createImageBitmap(await (await load(url)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const loadHull = async () => {
    const packed = (await load(ship.mesh)).body!.pipeThrough(new DecompressionStream("gzip"));
    return unpackHull(await new Response(packed).arrayBuffer());
  };

  const [hull, normalMaps, nebula, grid] = await Promise.all([
    loadHull(),
    Promise.all(ship.normalMaps.map(loadImage)),
    Promise.all(backdrop.nebula.map(loadImage)),
    loadImage(backdrop.grid),
  ]);
  return { hull, normalMaps, nebula, grid };
}
