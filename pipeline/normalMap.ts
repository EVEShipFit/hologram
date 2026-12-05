import sharp from "sharp";

const MAX_SIZE = 512;
const DX10_BC5 = 83;

/** Converts a normal map to WebP, with x in red and y in green. */
export async function convertNormalMap(dds: Buffer): Promise<Buffer> {
  let height = dds.readUInt32LE(12);
  let width = dds.readUInt32LE(16);
  let smaller = dds.readUInt32LE(28) - 1;
  const format = dds.toString("latin1", 84, 88);
  const dx10 = format === "DX10";
  if (format !== "ATI2" && !(dx10 && dds.readUInt32LE(128) === DX10_BC5)) {
    // Only the one for flat surfaces has another format.
    return sharp({ create: { width: 1, height: 1, channels: 3, background: "#7f7fff" } })
      .webp()
      .toBuffer();
  }

  // The file also has the map at half the size, at a quarter, and so on.
  let offset = dx10 ? 148 : 128;
  for (; Math.max(width, height) > MAX_SIZE && smaller > 0; smaller--) {
    offset += width * height;
    width /= 2;
    height /= 2;
  }

  const pixels = Buffer.alloc(width * height * 3, 255);
  const palette = new Uint8Array(8);
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      for (let channel = 0; channel < 2; channel++, offset += 8) {
        blockPalette(dds[offset]!, dds[offset + 1]!, palette);
        // 3 bits a pixel: those of the first 8 pixels in one number, those of the last 8 in another.
        const first = dds[offset + 2]! | (dds[offset + 3]! << 8) | (dds[offset + 4]! << 16);
        const last = dds[offset + 5]! | (dds[offset + 6]! << 8) | (dds[offset + 7]! << 16);
        for (let i = 0; i < 16; i++) {
          const index = i < 8 ? (first >> (3 * i)) & 7 : (last >> (3 * (i - 8))) & 7;
          pixels[((y + (i >> 2)) * width + x + (i & 3)) * 3 + channel] = palette[index]!;
        }
      }
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .webp({ quality: 75, effort: 6 })
    .toBuffer();
}

/**
 * The values a block of a channel mixes from its two, `a` and `b`; each of its 4 by 4 pixels has 3 bits of which it is.
 * A mix is rounded down, as storing it in bytes does.
 */
function blockPalette(a: number, b: number, palette: Uint8Array) {
  palette[0] = a;
  palette[1] = b;
  const steps = a > b ? 7 : 5;
  for (let i = 0; i < steps - 1; i++) palette[2 + i] = ((steps - 1 - i) * a + (i + 1) * b) / steps;
  if (steps === 5) {
    palette[6] = 0;
    palette[7] = 255;
  }
}
