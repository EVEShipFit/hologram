/** The command line of the pipeline; run `node pipeline/main.ts` for its usage. */

import { readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { readHull } from "./black.ts";
import { convert } from "./convert.ts";
import { writeIndex } from "./index.ts";
import { readMesh } from "./mesh.ts";
import { loadIndex, openResources } from "./resources.ts";
import { addScreenshots } from "./screenshots.ts";
import { downloadSde, latestBuild, localBuild, readTables, typeHulls, type Server } from "./sde.ts";

const USAGE = `Usage: node pipeline/main.ts [options] <command>

Commands:
  download   fetch the latest SDE into sde/, and the client's resource index into cache/
  types      list the hull of every ship and structure
  hulls      read the mesh of every hull, and tell its size
  build      convert the hulls, and what is behind them, to dist/hologram/, with an index in dist/hologram.dat;
             then take a screenshot of each hull, unless --no-screenshots
  compare    tell whether the build in dist/ differs from the one in a directory; "compare <dir>"

Options:
  --build <number>   the SDE and client build to use; defaults to the newest SDE in sde/, or else the latest
  --cache-dir <dir>  where the resource index and the client's files are kept (default: cache)
  --out-dir <dir>    where build writes to (default: dist)
  --sde-dir <dir>    where the SDE is kept (default: sde)
  --server <name>    the server the SDE is from: tranquility or singularity (default: tranquility); those of
                     Singularity are kept in sde/singularity/
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  allowNegative: true,
  options: {
    build: { type: "string" },
    "cache-dir": { type: "string", default: "cache" },
    "out-dir": { type: "string", default: "dist" },
    screenshots: { type: "boolean", default: true },
    "sde-dir": { type: "string", default: "sde" },
    server: { type: "string", default: "tranquility" },
  },
});
const cacheDir = values["cache-dir"];
const sdeDir = values["sde-dir"];
const outDir = values["out-dir"];
if (values.server !== "tranquility" && values.server !== "singularity") {
  throw new Error(`--server takes tranquility or singularity, not ${values.server}`);
}
const server: Server = values.server;

async function pickBuild(latest: boolean): Promise<number> {
  if (values.build !== undefined) {
    if (!/^\d+$/.test(values.build)) throw new Error(`--build takes a number, not ${values.build}`);
    return Number(values.build);
  }
  if (!latest) {
    const local = await localBuild(sdeDir, server);
    if (local !== undefined) return local;
  }
  return latestBuild(server);
}

switch (positionals[0]) {
  case "download": {
    const build = await pickBuild(true);
    await downloadSde(sdeDir, server, build);
    const index = await loadIndex(cacheDir, build);
    console.log(`Build ${build}: ${index.size} files in the client`);
    break;
  }
  case "types": {
    const build = await pickBuild(false);
    const hulls = typeHulls(await readTables(await downloadSde(sdeDir, server, build)));
    for (const [typeId, hull] of hulls) console.log(`${typeId}\t${hull}`);
    console.log(`Build ${build}: ${hulls.size} ships and structures, ${new Set(hulls.values()).size} hulls`);
    break;
  }
  case "hulls": {
    const build = await pickBuild(false);
    const hulls = typeHulls(await readTables(await downloadSde(sdeDir, server, build)));
    const open = openResources(cacheDir, await loadIndex(cacheDir, build));
    const names = [...new Set(hulls.values())];
    const width = String(names.length).length;
    let failed = 0;
    for (const [i, name] of names.entries()) {
      const progress = `[${String(i + 1).padStart(width)}/${names.length}]`;
      try {
        const hull = readHull(await open(`res:/dx9/model/spaceobjectfactory/hulls/${name}.black`));
        const mesh = readMesh(await open(hull.geometryResFilePath), hull);
        const triangles = [...mesh.parts.values()].reduce((sum, part) => sum + part.length, 0);
        console.log(
          `${progress} ${name}\t${mesh.vertices.length} vertices\t${triangles} triangles\t${mesh.parts.size} parts`,
        );
      } catch (error) {
        console.error(`${progress} ${name}:`, error);
        failed++;
      }
    }
    if (failed > 0) {
      console.error(`${failed} hulls could not be read`);
      process.exitCode = 1;
    }
    break;
  }
  case "build": {
    const build = await pickBuild(false);
    const types = typeHulls(await readTables(await downloadSde(sdeDir, server, build)));
    const open = openResources(cacheDir, await loadIndex(cacheDir, build));
    const names = [...new Set(types.values())];
    const width = String(names.length).length;
    let done = 0;
    let failed = 0;
    let failedScreenshots = 0;

    const dir = join(outDir, "hologram");
    await rm(outDir, { recursive: true, force: true });
    const converted = await convert(open, names, dir, (name, error) => {
      const progress = `[${String(++done).padStart(width)}/${names.length}] convert`;
      if (error === undefined) {
        console.log(`${progress} ${name}`);
      } else {
        console.error(`${progress} ${name}:`, error);
        failed++;
      }
    });

    await writeFile(join(outDir, "hologram.dat"), writeIndex(converted, types));

    if (values.screenshots) {
      // The viewer takes them from the build so far.
      const hulls = converted.hulls.size;
      done = 0;
      await addScreenshots(converted, types, outDir, cacheDir, (name, error, fromCache) => {
        const progress = `[${String(++done).padStart(width)}/${hulls}] screenshot`;
        if (error === undefined) {
          console.log(`${progress} ${name}${fromCache ? " (cached)" : ""}`);
        } else {
          console.error(`${progress} ${name}:`, error);
          failedScreenshots++;
        }
      });
      await writeFile(join(outDir, "hologram.dat"), writeIndex(converted, types));
    }

    const files = await readdir(dir);
    const sizes = await Promise.all(files.map(async (name) => (await stat(join(dir, name))).size));
    const total = sizes.reduce((sum, size) => sum + size, 0);
    console.log(`Build ${build}: ${converted.hulls.size} hulls, ${files.length} files, ${(total / 1e6).toFixed(1)} MB`);
    if (failed > 0) {
      console.error(`${failed} hulls could not be converted`);
      process.exitCode = 1;
    }
    if (failedScreenshots > 0) {
      console.error(`${failedScreenshots} hulls have no screenshot`);
      process.exitCode = 1;
    }
    break;
  }
  case "compare": {
    const previous = positionals[1];
    if (previous === undefined) throw new Error("compare needs the directory of an earlier build");
    // Files are named after a hash of their content, so a changed file changes hologram.dat too.
    const [before, now] = await Promise.all([
      readFile(join(previous, "hologram.dat")),
      readFile(join(outDir, "hologram.dat")),
    ]);
    console.log(before.equals(now) ? "unchanged" : "changed");
    break;
  }
  default:
    console.error(USAGE);
    process.exitCode = 2;
}
