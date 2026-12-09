import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { defineConfig, type Plugin } from "vite";

import { localBuild } from "../pipeline/sde.ts";

/** Serves the name of every type at /names.json, from the SDE in sde/. */
function names(): Plugin {
  return {
    name: "names",
    configureServer(server) {
      server.middlewares.use("/names.json", (_, res, next) => {
        void (async () => {
          const build = await localBuild("sde", "tranquility");
          if (build === undefined) {
            res.statusCode = 404;
            res.end();
            return;
          }
          const { stdout } = await promisify(execFile)(
            "unzip",
            ["-p", `sde/eve-online-static-data-${build}-jsonl.zip`, "types.jsonl"],
            { maxBuffer: 2 ** 30 },
          );
          const types = stdout
            .split("\n")
            .filter((line) => line.trim() !== "")
            .map((line) => JSON.parse(line) as { _key: number; name?: { en?: string } });
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(Object.fromEntries(types.map(({ _key, name }) => [_key, name?.en]))));
        })().catch(next);
      });
    },
  };
}

/** A page to look at the ships, structures, deployables and containers of a build in dist/. */
export default defineConfig({
  root: "preview",
  publicDir: "../dist",
  plugins: [names()],
});
