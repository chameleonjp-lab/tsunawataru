import { earnedTitle } from "./progress";
import { rideWords } from "./ride-text";
import { fanfare } from "./feedback";
import type { Lang } from "./i18n";

// Each filled cell contributes one soft droplet to the silhouette of a raised thumb.
const thumb = [
  "    oo     ", "   ooo     ", "   ooo     ", "   ooo     ",
  "  oooooooo ", " oooooooooo", "oooooooooo ", "oooooooooo ",
  "ooooooooo  ", "ooooooooo  ", "oo ooooo   ",
];
function cloudStamp() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const c = canvas.getContext("2d")!;
  thumb.forEach((row, y) => Array.from(row).forEach((cell, x) => {
    if (cell !== "o") return;
    const cx = x * 8 + 8, cy = y * 8 + 8;
    const puff = c.createRadialGradient(cx - 1, cy - 2, 1, cx, cy, 8);
    puff.addColorStop(0, "#fffef4");
    puff.addColorStop(0.67, "#edf4f5");
    puff.addColorStop(1, "#a5bece00");
    c.fillStyle = puff;
    c.fillRect(cx - 8, cy - 8, 16, 16);
  }));
  return canvas;
}

export function rideRewards(notice: HTMLElement, canvas: HTMLCanvasElement) {
  const stamp = cloudStamp();
  let record = 0, near = false, exceeded = false, cloudTick = -1000;
  const notices: string[] = [];
  let until = 0;
  function reset(best: number) {
    record = best;
    near = exceeded = false;
    cloudTick = -1000;
    notices.length = until = 0;
    notice.hidden = canvas.hidden = true;
  }
  function update(previous: number, cm: number, tick: number, lang: Lang) {
    if (Math.floor(cm / 2000) > Math.floor(previous / 2000)) notices.push(earnedTitle(cm, lang));
    if (record && !near && cm >= record - Math.min(1000, record * 0.1) && cm <= record) {
      near = true;
      notices.push(rideWords[lang][2]);
    }
    if (record && !exceeded && cm > record) {
      exceeded = true;
      notices.unshift(rideWords[lang][3]);
      cloudTick = tick;
      fanfare();
    }
    if (tick >= until) {
      const next = notices.shift();
      notice.hidden = !next;
      if (next) { notice.textContent = next; until = tick + 120; }
    }
  }
  function draw(tick: number, dark: boolean) {
    const age = (tick - cloudTick) / 60;
    canvas.hidden = dark || age < 0 || age > 3.4;
    if (canvas.hidden) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const c = canvas.getContext("2d")!;
    c.clearRect(0, 0, w, h);
    const size = Math.min(82, w * 0.15);
    for (let i = 0; i < 4; i++) {
      const t = (age - 0.16 * i) / 2.9;
      const x = w * (0.14 + i * 0.24) - size / 2 + Math.sin(t * 5 + i) * 9;
      c.drawImage(stamp, x, h - t * (h + size), size, size);
    }
  }
  return { reset, update, draw };
}
