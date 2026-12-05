import type { HullData } from "./black.ts";
import { readGr2, type Struct } from "./gr2.ts";

export interface Mesh {
  centre: number[];
  size: number;
  vertices: { position: number[]; normal: number[]; uv: number[] }[];
  /** The triangles, as the indices of their vertices, by the resource path of their normal map. */
  parts: Map<string, number[][]>;
}

const MAX_TRIANGLES = 40_000;

/** The parts of a hull, with the path of their normal map. */
export function readAreas(hull: HullData) {
  return [...(hull.opaqueAreas ?? []), ...(hull.transparentAreas ?? [])].map(({ index = 0, count = 1, textures }) => {
    const normalMap = textures?.find(({ name }) => name === "NormalMap")?.resFilePath;
    if (normalMap === undefined) throw new Error("A part has no normal map");
    return { index, count, normalMap };
  });
}

/** Reads the mesh of a hull from its `.gr2` file. */
export function readMesh(file: Buffer, hull: HullData): Mesh {
  // All are the same mesh, in less and less detail.
  const meshes = readGr2(file).get("Meshes") as Struct[];
  const mesh = meshes.find((detailed) => countTriangles(detailed) <= MAX_TRIANGLES) ?? meshes.at(-1)!;

  const topology = mesh.get("PrimaryTopology") as Struct;
  const indices = [
    ...(topology.get("Indices") as Struct[]).map((index) => readNumber(index, "Int32")),
    // The file says they have a sign.
    ...(topology.get("Indices16") as Struct[]).map((index) => readNumber(index, "Int16") & 0xffff),
  ];
  const triangles = Array.from({ length: indices.length / 3 }, (_, i) => indices.slice(i * 3, i * 3 + 3));

  const areas = readAreas(hull);
  const parts: Mesh["parts"] = new Map();
  readGroups(mesh).forEach(({ first, length }, i) => {
    // A few hulls have two areas for the same triangles.
    const area = areas.findLast(({ index, count }) => i >= index && i < index + count);
    if (area === undefined) return;
    const name = area.normalMap.toLowerCase();
    parts.set(name, [...(parts.get(name) ?? []), ...triangles.slice(first, first + length)]);
  });

  const vertices = (mesh.get("PrimaryVertexData") as Struct).get("Vertices") as Struct[];
  return {
    centre: hull.shapeEllipsoidCenter ?? hull.boundingSphere.slice(0, 3),
    size: hull.shapeEllipsoidRadius ? hull.shapeEllipsoidRadius.reduce((a, b) => a + b) / 3 : hull.boundingSphere[3],
    vertices: vertices.map((vertex) => ({
      position: vertex.get("Position") as number[],
      normal: (vertex.get("Normal") as number[] | undefined) ?? unpackNormal(vertex.get("Tangent") as number[]),
      uv: vertex.get("TextureCoordinates0") as number[],
    })),
    parts,
  };
}

function readGroups(mesh: Struct) {
  const groups = (mesh.get("PrimaryTopology") as Struct).get("Groups") as Struct[];
  return groups.map((group) => ({
    first: readNumber(group, "TriFirst"),
    length: readNumber(group, "TriCount"),
  }));
}

function readNumber(struct: Struct, name: string) {
  return (struct.get(name) as number[])[0]!;
}

function countTriangles(mesh: Struct) {
  return readGroups(mesh).reduce((sum, { length }) => sum + length, 0);
}

/**
 * The normal of a packed `Tangent`: two angles on a sphere for the tangent, and two for the bitangent. Where the texture
 * is mirrored, the second angles are negative.
 */
export function unpackNormal(packed: number[]): number[] {
  const angles = packed.map((value) => (value * 2 - 1) * Math.PI) as [number, number, number, number];
  const [ax, ay, az] = direction(angles[0], angles[1]);
  const [bx, by, bz] = direction(angles[2], angles[3]);
  const side = Math.min(angles[1], angles[3]) < 0 ? -1 : 1;
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx].map((value) => value * side);
}

function direction(around: number, down: number) {
  const out = Math.abs(Math.sin(down));
  return [Math.cos(around) * out, Math.sin(around) * out, Math.cos(down)] as const;
}
