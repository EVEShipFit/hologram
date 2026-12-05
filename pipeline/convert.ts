import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";

import { convertGrid, convertNebula } from "./backdrop.ts";
import { readHull } from "./black.ts";
import { convertNormalMap } from "./normalMap.ts";
import type { PackRequest, PackResponse } from "./packWorker.ts";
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

  // Reading and packing a mesh takes most of the time; threads of `packWorker.ts` do that, one hull each at a time.
  const results = new Map<string, Hull>();
  const queue = [...names];
  const work = async (pack: (request: PackRequest) => Promise<PackResponse>) => {
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      try {
        const hull = readHull(await open(`res:/dx9/model/spaceobjectfactory/hulls/${name}.black`));
        const packed = await pack({ geometry: await open(hull.geometryResFilePath), hull });
        if ("error" in packed) throw packed.error;
        // The normal maps first, so that a mesh is only written when all its files are.
        const files = await Promise.all(packed.normalMaps.map(normalMap));
        results.set(name, { mesh: await save(Buffer.from(packed.bytes), "hull"), normalMaps: files });
        progress(name);
      } catch (error) {
        progress(name, error);
      }
    }
  };
  const workers = Array.from(
    { length: Math.min(names.length, availableParallelism()) },
    () => new Worker(new URL("packWorker.ts", import.meta.url)),
  );
  try {
    await Promise.all(workers.map((worker) => work(packer(worker))));
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }

  // In the order of `names`, whichever was done first.
  const hulls = new Map<string, Hull>();
  for (const name of names) {
    const hull = results.get(name);
    if (hull !== undefined) hulls.set(name, hull);
  }
  return { hulls, nebula, grid };
}

/** Packs with a worker of `packWorker.ts`, one hull at a time. */
function packer(worker: Worker) {
  let pending: { resolve: (response: PackResponse) => void; reject: (error: unknown) => void } | undefined;
  let failure: unknown;
  const fail = (error: unknown) => {
    failure = error;
    pending?.reject(error);
  };
  worker.on("message", (response: PackResponse) => pending?.resolve(response));
  worker.on("error", fail);
  worker.on("exit", (code) => fail(new Error(`The worker stopped, with exit code ${code}`)));
  return (request: PackRequest) =>
    new Promise<PackResponse>((resolve, reject) => {
      if (failure !== undefined) return reject(failure);
      pending = { resolve, reject };
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a thread, not a window
      worker.postMessage(request);
    });
}

/** Writes a file to `dir`, named after a hash of its content; returns its name. */
export async function saveFile(dir: string, content: Buffer, extension: string): Promise<string> {
  const name = `${createHash("sha256").update(content).digest("hex").slice(0, 16)}.${extension}`;
  await writeFile(join(dir, name), content);
  return name;
}
