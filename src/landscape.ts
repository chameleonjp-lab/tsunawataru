// Paint a distant alpine panorama. The skyline deliberately stays level as the rider leans.
function noise(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
export function paintAlps(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(devicePixelRatio, 1.5);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const c = canvas.getContext("2d")!;
  c.scale(dpr, dpr);
  const scale = Math.max(w / 1450, h / 860),
    W = w / scale,
    H = h / scale;
  c.scale(scale, scale);
  const horizon = H * 0.5;
  const sky = c.createLinearGradient(0, 0, 0, H * 0.83);
  sky.addColorStop(0, "#7baeb5");
  sky.addColorStop(0.31, "#c6c4ab");
  sky.addColorStop(0.57, "#f8c49a");
  sky.addColorStop(0.74, "#f8d1ac");
  sky.addColorStop(1, "#b6c2b0");
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  const sx = W * 0.73,
    sy = H * 0.28,
    R = Math.min(45, H * 0.068);
  const halo = c.createRadialGradient(sx, sy, R * 0.6, sx, sy, R * 4.5);
  halo.addColorStop(0, "#ffecafbb");
  halo.addColorStop(1, "#ffe9ae00");
  c.fillStyle = halo;
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#ffedbb";
  c.beginPath();
  c.arc(sx, sy, R, 0, Math.PI * 2);
  c.fill();
  // Thin horizontal wisps cut across the glow.
  for (let i = 0; i < 40; i++) {
    const x = noise(i + 20) * W,
      y = H * (0.09 + noise(i + 90) * 0.38),
      r = 12 + noise(i + 73) * 70;
    const g = c.createLinearGradient(x - r, y, x + r, y);
    g.addColorStop(0, "#fff0ca00");
    g.addColorStop(0.55, "#fff0ca64");
    g.addColorStop(1, "#fff0ca00");
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(x, y, r, 1 + noise(i + 13) * 1.8, 0, 0, 2 * Math.PI);
    c.fill();
  }
  function polygon(points: number[][], color: string) {
    c.fillStyle = color;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
  }
  function mountains(
    seed: number,
    base: number,
    amp: number,
    span: number,
    body: string,
    lit: string,
    shade: string,
    snow: string,
  ) {
    const nodes: number[][] = [];
    for (let i = -2; i < W / span + 3; i++) {
      const x = (i + noise(seed + i) * 0.55) * span;
      const y =
        base -
        amp * (0.25 + noise(seed + 57 + i) * 0.75) * (i % 2 === 0 ? 1 : 0.43);
      nodes.push([x, y]);
    }
    const crest: number[][] = [];
    for (let j = 0; j < nodes.length - 1; j++) {
      const [x, y] = nodes[j],
        [xx, yy] = nodes[j + 1];
      crest.push([x, y]);
      for (let k = 1; k < 10; k++) {
        const t = k / 10;
        crest.push([
          x + (xx - x) * t,
          y +
            (yy - y) * t +
            (noise(750 + j * 11 + k + seed) - 0.5) * amp * 0.055,
        ]);
      }
    }
    crest.push(nodes.at(-1)!);
    polygon([...crest, [W + span, H + 20], [-span, H + 20]], body);
    for (let i = 1; i < nodes.length - 1; i++) {
      const [x, y] = nodes[i],
        left = nodes[i - 1],
        right = nodes[i + 1];
      if (y > left[1] || y > right[1]) continue;
      const endY = base + amp * 0.3,
        baseX = x + span * 0.21;
      const spine = [
        [x, y],
        [x + span * 0.12, y + (endY - y) * 0.21],
        [x + span * 0.07, y + (endY - y) * 0.33],
        [x + span * 0.24, y + (endY - y) * 0.5],
        [baseX, endY],
      ];
      const le = crest.slice((i - 1) * 10, i * 10 + 1),
        ri = crest.slice(i * 10, (i + 1) * 10 + 1);
      polygon(
        [...le, ...spine.slice(1), [left[0] + span * 0.27, base + 0.04 * amp]],
        shade,
      );
      polygon(
        [...spine, [right[0] - span * 0.19, base], ...ri.slice().reverse()],
        lit,
      );
      for (let m = 0; m < 5; m++) {
        const p = ri[1 + m],
          q = ri[2 + m];
        polygon(
          [
            p,
            q,
            [
              q[0] + span * (0.06 + 0.12 * noise(i * 5 + m)),
              q[1] + amp * (0.18 + 0.3 * noise(i * 23 + m)),
            ],
          ],
          body,
        );
      }
      if (snow && y < base - amp * 0.63) {
        const a = le[7],
          b = ri[4];
        polygon(
          [
            a,
            ...le.slice(8),
            ...ri.slice(1, 5),
            [b[0] - span * 0.09, b[1] + amp * 0.01],
            [x + span * 0.16, y + amp * 0.16],
            [x + span * 0.13, y + amp * 0.105],
            [x + span * 0.09, y + amp * 0.17],
            [x, y + amp * 0.046],
            [a[0] - 2, a[1] + 3],
          ],
          snow,
        );
      }
    }
  }
  mountains(
    3,
    horizon + 0.02 * H,
    H * 0.155,
    70,
    "#c5b8a8",
    "#e2c9ad",
    "#bcb3a8",
    "",
  );
  mountains(
    19,
    horizon + 0.135 * H,
    H * 0.33,
    117,
    "#a1a6a2",
    "#dbc2a8",
    "#939fa1",
    "#f7dcbc",
  );
  mountains(
    45,
    horizon + 0.24 * H,
    H * 0.28,
    125,
    "#879b96",
    "#acb3a0",
    "#7e9492",
    "#d5cbb3",
  );
  const haze = c.createLinearGradient(0, H * 0.54, 0, H * 0.82);
  haze.addColorStop(0, "#f6d4ad00");
  haze.addColorStop(0.72, "#efd0adbd");
  haze.addColorStop(1, "#e9cfa900");
  c.fillStyle = haze;
  c.fillRect(0, H * 0.54, W, H * 0.28);
  for (let layer = 0; layer < 4; layer++) {
    const points: number[][] = [],
      base = H * (0.76 + layer * 0.057);
    const col = ["#9ea99b", "#809991", "#617f79", "#425f5d"][layer];
    for (let x = -5; x < W + 6; x += 4) {
      const y =
        base +
        H *
          (0.075 * Math.sin(x / (123 + layer * 19) + layer * 2.7) +
            0.019 * Math.sin(x / 47 + layer));
      points.push([x, y]);
      const n = noise(x + 330 * layer);
      if (n > 0.27) {
        const ht = (3 + layer * 1.8) * (1 + n);
        polygon(
          [
            [x - ht * 0.25, y + 1],
            [x, y - ht],
            [x + ht * 0.25, y + 1],
          ],
          col,
        );
      }
    }
    polygon([...points, [W + 5, H + 8], [-5, H + 8]], col);
  }
}
