import type { Camera } from "./camera.ts";

/** Per pixel the pointer moves, over the width of the element. */
const ROTATION = 4;

/** Lets the pointer on an element move the camera: drag to rotate, and scroll or pinch to zoom. */
export function addControls(element: HTMLElement, camera: Camera, onMove: () => void, signal: AbortSignal) {
  const pointers = new Map<number, { x: number; y: number }>();
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b && Math.hypot(a.x - b.x, a.y - b.y);
  };

  // Up and down with a finger scrolls the page; the rest is for the ship.
  const touchAction = element.style.touchAction;
  element.style.touchAction = "pan-y";
  signal.addEventListener("abort", () => (element.style.touchAction = touchAction), { once: true });

  const listen = <Type extends keyof HTMLElementEventMap>(
    type: Type,
    listener: (event: HTMLElementEventMap[Type]) => void,
  ) => element.addEventListener(type, listener, { signal, passive: false });

  listen("pointerdown", (event) => {
    if (event.button !== 0) return;
    pointers.set(event.pointerId, event);
    element.setPointerCapture(event.pointerId);
  });
  listen("pointermove", (event) => {
    const before = pointers.get(event.pointerId);
    if (before === undefined) return;
    const spreadBefore = spread();
    pointers.set(event.pointerId, event);
    const spreadNow = spread();
    if (spreadBefore && spreadNow) {
      camera.zoom(spreadBefore / spreadNow);
    } else {
      const scale = ROTATION / element.clientWidth;
      // A finger that goes up or down scrolls the page, which the browser only takes over after a few of these.
      const pitch = event.pointerType === "touch" ? 0 : event.y - before.y;
      camera.rotate((before.x - event.x) * scale, pitch * scale);
    }
    onMove();
  });
  const release = (event: PointerEvent) => pointers.delete(event.pointerId);
  listen("pointerup", release);
  listen("pointercancel", release);
  // A browser would scroll the page with the first of two fingers.
  listen("touchmove", (event) => {
    if (pointers.size > 1) event.preventDefault();
  });
  listen("wheel", (event) => {
    event.preventDefault();
    // A browser gives a pinch on a touchpad as small turns with Ctrl.
    camera.zoom(Math.exp(event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)));
    onMove();
  });
}
