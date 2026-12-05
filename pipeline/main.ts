/** The command line of the pipeline; run `node pipeline/main.ts` for its usage. */

import { parseArgs } from "node:util";

import { loadIndex } from "./resources.ts";
import { downloadSde, latestBuild, localBuild, readTables, shipHulls } from "./sde.ts";

const USAGE = `Usage: node pipeline/main.ts [options] <command>

Commands:
  download   fetch the latest SDE into sde/, and the client's resource index into cache/
  ships      list the hull of every ship

Options:
  --build <number>   the SDE and client build to use; defaults to the newest SDE in sde/, or else the latest
  --cache-dir <dir>  where the resource index and the client's files are kept (default: cache)
  --sde-dir <dir>    where the SDE is kept (default: sde)
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    build: { type: "string" },
    "cache-dir": { type: "string", default: "cache" },
    "sde-dir": { type: "string", default: "sde" },
  },
});
const cacheDir = values["cache-dir"];
const sdeDir = values["sde-dir"];

async function pickBuild(latest: boolean): Promise<number> {
  if (values.build !== undefined) {
    if (!/^\d+$/.test(values.build)) throw new Error(`--build takes a number, not ${values.build}`);
    return Number(values.build);
  }
  if (!latest) {
    const local = await localBuild(sdeDir);
    if (local !== undefined) return local;
  }
  return latestBuild();
}

switch (positionals[0]) {
  case "download": {
    const build = await pickBuild(true);
    await downloadSde(sdeDir, build);
    const index = await loadIndex(cacheDir, build);
    console.log(`Build ${build}: ${index.size} files in the client`);
    break;
  }
  case "ships": {
    const build = await pickBuild(false);
    const hulls = shipHulls(await readTables(await downloadSde(sdeDir, build)));
    for (const [typeId, hull] of hulls) console.log(`${typeId}\t${hull}`);
    console.log(`Build ${build}: ${hulls.size} ships, ${new Set(hulls.values()).size} hulls`);
    break;
  }
  default:
    console.error(USAGE);
    process.exitCode = 2;
}
