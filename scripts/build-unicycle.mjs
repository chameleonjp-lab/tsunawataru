// Metres. Axle at the origin, the rider looks down -Z.
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { writeFile } from "node:fs/promises";
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
const steel = new T.MeshStandardMaterial({
  color: 0xaecbd0,
  metalness: 0.62,
  roughness: 0.32,
});
const rubber = new T.MeshStandardMaterial({ color: 0x19262c, roughness: 0.81 });
const paint = new T.MeshStandardMaterial({
  color: 0xce4426,
  metalness: 0.29,
  roughness: 0.34,
});
const leather = new T.MeshStandardMaterial({
  color: 0x39251e,
  roughness: 0.54,
});
const brass = new T.MeshStandardMaterial({
  color: 0xf2a44f,
  metalness: 0.46,
  roughness: 0.4,
});
const group = (name, parent, x = 0, y = 0, z = 0) => {
  const g = new T.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
function mesh(parent, geo, material, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function bar(parent, a, b, r, mat, segments = 12) {
  const start = new T.Vector3(...a),
    end = new T.Vector3(...b),
    d = end.clone().sub(start);
  const part = mesh(
    parent,
    new T.CylinderGeometry(r, r, d.length(), segments),
    mat,
  );
  part.position.copy(start.addScaledVector(d, 0.5));
  part.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
}
const scene = new T.Scene(),
  root = group("UnicycleRoot", scene),
  frame = group("Frame", root),
  wheel = group("Wheel", frame);
for (const [radius, tube, mat] of [
  [0.2375, 0.0225, rubber],
  [0.218, 0.008, steel],
  [0.224, 0.003, brass],
]) {
  mesh(wheel, new T.TorusGeometry(radius, tube, 12, 72), mat).rotation.y =
    Math.PI / 2;
}
bar(wheel, [-0.058, 0, 0], [0.058, 0, 0], 0.019, steel);
for (let i = 0; i < 32; i++) {
  const a = (i * Math.PI) / 16,
    b = a + 0.3 * (i % 2 ? 1 : -1);
  bar(
    wheel,
    [(i % 2 ? 1 : -1) * 0.032, 0.018 * Math.cos(b), 0.018 * Math.sin(b)],
    [0, 0.216 * Math.cos(a), 0.216 * Math.sin(a)],
    0.0017,
    steel,
    6,
  );
}
for (const [s, side] of [
  [1, "R"],
  [-1, "L"],
]) {
  bar(frame, [s * 0.047, 0, 0], [s * 0.041, 0.273, 0], 0.012, paint);
  bar(frame, [s * 0.041, 0.273, 0], [0, 0.318, 0.008], 0.012, paint);
  const crank = group("Crank_" + side, wheel);
  crank.rotation.x = s === 1 ? 0 : Math.PI;
  bar(crank, [s * 0.065, 0, 0], [s * 0.075, 0, -0.125], 0.009, steel);
  bar(crank, [s * 0.075, 0, -0.125], [s * 0.115, 0, -0.125], 0.006, steel);
  const pedal = group("Pedal_" + side, crank, s * 0.115, 0, -0.125);
  mesh(pedal, new T.BoxGeometry(0.095, 0.013, 0.09), rubber);
  for (const z of [-0.036, 0, 0.036])
    mesh(pedal, new T.BoxGeometry(0.088, 0.003, 0.004), brass, 0, 0.007, z);
  group("FootContact_" + side, pedal, 0, 0.0085);
}
bar(frame, [0, 0.3, 0.008], [0, 0.56, 0], 0.014, steel);
bar(frame, [0, 0.327, 0.007], [0, 0.42, 0.004], 0.018, paint);
bar(frame, [-0.058, 0.528, -0.02], [0.058, 0.528, -0.02], 0.006, steel);
const saddle = group("Saddle", frame, 0, 0.56, 0);
const cushion = mesh(saddle, new T.SphereGeometry(1, 32, 16), leather);
cushion.scale.set(0.065, 0.03, 0.125);
group("SeatContact", saddle, 0, 0.03, 0);
const output = await new GLTFExporter().parseAsync(scene, { binary: true });
await writeFile(
  new URL("../public/models/unicycle.glb", import.meta.url),
  new Uint8Array(output),
);
