import * as T from "three";
import { STEP, windDurationTicks, type Run } from "./physics";

// A pale tip and a fading, curved tail show which way each streak is travelling.
function windTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 24;
  const ctx = canvas.getContext("2d")!;
  const color = ctx.createLinearGradient(0, 0, 124, 0);
  color.addColorStop(0, "rgba(194,230,226,0)");
  color.addColorStop(0.52, "rgba(202,234,232,0.52)");
  color.addColorStop(1, "#fffbea");
  ctx.strokeStyle = color;
  ctx.shadowColor = "#37686c";
  ctx.shadowBlur = 3;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(2, 18);
  ctx.bezierCurveTo(55, 18, 79, 3, 123, 8);
  ctx.stroke();
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function windParticles() {
  // Distribute the paths around the wheel, torso and shoulders in a single draw call.
  const strands = Array.from({ length: 64 }, (_, i) => ({
    phase: (i * 0.618034) % 1,
    across: (((i * 0.754878 + 0.4) % 1) - 0.5) * 3.8,
    height: 0.18 + ((i * 0.56984) % 1) * 2.25,
    speed: 0.7 + ((i * 0.41421) % 1) * 0.4,
    length: 0.24 + ((i * 0.73205) % 1) * 0.48,
  }));
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    map: windTexture(), transparent: true, side: T.DoubleSide, forceSinglePass: true, depthWrite: false, fog: false,
  }), strands.length);
  mesh.name = "GustParticles";
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const transform = new T.Object3D();
  const flow = new T.Vector3(), width = new T.Vector3(), normal = new T.Vector3();
  const basis = new T.Matrix4();

  function update(state: Run, camera: T.PerspectiveCamera, playing: boolean) {
    mesh.visible = playing && state.windTicks > 0 && state.mode !== "fall";
    if (!mesh.visible) return;

    const elapsed = (windDurationTicks - state.windTicks) * STEP;
    flow.set(state.windDirection.x, 0, -state.windDirection.forward);
    camera.getWorldDirection(normal);
    width.crossVectors(flow, normal).normalize();
    normal.crossVectors(flow, width);
    transform.quaternion.setFromRotationMatrix(basis.makeBasis(flow, width, normal));
    strands.forEach((s, i) => {
      const along = (((s.phase + elapsed * s.speed) % 1) - 0.5) * 7;
      transform.position.set(
        flow.x * along - flow.z * s.across + state.lateral,
        s.height + 0.035 * Math.sin(along * 2 + s.phase * Math.PI * 2),
        flow.z * along + flow.x * s.across,
      );
      transform.scale.set(s.length, 0.075, 1);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, update };
}
