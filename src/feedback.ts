const music = new Audio();
music.loop = true;
music.preload = "none";
music.src = new URL("audio/ring-of-fortune.mp3", document.baseURI).href;
export function startMusic(restart = false) {
  if (restart) music.currentTime = 0;
  void music.play().catch(() => {});
}
export function stopMusic() {
  music.pause();
}

let context: AudioContext | undefined;
function playTap() {
  try {
    context ??= new AudioContext();
    if (context.state !== "running") void context.resume().catch(() => {});
    const t = context.currentTime;
    const tone = context.createOscillator(),
      gain = context.createGain();
    tone.type = "sine";
    tone.frequency.setValueAtTime(740, t);
    tone.frequency.exponentialRampToValueAtTime(470, t + 0.065);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.1, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    tone.connect(gain).connect(context.destination);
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
export function installInputFeedback(surface: HTMLElement) {
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element))
        return;
      if (
        !e.target.closest("#surface, button, a, select, input, #settings label")
      )
        return;
      playTap();
      const ring = document.createElement("i");
      ring.className = "tap-ring";
      ring.setAttribute("aria-hidden", "true");
      ring.style.left = e.clientX + "px";
      ring.style.top = e.clientY + "px";
      (document.querySelector("dialog[open]") || document.body).append(ring);
      window.setTimeout(() => ring.remove(), 400);
    },
    true,
  );
  // Touch activation is granted on release in browsers that defer audio at press time.
  document.addEventListener(
    "pointerup",
    () => {
      if (context && context.state !== "running")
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
  // iOS decides on history navigation at touchstart, before the first touchmove.
  document.addEventListener(
    "touchstart",
    (e) => {
      const x = e.changedTouches[0]?.clientX;
      if (
        surface.contains(e.target as Node) ||
        e.touches.length > 1 ||
        x < 20 ||
        x > innerWidth - 20
      )
        cancel(e);
    },
    { capture: true, passive: false },
  );
}
