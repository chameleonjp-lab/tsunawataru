const music = document.querySelector<HTMLAudioElement>("#ride-music")!;
let effectsEnabled = true;
let effectsOutput: GainNode | undefined;
export function enableEffects(enabled: boolean) {
  effectsEnabled = enabled;
  if (effectsOutput) effectsOutput.gain.value = enabled ? 1 : 0;
}
export function enableMusic(enabled: boolean) {
  music.muted = !enabled;
  if (!enabled) stopMusic();
}
export function startMusic(restart = false) {
  if (music.muted) return;
  if (restart) music.currentTime = 0;
  void music.play().catch(() => {});
}
export function stopMusic() {
  music.pause();
}

let context: AudioContext | undefined;
function output() {
  context ??= new AudioContext();
  if (context.state !== "running") void context.resume().catch(() => {});
  if (!effectsOutput) {
    effectsOutput = context.createGain();
    effectsOutput.connect(context.destination);
  }
  return { context, effectsOutput };
}
function playTap(from: number, to: number) {
  if (!effectsEnabled) return;
  try {
    const { context, effectsOutput } = output();
    const t = context.currentTime;
    const tone = context.createOscillator(),
      gain = context.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(from, t);
    tone.frequency.exponentialRampToValueAtTime(to, t + 0.065);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.1, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    tone.connect(gain).connect(effectsOutput);
    tone.onended = () => {
      gain.disconnect();
      tone.disconnect();
    };
    tone.start(t);
    tone.stop(t + 0.08);
  } catch {
    /* Sound is optional when the output device is unavailable. */
  }
}
function markTap(e: PointerEvent) {
  const ring = document.createElement("i");
  ring.className = "tap-ring";
  ring.setAttribute("aria-hidden", "true");
  ring.style.left = e.clientX + "px";
  ring.style.top = e.clientY + "px";
  (document.querySelector("dialog[open]") || document.body).append(ring);
  window.setTimeout(() => ring.remove(), 400);
}

export function surfaceTap(e: PointerEvent, rect: DOMRect) {
  const x = e.clientX - rect.left - rect.width / 2;
  const y = e.clientY - rect.top - rect.height / 2;
  // Axis ties use right/bottom. The centre keeps the neutral control sound.
  if (x === 0 && y === 0) playTap(740, 470);
  else if (y < 0 && x >= 0) playTap(880, 1320);
  else if (x >= 0) playTap(440, 330);
  else if (y >= 0) playTap(294, 196);
  else playTap(587, 880);
  markTap(e);
}
export function installInputFeedback(surface: HTMLElement) {
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element))
        return;
      if (
        !e.target.closest("button, a, select, input, #settings label")
      )
        return;
      if (!e.target.closest("#effects-control")) playTap(740, 470);
      markTap(e);
    },
    true,
  );
  // Touch activation is granted on release in browsers that defer audio at press time.
  document.addEventListener(
    "pointerup",
    () => {
      if (effectsEnabled && context && context.state !== "running")
        void context.resume().catch(() => {});
    },
    true,
  );
  const cancel = (e: Event) => {
    if (e.cancelable) e.preventDefault();
  };
  for (const event of [
    "contextmenu",
    "selectstart",
    "gesturestart",
    "gesturechange",
    "gestureend",
    "dblclick",
  ]) {
    document.addEventListener(event, cancel, { capture: true, passive: false });
  }
  // Intercept edge gestures on the first contact, but let native buttons receive taps.
  document.addEventListener(
    "touchstart",
    (e) => {
      const x = e.changedTouches[0]?.clientX;
      const atEdge = x < 20 || x > innerWidth - 20;
      const control = e.target instanceof Element && e.target.closest("button, a, select, input, label");
      if (surface.contains(e.target as Node) || e.touches.length > 1 || (atEdge && !control)) cancel(e);
    },
    { capture: true, passive: false },
  );
}

const fanfareTones = new Set<OscillatorNode>();
export function stopFanfare() {
  for (const tone of fanfareTones) tone.stop();
  fanfareTones.clear();
}
export function fanfare(long = false) {
  stopFanfare();
  if (!effectsEnabled) return;
  try {
    const { context, effectsOutput } = output();
    const notes = long ? [523, 659, 784, 1047, 880, 988, 1175, 1047] : [659, 784, 1047];
    const beat = long ? 0.45 : 0.14;
    notes.forEach((hz, i) => {
      const tone = context.createOscillator(), gain = context.createGain();
      const t = context.currentTime + i * beat;
      const end = t + (long && i === notes.length - 1 ? 4 - i * beat : beat);
      tone.type = "triangle";
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.13, t + 0.022);
      gain.gain.exponentialRampToValueAtTime(0.001, end);
      tone.connect(gain).connect(effectsOutput);
      fanfareTones.add(tone);
      tone.onended = () => { fanfareTones.delete(tone); gain.disconnect(); tone.disconnect(); };
      tone.start(t);
      tone.stop(end);
    });
  } catch { /* Continue the visual celebration if audio is unavailable. */ }
}
