// The lightning briefly lights the bank of clouds it originates from.
export function stormSky(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let active = false,
    frame = 0,
    elapsed = 0,
    last = 0;
  const noise = (i: number) => {
    const x = Math.sin(i * 127.1 + 19.3) * 43758.5453;
    return x - Math.floor(x);
  };
  function paint(now: number) {
    frame = 0;
    if (!active || document.hidden) return;
    if (last) elapsed += Math.min(0.1, (now - last) / 1000);
    last = now;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const t = elapsed,
      phase = (t + 5.3) % 6,
      strike = Math.floor((t + 5.3) / 6);
    const flash = reduced.matches
      ? 0.28
      : Math.max(0, 1 - Math.abs(phase - 0.19) / 0.19);
    const x0 = (strike % 2 ? 0.81 : 0.16) * w;
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#11172e");
    sky.addColorStop(0.52, "#324763");
    sky.addColorStop(1, "#101e30");
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 32; i++) {
      const r = (0.09 + noise(i + 9) * 0.13) * w,
        x =
          ((noise(i + 2) * (w + 2 * r) + t * ((i % 4) + 1)) % (w + 2 * r)) - r,
        y = noise(i + 11) * 0.22 * h;
      const glow = flash * Math.max(0, 1 - Math.abs(x - x0) / (w * 0.45));
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(
        0,
        `rgba(${38 + 145 * glow},${45 + 132 * glow},${65 + 145 * glow},.96)`,
      );
      g.addColorStop(1, "rgba(24,35,57,0)");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.strokeStyle = "#aac7e258";
    c.lineWidth = 1;
    c.beginPath();
    for (let i = 0; i < 105; i++) {
      const y = (noise(i + 27) * h + t * (250 + noise(i) * 130)) % (h + 20);
      const x = (noise(i + 13) * (w + 35) - y * 0.12 + w + 35) % (w + 35);
      c.moveTo(x, y);
      c.lineTo(x - 2, y + 11);
    }
    c.stroke();
    if (flash > 0) {
      c.save();
      c.globalAlpha = Math.min(1, flash * 1.5);
      c.strokeStyle = "#e5eeff";
      c.lineWidth = 2.5;
      c.shadowBlur = 17;
      c.shadowColor = "#c4daff";
      c.beginPath();
      c.moveTo(x0, h * 0.12);
      let x = x0;
      for (let i = 1; i <= 9; i++) {
        x += (noise(strike * 23 + i) - 0.45) * w * 0.085;
        const y = h * (0.12 + i * 0.065);
        c.lineTo(x, y);
        if (i === 3 || i === 5) {
          c.lineTo(x + w * 0.065, y + h * 0.055);
          c.lineTo(x + w * 0.045, y + h * 0.11);
          c.moveTo(x, y);
        }
      }
      c.stroke();
      c.restore();
    }
    if (!reduced.matches) frame = requestAnimationFrame(paint);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    last = 0;
    if (active && !document.hidden) frame = requestAnimationFrame(paint);
  }
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("resize", refresh);
  reduced.addEventListener("change", refresh);
  return (enabled: boolean) => {
    active = enabled;
    elapsed = 0;
    canvas.hidden = !active;
    refresh();
  };
}
