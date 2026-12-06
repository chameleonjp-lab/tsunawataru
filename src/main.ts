import "./style.css";
import { createResultShare } from "./result-image";
import { Clock, STEP, fallDuration, direction, step, newRun, startingLean, flockGather, flockReveal, type Run } from "./physics";
import { languages, resolveLang, birdMessage, fallComments, type Lang } from "./i18n";
import { riderSpeech } from "./speech";
import { makeScene, readView } from "./scene";
import { earnedTitle, formatDistance, labels, resultAt, shareURL } from "./progress";
import { surfaceTap, installInputFeedback, startMusic, stopMusic, fanfare, stopFanfare } from "./feedback";
import { createRanking, rankingURL, type SendState } from "./ranking";
import { rankingText } from "./ranking-text";
import { stormSky } from "./storm";
import { installSettings, settingLabels } from "./settings";
import { birdShadows } from "./birds";
import { leanLesson } from "./lean-lesson";
import { rideRewards } from "./ride-rewards";
import { panicLines, rideWords } from "./ride-text";
import rearImage from "./assets/result-rear.webp";
import highImage from "./assets/result-high.webp";
import topImage from "./assets/result-top.webp";
const el = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as E;
const home = el("home"),
  game = el("game"),
  result = el("result"),
  surface = el("surface");
const start = el<HTMLButtonElement>("start"),
  select = el<HTMLSelectElement>("lang");
const key = "tsunawataru.v1.";
function read(k: string) {
  try {
    return localStorage.getItem(key + k);
  } catch {
    return null;
  }
}
function write(k: string, value: string) {
  try {
    localStorage.setItem(key + k, value);
  } catch {
    /* Private storage: use this session's value. */
  }
}
const lesson = leanLesson(el("lesson"));
const rewards = rideRewards(el("ride-notice"), el<HTMLCanvasElement>("best-clouds"));
let lessonSeen = read("leanLesson") === "1", newBest = false;
let cries: string[] = [], cry = 0;
function savedBest() {
  const n = Number(read("bestCm"));
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}
let lang: Lang =
  resolveLang(read("lang") || "") ??
  navigator.languages.map(resolveLang).find((x) => x !== undefined) ??
  "en";
let best = savedBest(),
  screen: "home" | "game" | "result" = "home",
  paused = false,
  graphicsLost = false,
  starting = false,
  failed = false;
let scene: ReturnType<typeof makeScene> | undefined,
  loading: Promise<void> | undefined,
  ready = false;
let state = newRun(),
  prev = { ...state },
  clock = new Clock(),
  last = 0,
  request = 0;
const mouse = matchMedia("(hover: hover) and (pointer: fine)");
function rideInstructions() {
  const [tap, click, goal, fallRule] = languages[lang][2];
  return [mouse.matches ? click : tap, goal, fallRule] as const;
}
function text(idx: number) {
  const value = languages[lang][idx];
  return typeof value === "string" ? value : rideInstructions().join(" ");
}
mouse.addEventListener("change", paintText);
for (const [id, strings] of Object.entries(languages)) {
  const opt = new Option(strings[0], id);
  select.add(opt);
}
const settings = el<HTMLDialogElement>("settings");
const setStorm = stormSky(el("storm-sky"));
const refreshPreview = installSettings(read, write, (canvas, aspect, width, height) =>
  scene?.drawPreview(canvas, aspect, width, height) ?? false);
