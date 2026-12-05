import { gzipSync } from "node:zlib";

import { NORMAL_STEPS, POSITION_STEPS, UV_STEPS, VERTEX_COLUMNS, type HullHeader } from "../src/hull.ts";
import type { Mesh } from "./mesh.ts";

/** A few hulls have some far beyond this, on parts too small to see. */
const MAX_UV = 15;

export interface PackedHull {
  bytes: Buffer;
  /** The resource path of the normal map of each part, in the order of the parts. */
  normalMaps: string[];
}

/** Packs a hull so that it compresses well; `src/hull.ts` unpacks it. */
export function packHull({ centre, size, vertices, parts }: Mesh): PackedHull {
  const axes = [0, 1, 2].map((axis) => vertices.map(({ position }) => position[axis]!));
  const origin = axes.map((values) => values.reduce((a, b) => Math.min(a, b)));
  const end = axes.map((values) => values.reduce((a, b) => Math.max(a, b)));
  const step = Math.max(...end.map((value, i) => value - origin[i]!)) / POSITION_STEPS;

  const rounded = vertices.map(({ position, normal, uv }) => ({
    position: position.map((value, i) => Math.round((value - origin[i]!) / step)),
    rest: [...fold(normal), ...uv.map((value) => Math.round(Math.max(-MAX_UV, Math.min(MAX_UV, value)) * UV_STEPS))],
  }));
  // Vertices that round to the same are one. Positions have 12 bits an axis; normals 6 bits a column, and texture
  // coordinates 15 bits.
  const positionIds = identify(rounded.map(({ position: [x, y, z] }) => (x! * 8192 + y!) * 8192 + z!));
  const restIds = identify(
    rounded.map(({ rest: [column, row, u, v] }) => ((column! * 64 + row!) * 32768 + u! + 16384) * 32768 + v! + 16384),
  );
  const restCount = restIds.reduce((a, b) => Math.max(a, b), 0) + 1;
  const vertexIds = identify(Array.from(positionIds, (id, i) => id * restCount + restIds[i]!));

  const corners: number[] = [];
  const packedParts: HullHeader["parts"] = [];
  const normalMaps: string[] = [];
  for (const [normalMap, all] of parts) {
    const triangles = all.filter(([a, b, c]) => {
      const [first, second, third] = [positionIds[a!]!, positionIds[b!]!, positionIds[c!]!];
      return first !== second && second !== third && first !== third;
    });
    if (triangles.length === 0) continue;
    // Not pushed with a spread: the largest hulls have more corners than a call takes arguments.
    for (const triangle of alongSurface(triangles, vertexIds)) corners.push(...triangle);
    packedParts.push({ triangles: triangles.length });
    normalMaps.push(normalMap);
  }

  const vertex = number(corners.map((i) => vertexIds[i]!));
  const newVertices = vertex.first.map((i) => corners[i]!);
  const position = number(newVertices.map((i) => positionIds[i]!));
  const newPositions = position.first.map((i) => newVertices[i]!);

  const header: HullHeader = {
    centre,
    size,
    radius: newPositions
      .map((i) => Math.hypot(...vertices[i]!.position.map((value, axis) => value - centre[axis]!)))
      .reduce((a, b) => Math.max(a, b)),
    origin,
    step,
    positions: newPositions.length,
    vertices: newVertices.length,
    parts: packedParts,
  };
  const values = [
    ...vertex.back,
    ...position.back,
    ...origin.flatMap((_, axis) => differences(newPositions.map((i) => rounded[i]!.position[axis]!))),
    ...Array.from({ length: VERTEX_COLUMNS }, (_, column) =>
      differences(newVertices.map((i) => rounded[i]!.rest[column]!)),
    ).flat(),
  ];
  if (values.some((value) => value > 0xffff)) throw new Error("A value needs more than two bytes");

  const json = Buffer.from(JSON.stringify(header));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(json.length);
  const low = Buffer.from(values.map((value) => value & 255));
  const high = Buffer.from(values.map((value) => value >> 8));
  return { bytes: gzipSync(Buffer.concat([length, json, low, high]), { level: 9 }), normalMaps };
}

/** Orders triangles so that most share an edge with the one before; `ids` tells which vertices are the same. */
function alongSurface(triangles: number[][], ids: Int32Array): number[][] {
  // A part can have the same triangle twice; it is ordered once.
  const known = new Map<number[], number>();
  const unique: number[][] = [];
  const numbered = triangles.map((triangle) => {
    let id = known.get(triangle);
    if (id === undefined) {
      id = unique.length;
      known.set(triangle, id);
      unique.push(triangle);
    }
    return id;
  });

  const edge = (triangle: number[], i: number) => {
    const a = ids[triangle[i]!]!;
    const b = ids[triangle[(i + 1) % 3]!]!;
    return a < b ? a * ids.length + b : b * ids.length + a;
  };
  const byEdge = new Map<number, number[]>();
  triangles.forEach((triangle, i) => {
    for (let corner = 0; corner < 3; corner++) {
      const key = edge(triangle, corner);
      const list = byEdge.get(key);
      if (list === undefined) byEdge.set(key, [numbered[i]!]);
      else list.push(numbered[i]!);
    }
  });

  const ordered: number[][] = [];
  const done = new Uint8Array(unique.length);
  for (const start of numbered) {
    const stack = [start];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (done[id]) continue;
      done[id] = 1;
      const triangle = unique[id]!;
      ordered.push(triangle);
      for (let corner = 0; corner < 3; corner++) {
        for (const other of byEdge.get(edge(triangle, corner))!) stack.push(other);
      }
    }
  }
  return ordered;
}

/** Numbers the keys as they first appear; the same keys get the same id. */
function identify(keys: number[]): Int32Array {
  const ids = new Map<number, number>();
  return Int32Array.from(keys, (key) => {
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
    }
    return id;
  });
}

/** Numbers the ids as they appear: how many numbers back each is, or 0 when it is new, and where the new ones are. */
function number(ids: number[]): { back: number[]; first: number[] } {
  const numbers = new Map<number, number>();
  const first: number[] = [];
  const back = ids.map((id, i) => {
    const known = numbers.get(id);
    if (known !== undefined) return numbers.size - known;
    numbers.set(id, numbers.size);
    first.push(i);
    return 0;
  });
  return { back, first };
}

/** The difference of each value with the one before, with its sign in the lowest bit. */
function differences(values: number[]): number[] {
  return values.map((value, i) => {
    const difference = value - (values[i - 1] ?? 0);
    return difference < 0 ? -2 * difference - 1 : 2 * difference;
  });
}

/** Where a direction is on an unfolded octahedron. */
function fold(normal: number[]): number[] {
  const length = normal.reduce((sum, value) => sum + Math.abs(value), 0) || 1;
  const [x, y, z] = normal.map((value) => value / length) as [number, number, number];
  const [column, row] = z >= 0 ? [x, y] : [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
  return [column, row].map((value) => Math.round(((value + 1) / 2) * NORMAL_STEPS));
}
