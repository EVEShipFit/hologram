import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { convertGrid, convertNebula } from "./backdrop.ts";
import { readHull } from "./black.ts";
import { readMesh } from "./mesh.ts";
import { convertNormalMap } from "./normalMap.ts";
import { packHull } from "./pack.ts";
import type { Open } from "./resources.ts";

export interface Hull {
  /** The file of the mesh. */
  mesh: string;
  /** The file of the normal map of each part of the mesh, in order. */
  normalMaps: string[];
  /** The file of the hull as the viewer shows it at rest. */
  screenshot?: string;
}

export interface Converted {
  /** By the name of the hull. */
  hulls: Map<string, Hull>;
  /** The six faces of the cube of the nebula behind the hull. */
  nebula: string[];
  /** The grid below the hull. */
  grid: string;
}

/**
 * Converts the hulls, and what is behind them, to files in `dir`. A file is named after a hash of its content, so it
 * keeps its name while it does not change, and the same file is only written once.
 */
export async function convert(
  open: Open,
  names: string[],
  dir: string,
  progress: (name: string, error?: unknown) => void,
): Promise<Converted> {
  await mkdir(dir, { recursive: true });
  const save = (content: Buffer, extension: string) => saveFile(dir, content, extension);

  const faces = await convertNebula(await open("res:/dx9/scene/fitting/fitting_cube.dds"));
  const nebula = await Promise.all(faces.map((face) => save(face, "webp")));
  const grid = await save(await convertGrid(await open("res:/texture/sprite/grid.dds")), "webp");

  const normalMaps = new Map<string, Promise<string>>();
  const normalMap = (resource: string) => {
    let file = normalMaps.get(resource);
    if (file === undefined) {
      file = open(resource)
        .then(convertNormalMap)
        .then((content) => save(content, "webp"));
      normalMaps.set(resource, file);
    }
    return file;
  };

  const hulls = new Map<string, Hull>();
  for (const name of names) {
    try {
      const hull = readHull(await open(`res:/dx9/model/spaceobjectfactory/hulls/${name}.black`));
      const packed = packHull(readMesh(await open(hull.geometryResFilePath), hull));
      // The normal maps first, so that a mesh is only written when all its files are.
      const files = await Promise.all(packed.normalMaps.map(normalMap));
      hulls.set(name, { mesh: await save(packed.bytes, "hull"), normalMaps: files });
      progress(name);
    } catch (error) {
      progress(name, error);
    }
  }
  return { hulls, nebula, grid };
}

/** Writes a file to `dir`, named after a hash of its content; returns its name. */
export async function saveFile(dir: string, content: Buffer, extension: string): Promise<string> {
  const name = `${createHash("sha256").update(content).digest("hex").slice(0, 16)}.${extension}`;
  await writeFile(join(dir, name), content);
  return name;
}
