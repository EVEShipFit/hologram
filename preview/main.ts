import { loadHologram, showShip } from "../src/index.ts";

const RIFTER = 587;

const element = (id: string) => document.getElementById(id)!;
const select = element("ship") as HTMLSelectElement;
const size = element("size") as HTMLInputElement;
const error = element("error");

const hologram = await loadHologram({ url: "/hologram.dat" }, { baseUrl: "/hologram/" });
// Without an SDE in sde/, ships show by type ID.
const names = (await fetch("/names.json").then((response) => (response.ok ? response.json() : {}))) as Record<
  number,
  string
>;
const ships = hologram
  .typeIds()
  .map((typeId) => ({ typeId, name: names[typeId] ?? String(typeId) }))
  .toSorted((a, b) => a.name.localeCompare(b.name));
select.append(...ships.map(({ typeId, name }) => new Option(`${name} (${typeId})`, String(typeId))));

let controller: AbortController | undefined;
function show(typeId: number) {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  select.value = String(typeId);
  location.hash = String(typeId);
  error.hidden = true;

  // A canvas keeps its WebGL context; each ship gets a new one.
  const canvas = document.createElement("canvas");
  canvas.id = "canvas";
  element("canvas").replaceWith(canvas);
  showShip(canvas, hologram, typeId, { signal }).catch((reason: unknown) => {
    if (signal.aborted) return;
    error.textContent = String(reason);
    error.hidden = false;
  });
}

const step = (by: number) => {
  const index = ships.findIndex(({ typeId }) => String(typeId) === select.value);
  show(ships[(index + by + ships.length) % ships.length]!.typeId);
};
select.addEventListener("change", () => show(Number(select.value)));
element("previous").addEventListener("click", () => step(-1));
element("next").addEventListener("click", () => step(1));
addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  if (event.key === "ArrowLeft") step(-1);
  if (event.key === "ArrowRight") step(1);
});

const resize = () => {
  document.documentElement.style.setProperty("--size", `${size.value}px`);
  element("pixels").textContent = `${size.value} px`;
};
size.addEventListener("input", resize);
resize();

show(Number(location.hash.slice(1)) || RIFTER);
