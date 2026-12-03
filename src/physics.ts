// Metres, seconds and radians. Positive lean is right / forward.
export const STEP = 1 / 60;
const rad = Math.PI / 180;
export const tuning = Object.freeze({
  radius: 0.26,
  tyreWidth: 0.045,
  ropeRadius: 0.0175,
  mass: 75,
  height: 0.98,
  gravity: 9.81,
  rotationalInertia: 310,
  damping: 1.3,
  impulse: 0.19,
  friction: 0.32,
  speed: 1.45,
  stopAngle: 10 * rad,
  stopRate: 30 * rad,
  resumeAngle: 6 * rad,
  resumeRate: 15 * rad,
  resumeTime: 0.12,
  fallAngle: 38 * rad,
});
export type Direction = { x: number; forward: number };
// The same milestone has the same wind for every run.
const windDirections: readonly Direction[] = [
  { x: 0, forward: -1 }, { x: 1, forward: 0 },
  { x: -0.8, forward: 0.6 }, { x: -1, forward: 0 },
  { x: 0, forward: 1 }, { x: 0.8, forward: -0.6 },
  { x: 0.8, forward: 0.6 }, { x: -0.8, forward: -0.6 },
];
const firstWindCm = 15_000;
const windSpacingCm = 6_500;
export const windDurationTicks = Math.round(3 / STEP);
const windAcceleration = 0.24;
export const flockGather = 45, flockReveal = flockGather + 120, flockEnd = flockReveal + 39;
const windAllowed = flockReveal + 120;

export type Mode = "ride" | "brake" | "fall";
export function newRun() {
  return {
    roll: 2.1 * rad,
    pitch: -1.35 * rad,
    rollRate: 0,
    pitchRate: 0,
    lateral: 0,
    lateralRate: 0,
    mode: "ride" as Mode,
    stableTime: 0,
    origin: 0,
    local: 0,
    distance: 0,
    wheel: 0,
    speed: 0,
    scoreCm: 0,
    fallTime: 0,
    windTicks: 0,
    windDirection: windDirections[0],
    pendingWind: -1,
    pendingFlock: 0,
    flockStage: 0,
    flockAge: -1,
  };
}
export type Run = ReturnType<typeof newRun>;

