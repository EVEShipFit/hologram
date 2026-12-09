import { ByteBuffer } from "flatbuffers";

import { Hologram as RawHologram, type Ship } from "./generated/hologram.ts";

export { unpackHull, type Hull } from "./hull.ts";
export { showShip, type ShowOptions } from "./show.ts";

export type Source = { url: string | URL } | { bytes: Uint8Array };

export interface HologramOptions {
  /** Where this package's dist/hologram/ folder is served from. */
  baseUrl: string | URL;
}

/** The files of a ship, structure, deployable or container. */
export interface ShipFiles {
  /** The mesh; `unpackHull` reads it, after unpacking it with gzip. */
  mesh: string;
  /** The normal map of each part of the mesh, in order. */
  normalMaps: string[];
  /** A picture of it as `showShip` shows it at rest, square; undefined when there is none. */
  screenshot?: string;
}

/** What is behind every hull. */
export interface Backdrop {
  /** The faces of the cube of the nebula: +x, -x, +y, -y, +z, -z. */
  nebula: string[];
  /** The grid below it. */
  grid: string;
}

const NONE = 0xffff;

export class Hologram {
  readonly #raw: RawHologram;
  readonly #baseUrl: string;

  constructor(bytes: Uint8Array, options: HologramOptions) {
    const buffer = new ByteBuffer(bytes);
    if (!RawHologram.bufferHasIdentifier(buffer)) {
      throw new Error("Not a hologram file: the identifier is missing");
    }
    this.#raw = RawHologram.getRootAsHologram(buffer);

    const baseUrl = options.baseUrl.toString();
    this.#baseUrl = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  }

  /** The type IDs of all ships, structures, deployables and containers, in order. */
  typeIds(): number[] {
    return Array.from({ length: this.#raw.shipsLength() }, (_, i) => this.#raw.ships(i)!.typeId());
  }

  /**
   * The files of a ship, a structure like an Upwell citadel, a deployable like a mobile depot, or a container; undefined
   * for a type that is none of those, or has no hull here.
   */
  ship(typeId: number): ShipFiles | undefined {
    const ship = search(
      this.#raw.shipsLength(),
      (index) => this.#raw.ships(index)!,
      (entry: Ship) => entry.typeId() - typeId,
    );
    if (ship === undefined) return undefined;

    const hull = this.#raw.hulls(ship.hull())!;
    const screenshot = hull.screenshot();
    return {
      mesh: this.#url(hull.mesh(), "hull"),
      normalMaps: Array.from({ length: hull.normalMapsLength() }, (_, i) => this.#url(hull.normalMaps(i)!, "webp")),
      screenshot: screenshot === NONE ? undefined : this.#url(screenshot, "webp"),
    };
  }

  backdrop(): Backdrop {
    return {
      nebula: Array.from({ length: this.#raw.nebulaLength() }, (_, i) => this.#url(this.#raw.nebula(i)!, "webp")),
      grid: this.#url(this.#raw.grid(), "webp"),
    };
  }

  #url(index: number, extension: string): string {
    const hash = this.#raw.files(index)!.hash();
    return `${this.#baseUrl}${hash.toString(16).padStart(16, "0")}.${extension}`;
  }
}

export async function loadHologram(source: Source, options: HologramOptions): Promise<Hologram> {
  return new Hologram(await readSource(source), options);
}

async function readSource(source: Source): Promise<Uint8Array> {
  if ("bytes" in source) return source.bytes;

  const response = await fetch(source.url);
  if (!response.ok) {
    throw new Error(`Fetching ${source.url.toString()} failed: ${response.status} ${response.statusText}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function search<T>(length: number, at: (index: number) => T, compareTo: (entry: T) => number): T | undefined {
  let low = 0;
  let high = length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const entry = at(middle);
    const order = compareTo(entry);
    if (order === 0) return entry;
    if (order < 0) low = middle + 1;
    else high = middle - 1;
  }
  return undefined;
}