const birds = birdShadows(el<HTMLCanvasElement>("bird-shadows"), el("instrument"));
const speak = riderSpeech(el("speech"), el("instrument"));
const cameraInputs = Array.from(settings.querySelectorAll<HTMLInputElement>('input[name="view"]'));
let cameraView: ReturnType<typeof readView> = readView(read("view"));
let runView: ReturnType<typeof readView> = cameraView;
const resultViews = {
  rear: { image: rearImage, label: 2 },
  high: { image: highImage, label: 3 },
  top: { image: topImage, label: 8 },
};
for (const input of cameraInputs) {
  input.checked = input.value === cameraView;
  input.onchange = () => {
    cameraView = readView(input.value);
    write("view", cameraView);
    scene?.setView(cameraView);
    refreshPreview();
  };
}
el("settings-open").onclick = () => {
  settings.showModal();
  refreshPreview();
};
installInputFeedback(surface);
const playerName = el<HTMLInputElement>("player-name");
playerName.value = read("name") || "";
playerName.oninput = () => write("name", playerName.value);
let rankingPlay: ReturnType<typeof ranking.begin> | undefined;
let sendState: SendState | undefined;
const ranking = createRanking((id, status) => {
  if (rankingPlay?.id !== id) return;
  sendState = status;
  paintSendStatus();
});
function paintSendStatus() {
  const words = rankingText[lang];
  el("send-feedback").hidden = !sendState;
  el("send-status").textContent = sendState ? words[{ sending: 2, saved: 3, failed: 4 }[sendState]] : "";
  el("send-retry").hidden = sendState !== "failed";
  el("send-retry").textContent = words[5];
}
el("send-retry").onclick = ranking.retry;
function openRanking() {
  const url = new URL(rankingURL);
  url.searchParams.set("lang", lang);
  window.open(url.href, "_blank", "noopener,noreferrer");
}
function openPost(cm?: number) {
  window.open(shareURL(lang, text(1), cm), "_blank", "noopener,noreferrer");
}
el("home-post").onclick = () => openPost();
const resultShare = createResultShare({
  share: el("result-post"),
  options: el("result-share-options"),
  label: el("result-share-label"),
  save: el("result-share-save"),
  intent: el("result-share-intent"),
  status: el("result-share-status"),
});
el("ranking").onclick = openRanking;
el("result-ranking").onclick = openRanking;

const motion = el("motion");
function paintMotion() {
  const label = text(state.mode === "ride" ? 12 : state.mode === "brake" ? 13 : 14);
  const second = Math.round(1 / STEP);
  const warning = state.mode === "brake" && state.brakeTicks >= 3 * second &&
    state.brakeTicks % second < second / 2;
  motion.classList.toggle("stop-warning", warning);
  if (motion.textContent !== label) motion.textContent = label;
}

