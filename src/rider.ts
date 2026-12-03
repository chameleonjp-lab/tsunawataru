import * as T from "three";
import { tyreContact, type Run } from "./physics";
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const point = (o: T.Object3D) => o.getWorldPosition(v());
const quat = (o: T.Object3D) => o.getWorldQuaternion(new T.Quaternion());
function need(root: T.Object3D, name: string) {
  const obj = root.getObjectByName(name);
  if (!obj) throw new Error("Missing model part " + name);
  return obj;
}
function align(bone: T.Object3D, child: T.Object3D, target: T.Vector3) {
  const start = point(bone);
  const change = new T.Quaternion().setFromUnitVectors(
    point(child).sub(start).normalize(),
    target.clone().sub(start).normalize(),
  );
  bone.quaternion.copy(
    quat(bone.parent!).invert().multiply(change).multiply(quat(bone)),
  );
}
function reach(
  thigh: T.Object3D,
  shin: T.Object3D,
  foot: T.Object3D,
  target: T.Vector3,
  pole: T.Vector3,
) {
  const hip = point(thigh),
    knee = point(shin),
    ankle = point(foot);
  const a = hip.distanceTo(knee),
    b = knee.distanceTo(ankle),
    axis = target.clone().sub(hip);
  const d = T.MathUtils.clamp(
    axis.length(),
    Math.abs(a - b) + 0.00001,
    a + b - 0.00001,
  );
  axis.normalize();
  const forward = pole.sub(hip);
  forward.addScaledVector(axis, -forward.dot(axis)).normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  align(
    thigh,
    shin,
    hip
      .addScaledVector(axis, along)
      .addScaledVector(forward, Math.sqrt(Math.max(0, a * a - along * along))),
  );
  align(shin, foot, target);
}
function marker(parent: T.Object3D, name: string, world: T.Vector3) {
  const m = new T.Object3D();
  m.name = name;
  parent.add(m);
  m.position.copy(parent.worldToLocal(world));
  return m;
}
export function mountRider(bike: T.Object3D, rider: T.Object3D) {
  const root = new T.Group(),
    body = new T.Group(),
    cycle = new T.Group();
  root.add(cycle, body);
  cycle.add(bike);
  body.add(rider);
  rider.rotation.y = Math.PI;
  const wheel = need(bike, "Wheel"),
    seat = need(bike, "SeatContact"),
    hips = need(rider, "Hips");
  const spine = need(rider, "Spine"),
    head = need(rider, "Head");
  const rests = new Map<T.Object3D, T.Quaternion>(),
    faces: T.Mesh[] = [];
  const soleVertices: T.Vector3[] = [];
  root.updateMatrixWorld(true);
  rider.traverse((o) => {
    if (o instanceof T.Bone) rests.set(o, o.quaternion.clone());
    if (o instanceof T.SkinnedMesh) {
      o.frustumCulled = false;
      if (o.morphTargetDictionary) faces.push(o);
      if (o.material.name === "Black outsole") {
        const a = o.geometry.getAttribute("position");
        for (let i = 0; i < a.count; i++)
          soleVertices.push(o.localToWorld(v().fromBufferAttribute(a, i)));
      }
    }
  });
  // Centre seam at the bottom of the source trousers, measured in the neutral GLB.
  const pelvis = marker(
    hips,
    "PelvisContact",
    rider.localToWorld(v(0, 0.725, -0.01)),
  );
  const mouth = marker(head, "SpeechOrigin", rider.localToWorld(v(0, 1.535, 0.142)));
  const legs = (
    [
      ["L", -1],
      ["R", 1],
    ] as const
  ).map(([label, sign]) => {
    const suffix = "_" + label.toLowerCase();
    const joint = (n: string) => need(rider, n + suffix);
    const foot = joint("Foot"),
      neutral = quat(foot);
    const points = soleVertices.filter((p) => p.x * sign > 0),
      box = new T.Box3().setFromPoints(points);
    const ballZ = T.MathUtils.lerp(box.min.z, box.max.z, 0.28);
    const ball = points.filter((p) => Math.abs(p.z - ballZ) < 0.029);
    const patch = ball.length ? ball : points;
    const bottom = new T.Box3().setFromPoints(patch);
    const sole = marker(
      foot,
      "SoleContact_" + label,
      v((bottom.min.x + bottom.max.x) / 2, bottom.min.y, ballZ),
    );
    return {
      sign,
      foot,
      sole,
      neutral,
      thigh: joint("Thigh"),
      shin: joint("Shin"),
      arm: joint("UpperArm"),
      elbow: joint("Forearm"),
      hand: joint("Hand"),
      clavicle: joint("Clavicle"),
      cap: joint("SleeveCap"),
      fingers: [1, 2, 3, 4, 5].map((i) => joint("Finger" + i + "_1")),
      pedal: need(bike, "Pedal_" + label),
      target: need(bike, "FootContact_" + label),
    };
  });
  const seatOffset = point(seat).sub(point(pelvis));
  function pose(s: Run) {
    const t = s.fallTime;
    const flail = s.mode === "fall" ? T.MathUtils.smoothstep(t, 0, 0.18) : 0;
    const slip = Math.sin(s.roll) || 0.12;
    const contact = tyreContact(s.roll, s.pitch, s.lateral);
    // At release both roots have their last mounted transform. Only the air phase separates them.
    for (const group of [cycle, body]) {
      const isRider = group === body;
      group.position.set(
        s.lateral + (s.lateralRate + slip * (isRider ? 0.83 : 0.38)) * t,
        contact.lift - 4.905 * t * t,
        -s.speed * t,
      );
      group.rotation.set(
        -s.pitch - s.pitchRate * t + (isRider ? -0.28 : 0.65) * t * t,
        0,
        -s.roll - s.rollRate * t - slip * (isRider ? 1 : 2) * t * t,
        "ZXY",
      );
    }
    bike.position.y = 0.26;
    rider.position.copy(seatOffset);
    rider.position.y += 0.26;
    for (const [joint, rest] of rests) joint.quaternion.copy(rest);
    const phase = s.wheel + (s.speed / 0.26) * t;
    wheel.rotation.x = -phase;
    // Pose offsets rotate around the seated pelvis; tyre support and crank travel stay in physics.
    const tap = Math.max(0, 1 - (s.elapsedTicks - s.lastTapTick) / 17);
    const side = tap * s.lastTap.x * 0.22;
    const forward = tap * s.lastTap.forward * 0.19;
    hips.rotateZ(side * 0.45);
    hips.rotateX(forward * 0.45);
    // Keep the seat contact fixed when the pelvis turns.
    rider.position.add(body.worldToLocal(point(seat)).sub(body.worldToLocal(point(pelvis))).multiplyScalar(t === 0 ? 1 : 0));
    const alarm = s.brakeTicks > 0 || Math.hypot(s.roll, s.pitch) > 0.15 ? 1 : 0;
    const flutter = alarm * Math.sin(s.elapsedTicks * 0.20) * 0.15;
    spine.rotateZ(s.roll * 0.18 + side);
    spine.rotateX(forward);
    spine.rotateX(s.pitch * 0.19);
    head.rotateZ(-s.roll * 0.12);
    const bodyQ = quat(body);
    for (const leg of legs) {
      const { sign, foot, neutral, sole } = leg;
      leg.pedal.rotation.x = phase - (sign < 0 ? Math.PI : 0);
      const desired = bodyQ.clone().multiply(neutral);
      const offset = sole.position.clone().applyQuaternion(desired);
      // Released feet continue from their last crank phase in the rider's frame.
      const mountedTarget = point(leg.target);
      if (t > 0) {
        const local = cycle.worldToLocal(mountedTarget);
        local.set(
          sign * 0.115,
          0.26 + 0.0085 - sign * 0.125 * Math.sin(s.wheel),
          -sign * 0.125 * Math.cos(s.wheel),
        );
        mountedTarget.copy(
          body.localToWorld(local.add(v(sign * 0.11 * t, 0.06 * t, -0.08 * t))),
        );
      }
      const goal = mountedTarget.sub(offset);
      const pole = body.localToWorld(v(sign * 0.16, 0.64, -1));
      reach(leg.thigh, leg.shin, foot, goal, pole);
      foot.quaternion.copy(quat(foot.parent!).invert().multiply(desired));
      leg.clavicle.rotateZ(sign * 0.07);
      const shoulder = body.worldToLocal(point(leg.arm));
      const sway = T.MathUtils.clamp(
        s.rollRate * 0.45 + s.roll * 0.55,
        -0.32,
        0.32,
      );
      const upper = v(sign * 0.27, -0.095 + sign * (sway + side + flutter), -0.055 - s.pitch * 0.15 - forward);
      const forearm = v(sign * 0.23, 0.035 + sign * (sway + side - flutter), -0.09 - forward);
      if (flail > 0) {
        // Alternate broad shoulder circles; the bent forearm trails the shoulder.
        const angle = t * Math.PI * 5.5 + (sign < 0 ? 0 : Math.PI * 0.85);
        upper.lerp(v(sign * 0.27, 0.34 * Math.sin(angle), 0.33 * Math.cos(angle)), flail);
        forearm.lerp(v(sign * 0.18, 0.31 * Math.sin(angle - 0.75),
          0.33 * Math.cos(angle - 0.75)), flail);
      }
      align(leg.arm, leg.elbow, body.localToWorld(shoulder.add(upper)));
      const hand = body.worldToLocal(point(leg.elbow)).add(forearm);
      align(leg.elbow, leg.hand, body.localToWorld(hand));
      leg.cap.quaternion
        .copy(rests.get(leg.cap)!)
        .slerp(leg.arm.quaternion, 0.52);
      leg.fingers.forEach((finger, i) =>
        finger.rotateZ(
          sign *
            (i - 2) *
            (0.034 + 0.05 * Math.min(1, Math.abs(s.roll) * 2 + t)),
        ),
      );
    }
    for (const mesh of faces) {
      const index = mesh.morphTargetDictionary?.Fear;
      if (index !== undefined)
        mesh.morphTargetInfluences![index] = Math.min(
          1,
          Math.hypot(s.roll, s.pitch) * 1.7 + t,
        );
    }
  }
  return { root, pose, legs, seat, pelvis, head, mouth };
}
