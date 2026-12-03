// Paint a distant alpine panorama. The skyline deliberately stays level as the rider leans.
import { panoramaAt } from "./progress";

function noise(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
// Sky, horizon and land tint at each five-metre stop on the circuit.
const colours = [
  ["#7baeb5", "#f8c49a", "#617f79"],
  ["#93bdd0", "#fff1cc", "#719d81"],
  ["#56a5bb", "#e9edbf", "#42856e"],
  ["#80c0d8", "#f7e9b5", "#5a9569"],
  ["#80b9dc", "#e9f6ef", "#659795"],
  ["#4a94ce", "#d4ebeb", "#4b8895"],
  ["#669bc6", "#f0d8a8", "#86885b"],
  ["#57a8ae", "#f5d3a3", "#9e815b"],
  ["#bc9b95", "#ffbc83", "#9d7567"],
  ["#a47c9f", "#ffa983", "#8a6275"],
  ["#826d9e", "#f0ac98", "#696681"],
  ["#586695", "#d69cb1", "#645f83"],
  ["#343d70", "#b2a5c8", "#535571"],
  ["#263662", "#8495bb", "#434e72"],
  ["#172b52", "#778cba", "#344762"],
  ["#233755", "#789b9e", "#345663"],
  ["#3c506f", "#a9abb7", "#4e6275"],
  ["#56677e", "#babdcc", "#606e83"],
  ["#887d97", "#e7bcc3", "#797684"],
  ["#9b9fac", "#fcceb9", "#7b8786"],
];
export function paintAlps(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  stop: number,
  overhead: boolean,
) {
  const dpr = Math.min(devicePixelRatio, 1.5);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const c = canvas.getContext("2d")!;
  c.scale(dpr, dpr);
  const scale = Math.max(w / 1450, h / 860),
    W = w / scale,
    H = h / scale;
  c.scale(scale, scale);
  const [zenith, rim, land] = colours[stop];
  if (overhead) {
    // Seen from the rope above: the river runs between two terraced slopes.
    c.fillStyle = zenith;
    c.fillRect(0, 0, W, H);
    const riverX = (y: number) => W * (0.48 + 0.13 * Math.sin(y / 180 + stop * 0.1)
      + 0.035 * Math.sin(y / 60));
    for (const bank of [-1, 1]) {
      const edge = bank < 0 ? 0 : W;
      for (let ridge = 0; ridge < 5; ridge++) {
        c.fillStyle = land;
        c.beginPath();
        c.moveTo(edge, 0);
        for (let y = 0; y <= H + 12; y += 12) {
          const offset = W * (0.018 + ridge * 0.085) + noise(y + ridge + bank) * (2 + ridge * 2);
          c.lineTo(riverX(y) + bank * offset, y);
        }
        c.lineTo(edge, H + 12);
        c.closePath();
        c.fill();
        c.fillStyle = bank < 0 ? rim : "#203e3c";
        c.globalAlpha = 0.08 + ridge * 0.052;
        c.fill();
        c.globalAlpha = 1;
      }
    }
    // Small stands of trees and scattered rocks give the gorge a sense of scale.
    for (let i = 0; i < 220; i++) {
      const x = W * noise(i + 210), y = H * noise(i + 470);
      const bankDistance = Math.abs(x - riverX(y));
      if (bankDistance < W * 0.035) continue;
      const size = 2 + 4 * noise(i + 712);
      for (let j = 0; j < 5; j++) {
        const tx = x + (noise(i * 5 + j) - 0.5) * 23;
        const ty = y + (noise(i * 7 + j) - 0.5) * 18;
        c.fillStyle = "#183e374a";
        c.beginPath();
        c.ellipse(tx + size * 0.5, ty + size * 0.6, size, size * 0.7, 0.6, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = bankDistance > W * 0.13 ? "#355a4c9c" : "#d2c6acb3";
        c.beginPath();
        c.arc(tx, ty, size * 0.75, 0, Math.PI * 2);
        c.fill();
      }
    }
    return;
  }
  const horizon = H * 0.5;
  const sky = c.createLinearGradient(0, 0, 0, H * 0.83);
  sky.addColorStop(0, zenith);

  sky.addColorStop(0.57, rim);

  sky.addColorStop(1, land);
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  const phase = (stop * Math.PI) / 10;
  const sx = W * (0.55 + 0.24 * Math.cos(phase)),
    sy = H * (0.24 - 0.1 * Math.sin(phase)),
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
  if (stop >= 12 && stop <= 16) {
    c.fillStyle = "#eff4f7";
    for (let i = 0; i < 70; i++) {
      const size = 0.6 + noise(i + 31) * 1.2;
      c.fillRect(noise(i + 5) * W, noise(i + 401) * H * 0.4, size, size);
    }
  }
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
    3 + stop * 9,
    horizon + 0.02 * H,
    H * 0.155,
    70,
    "#c5b8a8",
    "#e2c9ad",
    "#bcb3a8",
    "",
  );
  mountains(
    19 + stop * 13,
    horizon + 0.135 * H,
    H * (0.28 + 0.1 * Math.cos(phase)),
    117,
    "#a1a6a2",
    "#dbc2a8",
    "#939fa1",
    "#f7dcbc",
  );
  mountains(
    45 + stop * 17,
    horizon + 0.24 * H,
    H * 0.28,
    125,
    land,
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
  // Landmarks break up the changing outline: stepped mesas, lake, and a village.
  const lake = stop >= 4 && stop <= 6;
  if (lake) {
    c.fillStyle = zenith;
    c.fillRect(0, H * 0.69, W, H * 0.18);
    c.fillStyle = "#ffefd57a";
    for (let i = 0; i < 90; i++) {
      c.fillRect(
        noise(i) * W,
        (0.7 + noise(i + 55) * 0.12) * H,
        5 + noise(i + 7) * 23,
        1.6,
      );
    }
  } else if (stop >= 7 && stop <= 10) {
    for (let i = 0; i < 6; i++) {
      const x = ((i - 0.4) * W) / 5,
        y = (0.6 + noise(i + stop) * 0.1) * H;
      polygon(
        [
          [x - 30, H],
          [x - 9, y + 25],
          [x, y],
          [x + 46, y - 3],
          [x + 54, y + 26],
          [x + 78, H],
        ],
        land,
      );
    }
  } else if (stop >= 12 && stop <= 16) {
    for (let i = 0; i < 30; i++) {
      const x = (i * W) / 29,
        y = (0.67 + 0.06 * noise(i + stop)) * H;
      c.fillStyle = land;
      c.fillRect(x, y, 11, 20);
      polygon(
        [
          [x - 2, y],
          [x + 5, y - 7],
          [x + 13, y],
        ],
        land,
      );
      c.fillStyle = "#f8d692";
      c.fillRect(x + 3, y + 3, 2, 3);
    }
  }
  for (let layer = 0; layer < 4; layer++) {
    const points: number[][] = [],
      base = H * (0.76 + layer * 0.057);
    const col = ["#9ea99b", "#809991", "#617f79", "#425f5d"][layer];
    for (let x = -5; x < W + 6; x += 4) {
      const y =
        base +
        H *
          (0.075 * Math.sin(x / (123 + layer * 19) + layer * 2.7 + phase) +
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
  c.globalCompositeOperation = "multiply";
  c.globalAlpha = stop >= 12 && stop <= 16 ? 0.58 : 0.16;
  c.fillStyle = zenith;
  c.fillRect(0, 0, W, H);
}

export function landscapeLayers(
  first: HTMLCanvasElement,
  second: HTMLCanvasElement,
) {
  const layers = [first, second];
  let width = 0,
    height = 0;
  let painted = [-1, -1];
  let lastOverhead = false;
  function show(metres: number, overhead: boolean) {
    if (!width || !height) return;
    if (lastOverhead !== overhead) {
      painted = [-1, -1];
      lastOverhead = overhead;
    }
    const { current, next, blend } = panoramaAt(metres);
    // Even/odd parity also matches across 19 -> 0. Only one new painting per stop.
    for (const stop of [current, next]) {
      const slot = stop % 2;
      if (painted[slot] !== stop) {
        paintAlps(layers[slot], width, height, stop, overhead);
        painted[slot] = stop;
      }
    }
    second.style.opacity = String(current % 2 === 0 ? blend : 1 - blend);
  }
  return {
    show,
    resize(w: number, h: number) {
      if (width === w && height === h) return;
      width = w;
      height = h;
      painted = [-1, -1];
    },
  };
}
