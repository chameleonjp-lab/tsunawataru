// Loaded by the test page only. Advance the real simulation clock by an exact
// number of ticks on demand and observe the camera used by the real scene.
import { PerspectiveCamera, Scene, Vector3 } from "three";
import { Clock, STEP, newRun } from "../src/physics";
import { loadRig } from "../src/scene";

export function observeRide() {
  const advance = Clock.prototype.advance;
  let pending = 0;
  Clock.prototype.advance = function (_, update) {
    advance.call(this, pending * STEP, update);
    pending = 0;
  };
  window.ticks = async count => {
    while (count) {
      pending = Math.min(count, 15);
      count -= pending;
      await new Promise(requestAnimationFrame);
      if (pending !== 0) throw Error("Ride did not consume the frame");
    }
  };
  window.expectClockPaused = async () => {
    pending = 1;
    await new Promise(requestAnimationFrame);
    if (pending !== 1) throw Error("Ride clock consumed a tick while paused");
    pending = 0;
  };
  const project = PerspectiveCamera.prototype.updateProjectionMatrix;
  PerspectiveCamera.prototype.updateProjectionMatrix = function () {
    project.call(this);
    window.rideCamera = this;
  };
}

export function observeScene() {
  const afterRender = Scene.prototype.onAfterRender;
  Scene.prototype.onAfterRender = function (...args) {
    afterRender.apply(this, args);
    window.rideScene = this;
  };
}

export function overheadAxes() {
  const camera = window.rideCamera;
  camera.updateMatrixWorld();
  const origin = new Vector3().project(camera);
  const right = new Vector3(1, 0, 0).project(camera).sub(origin);
  const forward = new Vector3(0, 0, -1).project(camera).sub(origin);
  return camera.getWorldDirection(new Vector3()).distanceTo(new Vector3(0, -1, 0)) < 1e-8 &&
    right.x > 0 && Math.abs(right.y) < 1e-8 && forward.y > 0 && Math.abs(forward.x) < 1e-8;
}

export async function handsInFrame() {
  const rig = await loadRig(matchMedia("(pointer: coarse)").matches);
  for (const roll of [-0.16, 0, 0.16]) {
    rig.pose({ ...newRun(), roll });
    for (const leg of rig.legs) for (const finger of leg.fingers) {
      const p = finger.getWorldPosition(new Vector3()).project(window.rideCamera);
      if (Math.abs(p.x) > 0.93 || Math.abs(p.y) > 0.93) return false;
    }
  }
  return true;
}

export async function checkFlail() {
  for (const low of [true, false]) {
    const rig = await loadRig(low);
    const body = rig.root.children[1];
    // Measure wrist relative to its shoulder in the same rotating rider frame.
    const vector = leg => {
      const wrist = body.worldToLocal(leg.hand.getWorldPosition(new Vector3()));
      return wrist.sub(body.worldToLocal(leg.arm.getWorldPosition(new Vector3())));
    };
    const s = { ...newRun(), roll: 0.52, pitch: -0.2, rollRate: 0.3, mode: "brake" };
    rig.pose(s);
    const before = rig.legs.map(vector);
    s.mode = "fall";
    const trajectory = [[], []];
    for (let tick = 0; tick <= 46; tick++) {
      s.fallTime = tick * STEP;
      rig.pose(s);
      rig.legs.forEach((leg, i) => {
        const wrist = vector(leg);
        const previous = trajectory[i].at(-1);
        if (tick === 0 && wrist.distanceTo(before[i]) > 1e-6) throw Error("Jump at release");
        if (previous && wrist.distanceTo(previous) > 0.24) throw Error(`Wrist jump: ${low}, ${tick}, ${i}, ${wrist.distanceTo(previous)} m`);
        trajectory[i].push(wrist);
      });
    }
    for (const points of trajectory) {
      for (const axis of ["y", "z"]) {
        const values = points.map(v => v[axis]);
        if (Math.max(...values) - Math.min(...values) < 0.45) throw Error("Arm motion too small");
        const peaks = values.filter((v, i) => i > 0 && v > values[i - 1] && v > values[i + 1]);
        if (peaks.length < 2) throw Error(`Too few ${axis} peaks on ${low}: ${peaks.length}`);
      }
    }
    if (!trajectory[0].some((left, i) => Math.abs(left.y - trajectory[1][i].y) > 0.45))
      throw Error("Arms did not alternate");
    s.mode = "brake";
    s.fallTime = 0;
    rig.pose(s);
    rig.legs.forEach((leg, i) => {
      if (vector(leg).distanceTo(before[i]) > 1e-6) throw Error("Fall leaked into the next pose");
    });
  }
}
