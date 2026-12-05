import { createHash } from "node:crypto";
import { glob, readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";

import { chromium } from "playwright";
import sharp from "sharp";
import { createServer } from "vite";

import { writeAtomic } from "./atomic.ts";
import { saveFile, type Converted } from "./convert.ts";

/** In pixels; large enough for the fitting wheel at its largest. */
export const SCREENSHOT_SIZE = 1024;
const QUALITY = 85;

export interface Job {
  /** Any ship of the hull. */
  typeId: number;
  name: string;
}

/**
 * Takes a picture of each hull as the viewer shows it at rest, with the preview's screenshot page in Chromium, drawn
 * on the CPU. Needs a build of `dir` with an index.
 */
export async function takeScreenshots(
  dir: string,
  jobs: Job[],
  done: (job: Job, result: Buffer | Error) => Promise<void>,
): Promise<void> {
  const server = await createServer({
    configFile: "preview/vite.config.ts",
    publicDir: resolve(dir),
    logLevel: "warn",
    server: { port: 0, strictPort: false },
  });
  await server.listen();
  const browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const url = server.resolvedUrls!.local[0]!;
    const context = await browser.newContext({
      viewport: { width: SCREENSHOT_SIZE, height: SCREENSHOT_SIZE },
      deviceScaleFactor: 1,
    });

    const queue = [...jobs];
    const work = async () => {
      const page = await context.newPage();
      for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
        try {
          await page.goto(`${url}screenshot.html?type=${job.typeId}&size=${SCREENSHOT_SIZE}`);
          await page.waitForSelector("body[data-ready], body[data-error]", { state: "attached", timeout: 60_000 });
          const error = await page.locator("body").getAttribute("data-error");
          if (error !== null) throw new Error(error);
          const png = await page.locator("canvas").screenshot();
          await done(job, await sharp(png).webp({ quality: QUALITY, effort: 6 }).toBuffer());
        } catch (error) {
          await done(job, error instanceof Error ? error : new Error(String(error)));
        }
      }
      await page.close();
    };
    // Each page draws on a CPU of its own.
    await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, work));
  } finally {
    await browser.close();
    await server.close();
  }
}

/** What the screenshots look like depends on; when any of these change, they are taken again. */
async function viewerHash(): Promise<string> {
  const hash = createHash("sha256");
  const { version } = JSON.parse(await readFile("node_modules/playwright/package.json", "utf8")) as { version: string };
  hash.update(`${SCREENSHOT_SIZE} ${QUALITY} ${version}\n`);
  const files: string[] = [];
  for await (const file of glob(["src/**/*.ts", "preview/screenshot.*"])) files.push(file);
  files.sort();
  for (const file of files) hash.update(`${file}\n`).update(await readFile(file));
  return hash.digest("hex");
}

/**
 * Adds a screenshot to each hull of `converted`, in `dir`. They are kept in `cache`, by the files of the hull and
 * the viewer, so only those of hulls or a viewer that changed are taken again.
 */
export async function addScreenshots(
  converted: Converted,
  ships: Map<number, string>,
  dir: string,
  cache: string,
  progress: (name: string, error?: unknown) => void,
): Promise<void> {
  const viewer = await viewerHash();
  const keys = new Map<string, string>();
  for (const [name, { mesh, normalMaps }] of converted.hulls) {
    const files = [mesh, ...normalMaps, ...converted.nebula, converted.grid];
    keys.set(
      name,
      createHash("sha256")
        .update(`${viewer} ${files.join(" ")}`)
        .digest("hex")
        .slice(0, 16),
    );
  }
  const cached = (name: string) => join(cache, "screenshots", `${keys.get(name)}.webp`);
  const use = async (name: string, content: Buffer) => {
    converted.hulls.get(name)!.screenshot = await saveFile(join(dir, "hologram"), content, "webp");
    progress(name);
  };

  const jobs: Job[] = [];
  const typeIds = new Map([...ships].map(([typeId, hull]) => [hull, typeId]));
  for (const name of converted.hulls.keys()) {
    try {
      await use(name, await readFile(cached(name)));
    } catch {
      jobs.push({ name, typeId: typeIds.get(name)! });
    }
  }
  await takeScreenshots(dir, jobs, async ({ name }, result) => {
    if (result instanceof Error) return progress(name, result);
    await writeAtomic(cached(name), result);
    await use(name, result);
  });
}
