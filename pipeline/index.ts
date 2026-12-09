import { Builder } from "flatbuffers";

import { File, Hologram, Hull, Ship } from "../src/generated/hologram.ts";
import type { Converted } from "./convert.ts";

const NONE = 0xffff;

/** Writes `hologram.dat`: which files each ship, structure, deployable and container uses, and those behind them. */
export function writeIndex({ hulls, nebula, grid }: Converted, types: Map<number, string>): Uint8Array {
  const files: string[] = [];
  const fileIndex = new Map<string, number>();
  const indexOf = (name: string) => {
    let index = fileIndex.get(name);
    if (index === undefined) {
      index = files.length;
      files.push(name);
      fileIndex.set(name, index);
    }
    return index;
  };

  const builder = new Builder(1024);
  const hullNames = [...hulls.keys()];
  const hullOffsets = hullNames.map((name) => {
    const { mesh, normalMaps, screenshot } = hulls.get(name)!;
    const meshIndex = indexOf(mesh);
    const normalMapsOffset = Hull.createNormalMapsVector(builder, normalMaps.map(indexOf));
    const screenshotIndex = screenshot === undefined ? NONE : indexOf(screenshot);
    return Hull.createHull(builder, meshIndex, normalMapsOffset, screenshotIndex);
  });
  const nebulaOffset = Hologram.createNebulaVector(builder, nebula.map(indexOf));
  const gridIndex = indexOf(grid);

  // Vectors of structs are written back to front.
  Hologram.startFilesVector(builder, files.length);
  for (const name of files.toReversed()) File.createFile(builder, BigInt(`0x${name.slice(0, name.indexOf("."))}`));
  const filesOffset = builder.endVector();

  const hullIndex = new Map(hullNames.map((name, i) => [name, i]));
  const sorted = [...types].filter(([, hull]) => hullIndex.has(hull)).toSorted(([a], [b]) => a - b);
  Hologram.startShipsVector(builder, sorted.length);
  for (const [typeId, hull] of sorted.toReversed()) Ship.createShip(builder, typeId, hullIndex.get(hull)!);
  const shipsOffset = builder.endVector();

  const hullsOffset = Hologram.createHullsVector(builder, hullOffsets);
  Hologram.startHologram(builder);
  Hologram.addFiles(builder, filesOffset);
  Hologram.addHulls(builder, hullsOffset);
  Hologram.addShips(builder, shipsOffset);
  Hologram.addNebula(builder, nebulaOffset);
  Hologram.addGrid(builder, gridIndex);
  Hologram.finishHologramBuffer(builder, Hologram.endHologram(builder));
  return builder.asUint8Array();
}
