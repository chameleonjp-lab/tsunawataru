import { STEP } from "./physics";

const gatherTicks = Math.round(0.75 / STEP);
const revealTick = gatherTicks + Math.round(2 / STEP);
const endTick = revealTick + Math.round(0.65 / STEP);
const tau = Math.PI * 2;

function noise(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}
function flock(stage: number) {
  return Array.from({ length: 32 }, (_, i) => {
    const seed = stage * 109 + i * 7;
    return {
      angle: i * tau / 32 + noise(seed) * 0.16,
      delay: noise(seed + 1) * 0.26,
      x: ((i % 8 + 0.25 + noise(seed + 2) * 0.5) / 8 - 0.5),
      y: ((Math.floor(i / 8) + noise(seed + 3)) / 4 - 0.5),
      size: 0.73 + noise(seed + 4) * 0.56,
      phase: noise(seed + 5) * tau,
    };
  });
}
function silhouette(ctx: CanvasRenderingContext2D, size: number, beat: number) {
  const spread = size * (0.81 + 0.19 * Math.cos(beat));
  const tip = size * Math.sin(beat) * 0.39;
  // Swept wingtips, a small projecting head and a forked tail.
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.36);
  ctx.quadraticCurveTo(size * 0.12, -size * 0.32, size * 0.1, -size * 0.15);
  ctx.quadraticCurveTo(spread * 0.53, -size * 0.46, spread, tip);
  ctx.quadraticCurveTo(spread * 0.53, tip - size * 0.12, spread * 0.33, size * 0.05);
  ctx.lineTo(size * 0.10, size * 0.12);
  ctx.lineTo(size * 0.16, size * 0.43);
  ctx.lineTo(0, size * 0.34);
  ctx.lineTo(-size * 0.15, size * 0.43);
  ctx.lineTo(-size * 0.10, size * 0.12);
  ctx.lineTo(-spread * 0.33, size * 0.05);
  ctx.quadraticCurveTo(-spread * 0.53, tip - size * 0.12, -spread, tip);
  ctx.quadraticCurveTo(-spread * 0.53, -size * 0.46, -size * 0.1, -size * 0.15);
  ctx.closePath();
  ctx.fill();
}
export function birdShadows(canvas: HTMLCanvasElement, meter: HTMLElement) {
  let start: number | null = null;
  let birds: ReturnType<typeof flock> = [];
  function clear() {
    start = null;
    canvas.hidden = true;
    meter.classList.remove("obscured");
  }
  function draw(tick: number) {
    if (start === null) return;
    const elapsed = tick - start;
    if (elapsed >= endTick) { clear(); return; }
    canvas.hidden = false;
    meter.classList.toggle("obscured", elapsed >= gatherTicks && elapsed < revealTick);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const bounds = canvas.getBoundingClientRect();
    const target = meter.getBoundingClientRect();
    const w = bounds.width, h = bounds.height;
    if (!w || !h) return;
    const scale = Math.min(1.5, devicePixelRatio, Math.sqrt(2_000_000 / (w * h)));
    const pw = Math.round(w * scale), ph = Math.round(h * scale);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const departing = elapsed >= revealTick;
    const progress = departing ? (elapsed - revealTick) / (endTick - revealTick) : elapsed / gatherTicks;
    for (const bird of birds) {
      const t = Math.max(0, Math.min(1, (progress - bird.delay) / (1 - bird.delay)));
      const ease = t * t * (3 - 2 * t);
      const near = departing ? 1 - ease : ease;
      const beat = bird.phase + elapsed * STEP * 15;
      const x = target.left - bounds.left + target.width * (0.5 + bird.x) + Math.cos(beat * 0.55) * 4;
      const y = target.top - bounds.top + target.height * (0.5 + bird.y) + Math.sin(beat * 0.55) * 4;
      const angle = bird.angle + (departing ? 1.15 : 0);
      const farX = w * (0.5 + 0.66 * Math.cos(angle));
      const farY = h * (0.43 + 0.72 * Math.sin(angle));
      const arc = Math.sin(near * Math.PI) * Math.sin(bird.phase);
      ctx.save();
      ctx.translate(farX + (x - farX) * near + arc * w * 0.06, farY + (y - farY) * near - Math.abs(arc) * h * 0.09);
      ctx.rotate(Math.atan2(y - farY, x - farX) + Math.PI / 2 + (departing ? Math.PI * ease : 0));
      ctx.fillStyle = "rgba(35,45,49," + (0.34 + 0.62 * near) + ")";
      silhouette(ctx, (3 + near * 16) * bird.size, beat);
      ctx.restore();
    }
  }
  return {
    gather(tick: number, stage: number) { start = tick; birds = flock(stage); },
    draw,
    clear,
  };
}
