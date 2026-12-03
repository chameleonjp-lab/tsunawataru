import * as T from "three";

// A single draw call renders the soft, overlapping droplets of the whole number.
export function cloudDigits() {
  const stamp = document.createElement("canvas");
  stamp.width = stamp.height = 64;
  const ctx = stamp.getContext("2d")!;
  // Overlapping lobes give each droplet a billowing top and a blue-grey underside.
  for (const [x, y, radius] of [
    [30, 38, 26],
    [19, 32, 17],
    [42, 32, 19],
    [29, 22, 18],
  ]) {
    const puff = ctx.createRadialGradient(x - 2, y - 4, 1, x, y, radius);
    puff.addColorStop(0, "#fffdf7");
    puff.addColorStop(0.48, "#f6f7f4e6");
    puff.addColorStop(0.78, "#dbe4eb8c");
    puff.addColorStop(1, "#bbcfdd00");
    ctx.fillStyle = puff;
    ctx.fillRect(0, 0, 64, 64);
  }
  const texture = new T.CanvasTexture(stamp);
  texture.colorSpace = T.SRGBColorSpace;
  const material = new T.PointsMaterial({
    map: texture,
    size: 1.65,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    sizeAttenuation: true,
    fog: false,
  });
  const points = new T.Points(new T.BufferGeometry(), material);
  points.visible = false;
  let milestone = 0,
    startTime = 0,
    textWidth = 0;
  const pen = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true })!;
  function shape(value: number) {
    const digits = String(value);
    pen.canvas.width = digits.length * 38;
    pen.canvas.height = 60;
    pen.font = "bold 54px monospace";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    const w = pen.canvas.width,
      h = pen.canvas.height;
    pen.fillText(digits, w / 2, h / 2);
    const pixels = pen.getImageData(0, 0, w, h).data;
    const coords: number[] = [];
    const noise = (seed: number) => {
      const n = Math.sin(seed * 12.9898) * 43758.5453;
      return n - Math.floor(n);
    };
    for (let y = 0; y < h; y += 3)
      for (let x = 0; x < w; x += 3) {
        if (pixels[(y * w + x) * 4 + 3] < 70) continue;
        const n = noise(y * w + x);
        coords.push(
          (x - w / 2 + (n - 0.5) * 2) * 0.07,
          (h / 2 - y + (noise(x + y) - 0.5) * 2) * 0.07,
          (n - 0.5) * 0.39,
        );
      }
    points.geometry.dispose();
    points.geometry = new T.BufferGeometry();
    points.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(coords, 3),
    );
    textWidth = w * 0.07;
  }
  const projected = new T.Vector3();
  function update(
    cm: number,
    time: number,
    camera: T.PerspectiveCamera,
    head: T.Object3D,
  ) {
    const value = Math.floor(cm / 2000) * 20;
    if (value !== milestone) {
      milestone = value;
      startTime = time;
      if (value) shape(value);
    }
    const t = (time - startTime) / 7;
    points.visible = value > 0 && t >= 0 && t <= 1;
    if (!points.visible) return;
    const depth = 33;
    const halfH = depth * Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const halfW = halfH * camera.aspect;
    const scale = Math.min(1, (halfW * 1.25) / textWidth);
    const edge = halfW + (textWidth * scale) / 2 + 1;
    camera.updateMatrixWorld();
    head.getWorldPosition(projected).project(camera);
    points.position.set(edge * (1 - t * 2), projected.y * halfH, -depth);
    camera.localToWorld(points.position);
    points.quaternion.copy(camera.quaternion);
    points.scale.setScalar(scale);
    material.size = 1.65 * scale;
  }
  return { points, update };
}
