import sharp from "sharp";

import { decodeBlock } from "./bc6h.ts";

const NEBULA_SIZE = 1024;
/** The nebula is out of focus; larger faces do not show. */
const FACE_SIZE = 384;
const GRID_SIZE = 32;
const SHOULDER = 4.5;

/** Converts `fitting_cube.dds` to the six faces of its cube. */
export function convertNebula(dds: Buffer): Promise<Buffer[]> {
  return Promise.all(Array.from({ length: 6 }, (_, face) => convertFace(dds.subarray(148 + face * NEBULA_SIZE ** 2))));
}

function convertFace(blocks: Buffer): Promise<Buffer> {
  const pixels = Buffer.alloc(NEBULA_SIZE ** 2 * 3);
  // A block has half floats, so few lights come up again and again.
  const exposed = new Map<number, number>();
  const expose = (light: number) => {
    let value = exposed.get(light);
    if (value === undefined) {
      value = exposeLight(light);
      exposed.set(light, value);
    }
    return value;
  };
  let offset = 0;
  for (let y = 0; y < NEBULA_SIZE; y += 4) {
    for (let x = 0; x < NEBULA_SIZE; x += 4, offset += 16) {
      decodeBlock(blocks.subarray(offset, offset + 16)).forEach((pixel, i) => {
        pixel.forEach((light, channel) => {
          pixels[((y + (i >> 2)) * NEBULA_SIZE + x + (i % 4)) * 3 + channel] = expose(light);
        });
      });
    }
  }
  return sharp(pixels, { raw: { width: NEBULA_SIZE, height: NEBULA_SIZE, channels: 3 } })
    .resize(FACE_SIZE)
    .webp({ quality: 80, effort: 6 })
    .toBuffer();
}

/** To sRGB, with the soft shoulder of `src/shaders.ts`; as bright as measured on screenshots of EVE, so details might differ. */
function exposeLight(light: number) {
  const exposed = 1.5 * light;
  const srgb = exposed < 0.0031308 ? exposed * 12.92 : 1.055 * exposed ** (1 / 2.4) - 0.055;
  return Math.round(255 * (1 - Math.exp(-(srgb ** SHOULDER))) ** (1 / SHOULDER));
}

/** Converts `grid.dds`, at the half size that EVE shows: a byte of light and a byte of opacity for each pixel. */
export async function convertGrid(dds: Buffer): Promise<Buffer> {
  const offset = 128 + (GRID_SIZE * 2) ** 2 * 2;
  const pixels = Buffer.from(Array.from({ length: GRID_SIZE ** 2 }, (_, i) => dds[offset + i * 2]!));
  return sharp(pixels, { raw: { width: GRID_SIZE, height: GRID_SIZE, channels: 1 } })
    .webp({ lossless: true })
    .toBuffer();
}
