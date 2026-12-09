import { execFile } from "node:child_process";
import { access, readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import { writeAtomic } from "./atomic.ts";
import { get } from "./fetch.ts";

const STATIC_DATA = "https://developers.eveonline.com/static-data";

export type Server = "tranquility" | "singularity";
/**
 * Ships, deployables like mobile depots, and structures like Upwell citadels; EVE shows them as a hologram while fitting
 * them. The same as the hulls the dogma engine takes.
 */
const CATEGORIES = [6, 22, 65];
/** Cargo containers, secure containers, audit log containers and freight containers; the dogma engine takes them too. */
const CONTAINER_GROUPS = [12, 340, 448, 649];

/** The build number of the SDE currently on a server; the client shares it. */
export async function latestBuild(server: Server): Promise<number> {
  const latest = `${STATIC_DATA}/${server}/latest.jsonl`;
  for (const line of (await get(latest)).toString().split("\n")) {
    if (line.trim() === "") continue;
    const record = JSON.parse(line) as { _key: string; buildNumber: number };
    if (record._key === "sde") return record.buildNumber;
  }
  throw new Error(`${latest}: no record with key 'sde'`);
}

const fileName = (build: number) => `eve-online-static-data-${build}-jsonl.zip`;

/** Those of Singularity are kept apart, so they are not taken for the newest of Tranquility. */
const serverDir = (dir: string, server: Server) => (server === "tranquility" ? dir : join(dir, server));

/** Fetches the SDE of a build into `dir`, unless it is there already, and returns its path. */
export async function downloadSde(dir: string, server: Server, build: number): Promise<string> {
  const file = join(serverDir(dir, server), fileName(build));
  try {
    await access(file);
  } catch {
    // It is about 100 MB.
    await writeAtomic(file, await get(`${STATIC_DATA}/${server}/${fileName(build)}`, 30 * 60_000));
  }
  return file;
}

/** The build number of the newest SDE in `dir`, or undefined when there is none. */
export async function localBuild(dir: string, server: Server): Promise<number | undefined> {
  const builds = (await readdir(serverDir(dir, server)).catch(() => []))
    .map((name) => /^eve-online-static-data-(\d+)-jsonl\.zip$/.exec(name)?.[1])
    .filter((build) => build !== undefined)
    .map(Number);
  return builds.length === 0 ? undefined : Math.max(...builds);
}

export interface Tables {
  types: Map<number, { groupID: number; graphicID?: number; published: boolean }>;
  groups: Map<number, { categoryID: number }>;
  graphics: Map<number, { sofHullName?: string }>;
}

/** Reads the tables of the SDE this pipeline uses. */
export async function readTables(zip: string): Promise<Tables> {
  const read = async <Row>(name: string) => {
    const { stdout } = await promisify(execFile)("unzip", ["-p", zip, name], { maxBuffer: 2 ** 30 });
    const rows = stdout
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as Row & { _key: number });
    return new Map(rows.map((row) => [row._key, row]));
  };
  const [types, groups, graphics] = await Promise.all([
    read<Tables["types"] extends Map<number, infer Row> ? Row : never>("types.jsonl"),
    read<{ categoryID: number }>("groups.jsonl"),
    read<{ sofHullName?: string }>("graphics.jsonl"),
  ]);
  return { types, groups, graphics };
}

/** The hull of every published ship, deployable, container and structure, by type ID. */
export function typeHulls({ types, groups, graphics }: Tables): Map<number, string> {
  const hulls = new Map<number, string>();
  for (const [id, { groupID, graphicID, published }] of types) {
    const hull = graphics.get(graphicID ?? 0)?.sofHullName;
    const category = groups.get(groupID)?.categoryID;
    const isHull = CONTAINER_GROUPS.includes(groupID) || (category !== undefined && CATEGORIES.includes(category));
    if (published && isHull && hull !== undefined) {
      hulls.set(id, hull);
    }
  }
  return hulls;
}