function paintText() {
  document.documentElement.lang = lang;
  const stateNames = [text(12), text(13), text(14)].join("\n");
  document.querySelectorAll<HTMLElement>(".motion").forEach(label => {
    label.dataset.states = stateNames;
  });
  el("preview-distance").textContent = formatDistance(0, lang);
  select.value = lang;
  playerName.placeholder = rankingText[lang][0];
  playerName.setAttribute("aria-label", rankingText[lang][0]);
  el("name-note").textContent = rankingText[lang][1];
  paintSendStatus();
  settings.querySelectorAll<HTMLElement>("[data-setting]").forEach(label => {
    label.textContent = settingLabels[lang][Number(label.dataset.setting)];
  });
  const ui = labels(lang);
  document.querySelectorAll<HTMLElement>("[data-label]").forEach(e => e.textContent = ui[Number(e.dataset.label)]);
  if (screen === "result") {
    const view = resultViews[runView];
    const image = el<HTMLImageElement>("result-view");
    image.src = view.image;
    image.alt = ui[view.label];
    const distance = formatDistance(state.scoreCm, lang);
    el("total").textContent = distance;
    el("fall-comment").textContent = fallComments[lang][state.brakeTimedOut ? 1 : 0];
    result.style.setProperty("--score-length", String(distance.length));
    el("best-distance").textContent = formatDistance(best, lang);
    const title = earnedTitle(state.scoreCm, lang);
    el("earned").textContent = title;
    resultShare.prepare({
      lang, game: text(1), title, distance, distanceLabel: text(5),
      bestLabel: text(4), best: formatDistance(best, lang), record: newBest,
      comment: fallComments[lang][state.brakeTimedOut ? 1 : 0],
      view: view.image, viewLabel: ui[view.label],
      tier: resultAt(state.scoreCm).tier, intent: shareURL(lang, text(1), state.scoreCm),
    });
  }
  document
    .querySelectorAll<HTMLElement>("[data-t]")
    .forEach((e) => (e.textContent = text(Number(e.dataset.t))));
  el("pause").setAttribute("aria-label", text(10));
  const [action, goal, fallRule] = rideInstructions();
  el("instructions").replaceChildren(action, document.createElement("br"), goal, document.createElement("br"), fallRule);
  surface.setAttribute("aria-label", text(2));
  el("gauge").setAttribute("aria-label", text(15));
  el("load").hidden = !starting && !failed;
  el("loading-text").hidden = !starting;
  el("retry-load").hidden = !failed;
  el("preview-retry").hidden = !failed;
  el("preview-loading").hidden = failed;
  paintMotion();
}
select.addEventListener("change", () => {
  lang = select.value as Lang;
  write("lang", lang);
  paintText();
});
function changeScreen(next: typeof screen) {
  screen = next;
  if (next !== "result") resultShare.clear();
  birds.clear();
  lesson.hide();
  speak();
  setStorm(next === "result" && resultAt(state.scoreCm).storm);
  document.body.className = next;
  home.hidden = next !== "home";
  game.hidden = next !== "game";
  result.hidden = next !== "result";
  scene?.resize();
  paintText();
}
async function prepare() {
  if (ready) return;
  if (!loading)
    loading = (async () => {
      scene ??= makeScene(el("world"), el("alps"), el("next-alps"));
      scene.setView(cameraView);
      await scene.prepare();
      ready = true;
      refreshPreview();
    })().finally(() => {
      loading = undefined;
    });
  await loading;
}
function clearTime() {
  clock.resetPending();
  last = performance.now();
  prev = { ...state };
}
function interrupt() {
  if (screen !== "game") return;
  stopMusic();
  stopFanfare();
  paused = true;
  speak();
  el("paused").hidden = false;
  clearTime();
}
function syncButtons() {
  start.disabled = starting || graphicsLost;
  playerName.disabled = starting;
  el<HTMLButtonElement>("settings-open").disabled = starting;
  el<HTMLButtonElement>("ranking").disabled = starting;
  el<HTMLButtonElement>("retry-load").disabled = starting || graphicsLost;
  el<HTMLButtonElement>("again").disabled = graphicsLost;
  el<HTMLButtonElement>("resume").disabled = graphicsLost;
}
function resume() {
  if (screen !== "game" || document.hidden || graphicsLost || scene?.isContextLost()) return;
  if (!lesson.active) startMusic();
  paused = false;
  el("paused").hidden = true;
  clearTime();
  schedule();
}
async function begin() {
  if (starting || graphicsLost || screen === "game") return;
  stopFanfare();
  startMusic(true);
  starting = true;
  failed = false;
  syncButtons();
  paintText();
  try {
    await prepare();
    state = Object.assign(newRun(), startingLean());
    runView = cameraView;
    best = Math.max(best, savedBest());
    rewards.reset(best);
    cries = panicLines(lang);
    newBest = false;
    prev = { ...state };
    clock = new Clock();
    blinkStart = 0;
    rimBlinkStart = 0;
    paintGauge(state);
    paused = false;
    el("paused").hidden = true;
    changeScreen("game");
    clearTime();
    scene!.draw(state, "game");
    sendState = undefined;
    rankingPlay = ranking.begin(playerName.value.trim());
    el("meters").textContent = formatDistance(0, lang);
    if (document.hidden || graphicsLost) interrupt();
    else schedule();
  } catch {
    stopMusic();
    failed = true;
    changeScreen("home");
  } finally {
    starting = false;
    syncButtons();
    paintText();
  }
}
function saveRun() {
  best = Math.max(best, savedBest());
  newBest = state.scoreCm > best;
  best = Math.max(best, state.scoreCm);
  write("bestCm", String(best));
  if (rankingPlay) ranking.finish(rankingPlay, state.scoreCm);
}
function finish() {
  stopMusic();
  result.dataset.tier = String(resultAt(state.scoreCm).tier);
  el("result").querySelector(".resultcard")!.classList.toggle("record", newBest);
  if (newBest) fanfare(true);
  changeScreen("result");
  scene?.draw(state, "result");
  el("again").focus({ preventScroll: true });
  result.scrollTop = 0;
}
// Count simulation ticks so pausing and dropping display frames preserve the phase.
function blinkTicks(cm: number) {
  if (cm >= 200_000) return Math.round(0.4 / STEP);
  if (cm >= 150_000) return Math.round(0.3 / STEP);
  if (cm >= 100_000) return Math.round(0.2 / STEP);
  return 0;
}
const dot = el("dot"), gauge = el("gauge");
let blinkStart = 0, rimBlinkStart = 0;
const rimBlinkCm = 150_000;
function paintGauge(shown: Run) {
  const cm = shown.scoreCm;
  const falling = shown.mode === "fall";
  gauge.classList.toggle("half-ring", cm >= 50_000 && cm < 100_000);
  gauge.classList.toggle("no-ring", cm >= 100_000);
  const rimSeconds = Math.floor((clock.tick - rimBlinkStart) * STEP);
  gauge.classList.toggle("falling", falling);
  gauge.classList.toggle("rim-off", !falling && cm >= rimBlinkCm && rimSeconds % 2 === 1);
  const shake = !falling && shown.shakeTicks > 0;
  gauge.classList.toggle("shaking", shake);
  const amplitude = 2 + Math.max(0, Math.min(2, (cm - 25000) / 37500));
  gauge.style.setProperty("--shake", (shake ? Math.sin(shown.shakeTicks * 0.27) * amplitude : 0) + "px");
  const period = blinkTicks(shown.scoreCm);
  dot.hidden = period > 0 && Math.floor((clock.tick - blinkStart) / period) % 2 === 1;
  const rate = Math.hypot(shown.rollRate, shown.pitchRate);
  const strength = Math.min(1, rate / (Math.PI / 6));
  const tail = 7 * strength / (rate || 1);
  dot.style.background = `hsl(${152 - 148 * strength} 60% 36%)`;
  dot.style.boxShadow = `${-tail * shown.rollRate}px ${tail * shown.pitchRate}px 2px currentColor`;
  // Use one radius for every direction so a diagonal lean cannot cross the rim early.
  const atRim = falling && !shown.brakeTimedOut;
  const uprightSlip = atRim && shown.roll === 0 && shown.pitch === 0;
  const horizontal = uprightSlip ? Math.sign(shown.lateral) : shown.roll;
  const lean = Math.hypot(horizontal, shown.pitch);
  const reach = atRim ? 1 : Math.tanh(lean * 4);
  const scale = lean > 0 ? reach / lean : 0;
  dot.style.transform = `translate(calc(${horizontal * scale} * var(--dot-travel)), calc(${-shown.pitch * scale} * var(--dot-travel)))`;
}
function frame(now: number) {
  request = 0;
  if (screen !== "game" || paused || lesson.active || document.hidden) return;
  if (graphicsLost || scene?.isContextLost()) {
    interrupt();
    return;
  }
  clock.advance((now - last) / 1000, (taps) => {
    prev = { ...state };
    step(state, taps);
    if (prev.scoreCm < rimBlinkCm && state.scoreCm >= rimBlinkCm) rimBlinkStart = clock.tick;
    if (blinkTicks(prev.scoreCm) !== blinkTicks(state.scoreCm)) blinkStart = clock.tick;
    if (state.mode === "brake" && (state.brakeTicks === 1 || state.brakeTicks % 120 === 0)) {
      cry = (cry + 1 + Math.floor(Math.random() * (cries.length - 1))) % cries.length;
    }
    rewards.update(prev.scoreCm, state, lang);
    if (prev.mode !== "fall" && state.mode === "fall") saveRun();
    if (!lessonSeen && lesson.show(state, rideWords[lang][0])) {
      stopMusic();
      return false;
    }
  });
  last = now;
  const shown = { ...state },
    alpha = Math.min(1, clock.accumulator / STEP);
  if (prev.mode === state.mode && !lesson.active) {
    const keys = [
      "roll",
      "pitch",
      "lateral",
      "distance",
      "wheel",
      "fallTime",
    ] as const;
    for (const k of keys) shown[k] = prev[k] + (state[k] - prev[k]) * alpha;
  }
  scene!.draw(shown, "game", clock.tick * STEP + clock.accumulator);
  el("meters").textContent = formatDistance(state.scoreCm, lang);
  paintGauge(shown);
  paintMotion();
  drawHazards();
  if (state.fallTime + 1e-10 >= fallDuration) {
    finish();
    return;
  }
  if (!lesson.active) schedule();
}
function drawHazards() {
  const riding = state.mode !== "fall";
  birds.draw(riding ? state.flockAge : -1, state.flockStage);
  const hidden = state.flockAge >= flockGather && state.flockAge < flockReveal;
  const dark = riding && state.darkTicks > 0;
  document.body.classList.toggle("blackout", dark);
  rewards.draw(dark);
  const message = dark ? rideWords[lang][1] : hidden ? birdMessage[lang] : state.mode === "brake" ? cries[cry] : undefined;
  if (riding && !paused && message) speak(message, scene?.projectMouth());
  else speak();
}
function schedule() {
  if (!request) request = requestAnimationFrame(frame);
}
surface.addEventListener("pointerdown", (e) => {
  if (
    !e.isPrimary ||
    e.button !== 0 ||
    screen !== "game" ||
    paused ||
    state.mode === "fall"
  )
    return;
  e.preventDefault();
  const r = surface.getBoundingClientRect();
  surfaceTap(e, r);
  const dir = direction(
    e.clientX - r.left,
    e.clientY - r.top,
    r.width,
    r.height,
  );
  if (lesson.active) {
    if (!dir || !lesson.accepts(dir)) return;
    lesson.hide();
    lessonSeen = true;
    write("leanLesson", "1");
    clearTime();
    startMusic();
    schedule();
  }
  if (dir)
    clock.queue.push({
      at:
        clock.tick * STEP +
        clock.accumulator +
        Math.min(0.25, Math.max(0, (e.timeStamp - last) / 1000)),
      dir,
    });
});
start.onclick = begin;
el("retry-load").onclick = begin;
el("again").onclick = begin;
el("back").onclick = () => {
  stopFanfare();
  changeScreen("home");
  scene?.draw(newRun(), "home");
  start.focus();
};
el("pause").onclick = interrupt;
el("resume").onclick = resume;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { stopMusic(); stopFanfare(); interrupt(); }
});
window.addEventListener("pagehide", () => { stopMusic(); interrupt(); });
let landscape = innerWidth > innerHeight;
window.addEventListener("resize", () => {
  const horizontal = innerWidth > innerHeight;
  if (horizontal !== landscape) interrupt();
  landscape = horizontal;
  scene?.resize();
  if (screen === "game") drawHazards();
  if (ready) scene!.draw(screen === "home" ? newRun() : state, screen, clock.tick * STEP + clock.accumulator);
});
window.addEventListener("orientationchange", interrupt);
window.addEventListener("storage", (ev) => {
  if (ev.key === key + "bestCm") {
    best = Math.max(best, savedBest());
    paintText();
  }
});
el("world").addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  graphicsLost = true;
  refreshPreview();
  syncButtons();
  interrupt();
});
el("world").addEventListener("webglcontextrestored", () => {
  // Three.js also receives this event. Redraw after it has rebuilt its renderer.
  requestAnimationFrame(() => {
    if (!scene || scene.isContextLost()) return;
    if (ready) scene.draw(screen === "home" ? newRun() : state, screen, clock.tick * STEP + clock.accumulator);
    if (scene.isContextLost()) return;
    graphicsLost = false;
    refreshPreview();
    syncButtons();
  });
});
paintText();
async function prepareHome() {
  failed = false;
  paintText();
  try {
    await prepare();
  } catch {
    if (!ready && screen === "home") {
      failed = true;
      paintText();
      refreshPreview();
    }
  }
}
el("preview-retry").onclick = prepareHome;
void prepareHome();
