import type { Direction, Run } from "./physics";

export function leanLesson(layer: HTMLElement) {
  let target: Direction | undefined;
  const spot = layer.querySelector<HTMLElement>("#lesson-target")!;
  function show(s: Run, message: string) {
    const length = Math.hypot(s.roll, s.pitch);
    if (length < Math.PI / 60 || s.mode === "fall") return false;
    const x = -s.roll / length, y = s.pitch / length;
    layer.toggleAttribute("data-target-above", y < 0);
    target = { x, forward: -y };
    // The hole and the input use the same normalised coordinates on every aspect ratio.
    const left = [2 * (x+y), 2 * (y-x)];
    const right = [2 * (x-y), 2 * (y+x)];
    layer.querySelector("path")!.setAttribute("d",
      `M-1 -1H1V1H-1Z M0 0L${left.join(" ")}L${right.join(" ")}Z`);
    spot.style.left = (50 + 33 * x) + "%";
    spot.style.top = (50 + 33 * y) + "%";
    layer.querySelector("p")!.textContent = message;
    layer.hidden = false;
    return true;
  }
  return {
    show,
    get active() { return !!target; },
    accepts(dir: Direction) {
      return !!target && dir.x * target.x + dir.forward * target.forward >= Math.SQRT1_2;
    },
    hide() { target = undefined; layer.hidden = true; },
  };
}
