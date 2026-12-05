import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { writeAtomic } from "./atomic.ts";
import { get } from "./fetch.ts";

const BINARIES = "https://binaries.eveonline.com";
const RESOURCES = "https://resources.eveonline.com";

export interface Entry {
  /** Where the file is on EVE's CDN. */
  path: string;
  md5: string;
}

/** The client's files, keyed on their lowercased resource path, like `res:/ui/texture/icons/bpo.png`. */
export type Index = Map<string, Entry>;

/** Reads lines of `<resource>,<cdn path>,<md5>,<size>,<compressed size>`. */
export function parseIndex(text: string): Index {
  const index: Index = new Map();
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const [resource, path, md5] = line.trim().split(",");
    if (path === undefined || md5 === undefined)
      throw new Error(`Resource index: malformed line ${JSON.stringify(line)}`);
    index.set(resource!.toLowerCase(), { path, md5 });
  }
  return index;
}

/** The index of all files of a client build; it is kept in `cache`, so it is only fetched once per build. */
export async function loadIndex(cache: string, build: number): Promise<Index> {
  const file = join(cache, `resfileindex-${build}.txt`);
  try {
    return parseIndex(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  // The index of all resources is one of the files in the client's manifest.
  const manifest = (await get(`${BINARIES}/eveonline_${build}.txt`)).toString();
  const entry = manifest.split("\n").find((line) => line.startsWith("app:/resfileindex.txt,"));
  if (entry === undefined) throw new Error(`Client build ${build} lists no resource index`);
  const text = (await get(`${BINARIES}/${entry.split(",")[1]}`)).toString();
  const index = parseIndex(text);
  await writeAtomic(file, text);
  return index;
}

/** Opens files of the client; they are kept in `cache`, under a name that changes with their content. */
export function openResources(cache: string, index: Index) {
  return async (resource: string): Promise<Buffer> => {
    const entry = index.get(resource.toLowerCase());
    if (entry === undefined) throw new Error(`${resource}: not in the resource index`);

    const file = join(cache, "res", entry.path);
    try {
      return await readFile(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }

    const bytes = await get(`${RESOURCES}/${entry.path}`);
    if (createHash("md5").update(bytes).digest("hex") !== entry.md5) throw new Error(`${resource}: checksum mismatch`);
    await writeAtomic(file, bytes);
    return bytes;
  };
}

export type Open = ReturnType<typeof openResources>;
