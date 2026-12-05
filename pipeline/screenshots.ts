import { createHash } from "node:crypto";
import { glob, readdir, readFile, rm } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";

import { chromium, type BrowserContext, type Page } from "playwright";
import sharp from "sharp";
import { createServer } from "vite";

import { writeAtomic } from "./atomic.ts";
import { saveFile, type Converted } from "./convert.ts";

/** In pixels; large enough for the fitting wheel at its largest. */
export const SCREENSHOT_SIZE = 1024;
const WEBP = { quality: 75, effort: 6 };
/** Draws with lavapipe, Mesa's Vulkan on the CPU: about twice as fast as SwiftShader, which Chromium comes with. */
const CHROMIUM_ARGS = ["--use-angle=vulkan", "--use-vulkan=native", "--ignore-gpu-blocklist"];

/** What `preview/screenshot.ts` adds to its window. */
interface ScreenshotPage {
  take(typeId: number): Promise<string>;
}

export interface Job {
  /** Any ship or structure of the hull. */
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
  try {
    await server.listen();
    const url = server.resolvedUrls!.local[0]!;
    const browser = await chromium.launch({ args: CHROMIUM_ARGS });
    try {
      const context = await browser.newContext({
        viewport: { width: SCREENSHOT_SIZE, height: SCREENSHOT_SIZE },
        deviceScaleFactor: 1,
      });
      // Without lavapipe, Chromium falls back to another renderer, which draws a bit differently.
      const renderer = await rendererOf(context);
      if (!renderer.includes("llvmpipe")) {
        throw new Error(`Screenshots are drawn with lavapipe, from mesa-vulkan-drivers; Chromium has ${renderer}`);
      }
      const open = async () => {
        const page = await context.newPage();
        await page.goto(`${url}screenshot.html?size=${SCREENSHOT_SIZE}`);
        await page.waitForSelector("body[data-ready], body[data-error]", { state: "attached", timeout: 60_000 });
        const error = await page.locator("body").getAttribute("data-error");
        if (error !== null) throw new Error(error);
        return page;
      };
      const take = async (page: Page, { typeId }: Job) => {
        // Straight from WebGL; a screenshot of the page has the same pixels, but takes longer.
        const base64 = await page.evaluate((id) => (window as unknown as ScreenshotPage).take(id), typeId);
        return sharp(Buffer.from(base64, "base64"), {
          raw: { width: SCREENSHOT_SIZE, height: SCREENSHOT_SIZE, channels: 4 },
        })
          .flip()
          .removeAlpha()
          .webp(WEBP)
          .toBuffer();
      };

      const queue = [...jobs];
      const work = async () => {
        // A page takes one screenshot after another; after a failure, the next is taken on a new page.
        let page: Page | undefined;
        for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
          let result: Buffer | Error;
          try {
            page ??= await open();
            result = await take(page, job);
          } catch (error) {
            result = error instanceof Error ? error : new Error(String(error));
            await page?.close();
            page = undefined;
          }
          await done(job, result);
        }
        await page?.close();
      };
      // Lavapipe draws on all CPUs, but between draws a page waits on other work; one per CPU keeps them busy.
      await Promise.allSettled(Array.from({ length: availableParallelism() }, work));
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

/** The name of the renderer of WebGL in a browser. */
async function rendererOf(context: BrowserContext): Promise<string> {
  const page = await context.newPage();
  try {
    return await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "no WebGL 2";
    });
  } finally {
    await page.close();
  }
}

async function version(name: string): Promise<string> {
  return (JSON.parse(await readFile(`node_modules/${name}/package.json`, "utf8")) as { version: string }).version;
}

/** What the screenshots look like depends on; when any of these change, they are taken again. */
async function viewerHash(): Promise<string> {
  const hash = createHash("sha256");
  hash.update(`playwright ${await version("playwright")} sharp ${await version("sharp")}\n`);
  const files: string[] = [];
  // This file holds how they are taken: the size, Chromium's flags and the quality.
  for await (const file of glob(["src/**/*.ts", "preview/screenshot.*", "pipeline/screenshots.ts"])) files.push(file);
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
  types: Map<number, string>,
  dir: string,
  cache: string,
  progress: (name: string, error?: unknown, fromCache?: boolean) => void,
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
  const use = async (name: string, content: Buffer, fromCache: boolean) => {
    converted.hulls.get(name)!.screenshot = await saveFile(join(dir, "hologram"), content, "webp");
    progress(name, undefined, fromCache);
  };

  const jobs: Job[] = [];
  const typeIds = new Map([...types].map(([typeId, hull]) => [hull, typeId]));
  for (const name of converted.hulls.keys()) {
    try {
      await use(name, await readFile(cached(name)), true);
    } catch {
      jobs.push({ name, typeId: typeIds.get(name)! });
    }
  }
  if (jobs.length > 0) {
    await takeScreenshots(dir, jobs, async ({ name }, result) => {
      if (result instanceof Error) return progress(name, result);
      await writeAtomic(cached(name), result);
      await use(name, result, false);
    });
  }

  // Those of hulls or a viewer of before are not needed anymore.
  const used = new Set([...keys.values()].map((key) => `${key}.webp`));
  for (const file of await readdir(join(cache, "screenshots")).catch(() => [])) {
    if (!used.has(file)) await rm(join(cache, "screenshots", file), { force: true });
  }
}