// One simulation clock owns bird visibility, wind force and the post-reveal interval.
export function advanceHazards(s: Run, previousCm: number) {
  if (s.windTicks > 0) s.windTicks--;
  if (s.flockAge >= 0 && ++s.flockAge >= windAllowed) s.flockAge = -1;
  const flockStage = Math.floor(s.scoreCm / 5_000);
  if (flockStage >= 2 && previousCm < flockStage * 5_000) s.pendingFlock = flockStage;
  const windStage = Math.floor((s.scoreCm - firstWindCm) / windSpacingCm);
  if (windStage >= 0 && previousCm < firstWindCm + windStage * windSpacingCm) s.pendingWind = windStage;
  if (s.windTicks || s.flockAge >= 0) return;
  if (s.pendingFlock) {
    s.flockStage = s.pendingFlock;
    s.pendingFlock = 0;
    s.flockAge = 0;
  } else if (s.pendingWind >= 0) {
    s.windDirection = windDirections[s.pendingWind % windDirections.length];
    s.pendingWind = -1;
    s.windTicks = windDurationTicks;
  }
}
// Viewed along the rope, the tyre's centreline projects to a tilted segment.
// Its lower end and the rope axis are one tube radius + one rope radius apart at contact.
export function tyreContact(roll: number, pitch: number, lateral: number) {
  const tube = tuning.tyreWidth / 2;
  const span = tube + tuning.ropeRadius;
  const offset = tuning.radius * Math.cos(pitch) - (tuning.radius - tube);
  const dx = lateral + offset * Math.sin(roll);
  const heightSquared = span * span - dx * dx;
  const dy = Math.sqrt(Math.max(0, heightSquared));
  return {
    lift: dy - tuning.ropeRadius - offset * Math.cos(roll),
    supported: heightSquared > 0 && dx * Math.sin(roll) + dy * Math.cos(roll) >= 0,
  };
}
export function direction(
  x: number,
  y: number,
  w: number,
  h: number,
): Direction | null {
  if (w <= 0 || h <= 0 || x < 0 || y < 0 || x > w || y > h) return null;
  const dx = x / (w / 2) - 1,
    dy = 1 - y / (h / 2),
    length = Math.hypot(dx, dy);
  return length < 0.08 ? null : { x: dx / length, forward: dy / length };
}
export function step(s: Run, taps: readonly Direction[] = []) {
  if (s.mode === "fall") {
    s.fallTime += STEP;
    return;
  }
  const inWind = s.windTicks > 0;
  if (taps.length) {
    const stage = Math.floor(s.scoreCm / 10_000);
    const impulse = tuning.impulse * (1.1 ** stage) * (inWind ? 0.5 : 1);
    if (!Number.isFinite(impulse)) {
      s.mode = "fall";
      return;
    }
    for (const tap of taps) {
      s.rollRate += impulse * tap.x;
      s.pitchRate += impulse * tap.forward;
    }
  }
  if (inWind) {
    s.rollRate += windAcceleration * s.windDirection.x * STEP;
    s.pitchRate += windAcceleration * s.windDirection.forward * STEP;
  }
  const gravityTorque =
    (tuning.mass * tuning.gravity * tuning.height) / tuning.rotationalInertia *
    (inWind || (s.flockAge >= 0 && s.flockAge < flockEnd) ? 1 : 1.2);
  const pedalLoad = s.mode === "ride" ? 1 : 0;
  s.rollRate +=
    (gravityTorque * Math.sin(s.roll) -
      tuning.damping * s.rollRate +
      0.11 * Math.cos(s.wheel) * pedalLoad) *
    STEP;
  s.pitchRate +=
    (gravityTorque * Math.sin(s.pitch) -
      tuning.damping * s.pitchRate +
      0.047 * Math.sin(2 * s.wheel) * pedalLoad) *
    STEP;
  s.roll += s.rollRate * STEP;
  s.pitch += s.pitchRate * STEP;
  // A powerful tap can pass the fall angle within one tick, even completing a turn.
  if (Math.abs(s.roll) >= tuning.fallAngle || Math.abs(s.pitch) >= tuning.fallAngle) {
    s.mode = "fall";
    return;
  }
  const angle = Math.acos(Math.min(1, Math.cos(s.pitch) * Math.cos(s.roll)));
  const rate = Math.hypot(s.rollRate, s.pitchRate);
  const lateralLoad = tuning.gravity * Math.sin(s.roll);
  const grip = tuning.friction * tuning.gravity * Math.cos(angle);
  // Static friction holds until the load exceeds grip. Kinetic friction opposes slip.
  const trial = s.lateralRate + lateralLoad * STEP;
  s.lateralRate =
    Math.sign(trial) * Math.max(0, Math.abs(trial) - Math.max(0, grip) * STEP);
  s.lateral += s.lateralRate * STEP;
  if (
    angle >= tuning.fallAngle ||
    !tyreContact(s.roll, s.pitch, s.lateral).supported
  ) {
    s.mode = "fall";
    return;
  }
  if (angle >= tuning.stopAngle || rate >= tuning.stopRate) {
    s.mode = "brake";
    s.stableTime = 0;
  }
  if (s.mode === "brake") {
    s.stableTime =
      angle <= tuning.resumeAngle && rate <= tuning.resumeRate
        ? s.stableTime + STEP
        : 0;
    if (s.stableTime + 1e-12 >= tuning.resumeTime) s.mode = "ride";
  }
  s.speed =
    s.mode === "ride" ? Math.min(tuning.speed, s.speed + 2.0 * STEP) : 0;
  const advance = s.speed * STEP;
  s.local += advance;
  if (s.local >= 32) {
    s.local -= 32;
    s.origin += 32;
  }
  s.distance = Math.max(s.distance, s.origin + s.local);
  const previousCm = s.scoreCm;
  s.scoreCm = Math.floor(s.distance * 100);
  advanceHazards(s, previousCm);
  s.wheel += advance / tuning.radius;
}
export type TimedTap = { at: number; dir: Direction };
export class Clock {
  tick = 0;
  accumulator = 0;
  queue: TimedTap[] = [];
  resetPending() {
    this.accumulator = 0;
    this.queue = [];
  }
  advance(dt: number, update: (taps: Direction[]) => void) {
    this.accumulator += Math.min(0.25, Math.max(0, dt));
    while (this.accumulator + 1e-10 >= STEP) {
      const end = ++this.tick * STEP;
      let n = 0;
      while (n < this.queue.length && this.queue[n].at <= end + 1e-10) n++;
      update(this.queue.splice(0, n).map((e) => e.dir));
      this.accumulator = Math.max(0, this.accumulator - STEP);
    }
  }
}
