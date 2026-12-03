import { Vector2, Vector3 } from "three";
import { loadRig } from "../src/scene";
import { newRun, step, tuning } from "../src/physics";

// Project the actual GLB triangles along the straight rope. The rope becomes a circle.
function makeGapMeter(rig) {
  const tyre = rig.root.getObjectByName("Wheel").children[0];
  const { index, attributes } = tyre.geometry;
  const positions = attributes.position;
  const projected = Array.from({ length: positions.count }, () => new Vector2());
  const world = new Vector3();
  const edge = new Vector2();
  const nearest = new Vector2();
  function edgeDistance(a, b) {
    edge.subVectors(b, a);
    const t = Math.max(0, Math.min(1, -a.dot(edge) / (edge.lengthSq() || 1)));
    return nearest.copy(a).addScaledVector(edge, t).length();
  }
  return (state) => {
    rig.pose(state);
    rig.root.updateMatrixWorld(true);
    for (let i = 0; i < positions.count; i++) {
      world.fromBufferAttribute(positions, i).applyMatrix4(tyre.matrixWorld);
      projected[i].set(world.x, world.y + tuning.ropeRadius);
    }
    let shortest = Infinity;
    const vertices = index?.count ?? positions.count;
    for (let i = 0; i < vertices; i += 3) {
      const a = projected[index ? index.getX(i) : i];
      const b = projected[index ? index.getX(i + 1) : i + 1];
      const c = projected[index ? index.getX(i + 2) : i + 2];
      const ab = a.cross(b), bc = b.cross(c), ca = c.cross(a);
      if (Math.min(ab, bc, ca) > 1e-12 || Math.max(ab, bc, ca) < -1e-12) return -tuning.ropeRadius * 1000;
      shortest = Math.min(shortest, edgeDistance(a, b), edgeDistance(b, c), edgeDistance(c, a));
    }
    return (shortest - tuning.ropeRadius) * 1000;
  };
}

export async function measureTyreContact() {
  const gaps = [];
  for (const low of [true, false]) {
    const measure = makeGapMeter(await loadRig(low));
    for (const pitch of [-35, -30, -20, -10, 0, 10, 20, 30, 35]) {
      for (const roll of [-12, 0, 12]) {
        gaps.push(measure({ ...newRun(), roll: roll * Math.PI / 180, pitch: pitch * Math.PI / 180 }));
      }
    }
    const run = newRun();
    for (let tick = 0; tick < 600 && run.mode !== "fall"; tick++) {
      gaps.push(measure(run), measure({ ...run, lateral: -run.lateral, roll: -run.roll }));
      step(run);
    }
    if (run.mode !== "fall") throw new Error("Expected a complete unsupported fall");
  }
  return { min: Math.min(...gaps), max: Math.max(...gaps), samples: gaps.length };
}
