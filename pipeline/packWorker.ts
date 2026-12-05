/** Reads and packs hulls for `convert.ts`, on a thread of its own. */

import { parentPort } from "node:worker_threads";

import type { HullData } from "./black.ts";
import { readMesh } from "./mesh.ts";
import { packHull } from "./pack.ts";

export interface PackRequest {
  geometry: Uint8Array;
  hull: HullData;
}

export type PackResponse = { bytes: Uint8Array; normalMaps: string[] } | { error: unknown };

parentPort!.on("message", ({ geometry, hull }: PackRequest) => {
  let response: PackResponse;
  try {
    const file = Buffer.from(geometry.buffer, geometry.byteOffset, geometry.byteLength);
    response = packHull(readMesh(file, hull));
  } catch (error) {
    response = { error };
  }
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a thread, not a window
  parentPort!.postMessage(response);
});
