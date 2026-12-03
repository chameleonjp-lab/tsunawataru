import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mountRider } from "./rider";
import { newRun, type Run } from "./physics";
import { cloudDigits } from "./clouds";
import { landscapeLayers, paintAlps } from "./landscape";
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const modelURL = (name: string) =>
  new URL("models/" + name + ".glb", document.baseURI).href;
const loader = new GLTFLoader();
export async function loadRig(low: boolean) {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = window.setTimeout(() => controller.abort(), 15_000);
  async function load(name: string) {
    const url = modelURL(name);
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("Model load failed: " + response.status);
    return loader.parseAsync(await response.arrayBuffer(), new URL(".", url).href);
  }
  // A late decode belongs to this attempt only. Never install its rig after retry.
  const expired = new Promise<never>((_, reject) =>
    signal.addEventListener("abort", () => reject(new Error("Model load timed out")), { once: true }),
  );
  try {
    const [bike, rider] = await Promise.race([
      Promise.all([load("unicycle"), load(low ? "rider-low" : "rider")]),
      expired,
    ]);
    return mountRider(bike.scene, rider.scene);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
export function readView(value: string | null) {
  return value === "high" || value === "top" ? value : "rear";
}
export function makeScene(
  canvas: HTMLCanvasElement,
  background: HTMLCanvasElement,
  nextBackground: HTMLCanvasElement,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(39, 1, 0.05, 150);
  scene.fog = new T.FogExp2(0xe8c3a0, 0.022);
  scene.add(new T.HemisphereLight(0xfff2d8, 0x729492, 2.3));
  const sun = new T.DirectionalLight(0xffddaf, 2.8);
  sun.position.set(3, 5, -3);
  scene.add(sun);
  const fill = new T.DirectionalLight(0xfff2e7, 1.35);
  fill.position.set(-2, 3, 4);
  scene.add(fill);
  const cableCanvas = document.createElement("canvas");
  cableCanvas.width = 96;
  cableCanvas.height = 64;
  const ctx = cableCanvas.getContext("2d")!;
  ctx.fillStyle = "#a48050";
  ctx.fillRect(0, 0, 96, 64);
  for (let i = -80; i < 170; i += 16) {
    ctx.strokeStyle = "#5b4931";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 48, 64);
    ctx.stroke();
    ctx.strokeStyle = "#e8c28a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(i + 4, 0);
    ctx.lineTo(i + 52, 64);
    ctx.stroke();
  }
  const tex = new T.CanvasTexture(cableCanvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(1, 512);
  const rope = new T.Mesh(
    new T.CylinderGeometry(0.0175, 0.0175, 128, 16),
    new T.MeshStandardMaterial({ map: tex, roughness: 0.92 }),
  );
  rope.material.allowOverride = false;
  rope.rotation.x = Math.PI / 2;
  rope.position.set(0, -0.0175, -46);
  scene.add(rope);
  const markers = new T.Group();
  scene.add(markers);
  const bandGeo = new T.CylinderGeometry(0.02, 0.02, 0.074, 10),
    brass = new T.MeshStandardMaterial({
      color: 0xe9aa56,
      metalness: 0.3,
      roughness: 0.46,
    });
  brass.allowOverride = false;
  for (let i = 0; i < 24; i++) {
    const m = new T.Mesh(bandGeo, brass);
    m.rotation.x = Math.PI / 2;
    m.position.set(0, -0.0175, 10 - i * 5);
    markers.add(m);
  }
  let rig: Awaited<ReturnType<typeof loadRig>> | undefined;
  const landscape = landscapeLayers(background, nextBackground);
  const clouds = cloudDigits();
  scene.add(clouds.points);
  let cameraView: ReturnType<typeof readView> = "rear";
  let lastScreen = "home";
  function view(home: boolean) {
    const tall = camera.aspect < 0.9;
    if (home) {
      camera.fov = tall ? 36 : 33;
      camera.up.set(0, 1, 0);
      camera.position.set(
        tall ? 3.1 : 3.65,
        tall ? 1.78 : 1.85,
        tall ? -3.2 : -3.05,
      );
      const fullBackdrop = canvas.clientWidth === innerWidth && canvas.clientHeight === innerHeight;
      camera.lookAt(fullBackdrop ? v(0.9, 0.97, 1.05) : v(0, 0.98, 0));
      camera.updateProjectionMatrix();
    } else {
      setRideCamera(camera);
    }
  }
  function setRideCamera(camera: T.PerspectiveCamera) {
    const tall = camera.aspect < 0.9;
    camera.fov = tall ? 44 : 37;
    camera.up.set(0, 1, 0);
    if (cameraView === "top") {
      // Forward is world -Z. Set an explicit screen-up when looking straight down.
      camera.up.set(0, 0, -1);
      const halfFov = T.MathUtils.degToRad(camera.fov / 2);
      // Fit outstretched hands across the shorter portrait dimension.
      const height = Math.max(4.65, 2.1 + 1.08 / (Math.tan(halfFov) * camera.aspect));
      camera.position.set(0, height, 0);
      camera.lookAt(0, 0, 0);
    } else if (cameraView === "high") {
      camera.position.set(tall ? 1.15 : 1.45, tall ? 4.1 : 3.85,
        tall ? Math.max(4.15, 2.36 / camera.aspect) : 4.0);
      camera.lookAt(0, 0.96, -0.55);
    } else {
      camera.position.set(
        0,
        tall ? 2.08 : 1.96,
        tall ? Math.max(4.2, 2.36 / camera.aspect) : 4.05,
      );
      camera.lookAt(0, 0.93, -0.65);
    }
    camera.updateProjectionMatrix();
  }
  const previewCamera = new T.PerspectiveCamera(39, 1, camera.near, camera.far);
  const silhouette = new T.MeshBasicMaterial({ color: 0x315551, fog: false });
  function drawPreview(target: HTMLCanvasElement, aspect: number, width: number, height: number) {
    if (!rig || renderer.getContext().isContextLost()) return false;
    previewCamera.aspect = aspect;
    setRideCamera(previewCamera);
    paintAlps(target, width, height, 0, cameraView === "top");
    const ctx = target.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(244,240,219,0.57)";
    ctx.fillRect(0, 0, target.width, target.height);
    // Settings are opened from home, where the rig is already in its starting pose.
    // Copy this one frame synchronously and restore the home canvas before presentation.
    const material = scene.overrideMaterial;
    try {
      scene.overrideMaterial = silhouette;
      renderer.render(scene, previewCamera);
      ctx.drawImage(canvas, 0, 0, target.width, target.height);
    } finally {
      scene.overrideMaterial = material;
      renderer.render(scene, camera);
    }
    return true;
  }
  let lastDistance = 0;
  const mouthPoint = v(), fallFocus = v();
  function projectMouth() {
    if (!rig) return;
    rig.mouth.getWorldPosition(mouthPoint).project(camera);
    return { x: (1 + mouthPoint.x) * canvas.clientWidth / 2,
      y: (1 - mouthPoint.y) * canvas.clientHeight / 2 };
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    view(lastScreen === "home");
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65, Math.sqrt(3_000_000 / (w * h))));
    renderer.setSize(w, h, false);
    landscape.resize(w, h);
    landscape.show(lastScreen === "home" ? 0 : lastDistance, lastScreen !== "home" && cameraView === "top");
  }
  resize();
  function draw(s: Run, screen: string, time = 0) {
    if (!rig) return;
    if (lastScreen !== screen) {
      lastScreen = screen;
      view(screen === "home");
    }
    const falling = screen === "game" && s.mode === "fall";
    const fallTime = falling ? s.fallTime * 0.62 : s.fallTime;
    rig.pose(falling ? { ...s, fallTime } : s);
    if (falling) {
      setRideCamera(camera);
      rig.pelvis.getWorldPosition(fallFocus);
      // Keep the falling body and the rope together in a narrow portrait frame.
      const follow = T.MathUtils.smoothstep(fallTime, 0, 0.32);
      camera.position.x += fallFocus.x * 0.75 * follow;
      camera.position.z += fallFocus.z * 0.65 * follow;
      camera.position.y -= 4.1 * fallTime * fallTime;
    }
    const d = s.distance;
    lastDistance = d;
    landscape.show(d, screen !== "home" && cameraView === "top");
    if (screen === "game") clouds.update(s.scoreCm, time, camera, rig.head);
    else clouds.points.visible = false;
    if (screen === "game" && s.darkTicks > 0 && !falling) clouds.points.visible = false;
    markers.position.z = d % 5;
    tex.offset.y = -(d % 0.25) / 0.25;
    renderer.render(scene, camera);
  }
  return {
    resize,
    draw,
    drawPreview,
    projectMouth,
    setView(value: typeof cameraView) { cameraView = value; view(lastScreen === "home"); },
    isContextLost: () => renderer.getContext().isContextLost(),
    async prepare() {
      if (!rig) {
        rig = await loadRig(matchMedia("(pointer: coarse)").matches);
        scene.add(rig.root);
      }
      draw(newRun(), "home");
    },
  };
}
