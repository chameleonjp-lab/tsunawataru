import test from "node:test";
import assert from "node:assert/strict";
import {
  newRun,
  startingLean,
  step,
  direction,
  Clock,
  STEP,
  tuning,
  advanceHazards,
} from "../src/physics.ts";
test("eight directions preserve signs, strength and momentum in both orientations", () => {
  for (const [w, h] of [
    [402, 700],
    [700, 402],
  ])
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1]) {
        const dir = direction(
          ((1 + x * 0.7) * w) / 2,
          ((1 - y * 0.7) * h) / 2,
          w,
          h,
        );
        if (!x && !y) {
          assert.equal(dir, null);
          continue;
        }
        assert.ok(Math.abs(Math.hypot(dir.x, dir.forward) - 1) < 1e-9);
        const s = { ...newRun(), roll: x * 0.08, pitch: y * 0.08 },
          neutral = { ...s },
          right = { ...s },
          wrong = { ...s };
        step(neutral);
        step(right, [{ x: -dir.x, forward: -dir.forward }]);
        step(wrong, [dir]);
        const projection = (q) => q.rollRate * x + q.pitchRate * y;
        assert.ok(projection(right) < projection(neutral));
        assert.ok(projection(wrong) > projection(neutral));
        assert.ok(Math.hypot(right.roll, right.pitch) > 0.04);
      }
});
test("tap growth is linear to 500 m, capped for all distances and reset on replay", () => {
  for (const [cm, factor] of [[0, 1], [9999, 1], [10000, 1.05], [19999, 1.05], [20000, 1.1], [30000, 1.15], [50000, 1.25], [110000, 1.25], [1e12, 1.25]]) {
    const start = { ...newRun(), scoreCm: cm, distance: cm / 100 };
    const neutral = { ...start }, tapped = { ...start };
    step(neutral);
    step(tapped, [{ x: 0.6, forward: -0.8 }]);
    assert.equal(tapped.mode, "ride");
    const change = tuning.impulse * factor * (1 - tuning.damping * STEP);
    assert.ok(Math.abs(tapped.rollRate - neutral.rollRate - change * 0.6) < 1e-12);
    assert.ok(Math.abs(tapped.pitchRate - neutral.pitchRate + change * 0.8) < 1e-12);
  }
  assert.equal(newRun().scoreCm, 0);
});
test("braking freezes travel and pedals; eight stable steps are needed to restart", () => {
  const s = { ...newRun(), pitch: 0.19 };
  step(s);
  assert.equal(s.mode, "brake");
  const old = s.wheel;
  for (let i = 0; i < 5; i++) step(s);
  assert.equal(s.wheel, old);
  assert.equal(s.distance, 0);
  Object.assign(s, { roll: 0, pitch: 0, rollRate: 0, pitchRate: 0 });
  for (let i = 0; i < 7; i++) step(s);
  assert.equal(s.mode, "brake");
  step(s);
  assert.equal(s.mode, "ride");
  assert.ok(s.distance > 0);
});
test("a six-second stop ends the run at the stopped distance with its own cause", () => {
  const s = { ...newRun(), mode: "brake", origin: 64, local: 13.8, distance: 77.8,
    scoreCm: 7780, roll: 0, pitch: -0.2, elapsedTicks: 3000 };
  for (let tick = 1; tick <= 360; tick++) {
    // Keep the rider leaning, but supported, with ordinary forward corrections.
    const tap = s.pitchRate + 1.5 * (s.pitch + 0.2) < -0.095;
    step(s, tap ? [{ x: 0, forward: 1 }] : []);
    assert.equal(s.scoreCm, 7780);
    assert.equal(s.brakeTicks, tick);
    assert.equal(s.brakeTimedOut, tick === 360);
    assert.equal(s.mode, tick === 360 ? "fall" : "brake");
  }
  const nearRecovery = { ...newRun(), mode: "brake", stableTime: 7 * STEP, roll: 0, pitch: 0 };
  const beforeDeadline = { ...nearRecovery, brakeTicks: 358 };
  step(beforeDeadline);
  assert.equal(beforeDeadline.mode, "ride");
  assert.equal(beforeDeadline.brakeTicks, 0);
  assert.equal(beforeDeadline.brakeTimedOut, false);
  const atDeadline = { ...nearRecovery, brakeTicks: 359 };
  step(atDeadline);
  assert.equal(atDeadline.mode, "fall");
  assert.equal(atDeadline.brakeTimedOut, true);
  const lostSupport = { ...nearRecovery, lateral: 0.06, brakeTicks: 359 };
  step(lostSupport);
  assert.equal(lostSupport.mode, "fall");
  assert.equal(lostSupport.brakeTimedOut, false);
});
test("support loss and tilt freeze score at the previous supported step", () => {
  for (const failure of [
    { lateral: 0.06 },
    { pitch: 0.67 },
    { pitch: -0.67 },
    { roll: 0.67 },
    { roll: -0.67 },
  ]) {
    const s = newRun();
    for (let i = 0; i < 30; i++) step(s);
    const previous = s.scoreCm;
    Object.assign(s, failure);
    step(s);
    assert.equal(s.mode, "fall");
    for (let i = 0; i < 120; i++) step(s, [{ x: 1, forward: 0 }]);
    assert.equal(s.scoreCm, previous);
  }
});
test("fixed time with stamped inputs yields the same transitions at 30/60/120 Hz", () => {
  function play(hz) {
    const s = newRun(),
      clock = new Clock(),
      events = [];
    clock.queue = [
      { at: 0.8, dir: { x: -1, forward: 0 } },
      { at: 1.8, dir: { x: 0, forward: 1 } },
    ];
    for (let i = 0; i < 10 * hz; i++)
      clock.advance(1 / hz, (taps) => {
        const old = s.mode;
        step(s, taps);
        if (old !== s.mode) events.push([clock.tick, s.mode]);
      });
    assert.equal(s.mode, "fall");
    return [events, s.scoreCm, clock.tick];
  }
  assert.deepEqual(play(30), play(60));
  assert.deepEqual(play(60), play(120));
});
test("distance across 10 km and wheel circumference use the same unrounded advance", () => {
  const s = {
    ...newRun(),
    origin: 9984,
    local: 31.99,
    speed: tuning.speed,
    roll: 0,
    pitch: 0,
  };
  step(s);
  assert.equal(s.origin, 10016);
  assert.ok(s.local > 0);
  assert.ok(Math.abs(s.distance - (10015.99 + STEP * tuning.speed)) < 1e-8);
  const t = newRun();
  for (let i = 0; i < 180; i++) {
    t.roll = t.pitch = t.rollRate = t.pitchRate = 0;
    step(t);
  }
  assert.ok(Math.abs(t.distance - t.wheel * tuning.radius) < 0.001);
  assert.ok(t.wheel > Math.PI * 2);
});
test("opposite taps can recover the first actual brake and continue for a minute", () => {
  const s = newRun();
  let started = false,
    recovered = false;
  for (let tick = 0; tick < 3600; tick++) {
    if (s.mode === "brake") started = true;
    const x = s.roll * 2 + s.rollRate,
      forward = s.pitch * 2 + s.pitchRate,
      n = Math.hypot(x, forward);
    const correct = started && tick % 9 === 0 && n > 0.11;
    step(s, correct ? [{ x: -x / n, forward: -forward / n }] : []);
    if (started && s.mode === "ride") recovered = true;
  }
  assert.ok(started && recovered);
  assert.equal(s.mode, "ride");
  assert.ok(s.distance > 80);
});

test("every 25 m schedules exactly one flock, including old wind marks, regardless of time stopped", () => {
  for (let mark = 25; mark <= 2500; mark += 25) {
    const s = { ...newRun(), scoreCm: mark * 100 - 1 };
    advanceHazards(s, s.scoreCm - 1);
    assert.equal(s.flockAge, -1);
    s.scoreCm++;
    advanceHazards(s, s.scoreCm - 1);
    assert.equal(s.flockStage, mark / 25);
    for (let age = 0; age < 285; age++) {
      assert.equal(s.flockAge, age);
      assert.equal(s.darkTicks + s.shakeTicks, 0);
      advanceHazards(s, s.scoreCm);
    }
    for (let i = 0; i < 400; i++) {
      assert.equal(s.flockAge, -1);
      assert.ok(!s.darkTicks || !s.shakeTicks);
      advanceHazards(s, s.scoreCm);
    }
  }
});

test("old wind milestones produce neither directional acceleration nor reduced tap strength", () => {
  for (let cm = 15000; cm < 300000; cm += 6500) {
    const s = { ...newRun(), scoreCm: cm, pitch: 0, roll: 0, elapsedTicks: 500, mode: "brake" };
    advanceHazards(s, cm - 1);
    for (let i = 0; i < 480; i++) {
      const quiet = { ...s }, tapped = { ...s };
      step(quiet);
      step(tapped, [{ x: 0.6, forward: -0.8 }]);
      const expected = tuning.impulse * (1 + 0.05 * Math.min(5, Math.floor(cm / 10000))) * (1 - 2 * tuning.damping * STEP);
      assert.equal(Math.hypot(quiet.rollRate, quiet.pitchRate), 0);
      assert.ok(Math.abs(tapped.rollRate - expected * 0.6) < 1e-10);
      assert.ok(Math.abs(tapped.pitchRate + expected * 0.8) < 1e-10);
      advanceHazards(s, cm);
    }
  }
});

test("only outward gravity is 20% stronger outside the flock", () => {
  for (const sign of [-1, 1]) {
    const base = { ...newRun(), mode: "brake", roll: sign * 0.1, pitch: -sign * 0.08 };
    for (const flockAge of [0, 45, 164, 203]) {
      const normal = { ...base }, birds = { ...base, flockAge };
      step(normal); step(birds);
      for (const key of ["rollRate", "pitchRate"]) {
        assert.ok(Math.abs(normal[key] - birds[key] * 1.2) < 1e-12);
      }
    }
    const quiet = { ...base, flockAge: 204 }, open = { ...base };
    step(quiet); step(open);
    assert.equal(open.rollRate, quiet.rollRate);
  }
});

test("blackout waits for the end of the safe interval and lasts exactly three seconds", () => {
  const s = { ...newRun(), scoreCm: 50000, flockAge: 220 };
  advanceHazards(s, 49999);
  assert.equal(s.pendingDark, true);
  // The 500 m flock was also reserved; both flocks keep their full protected interval.
  for (let i = 0; i < 64 + 285; i++) {
    assert.equal(s.darkTicks, 0);
    advanceHazards(s, s.scoreCm);
  }
  for (let i = 180; i > 0; i--) {
    assert.equal(s.darkTicks, i);
    advanceHazards(s, s.scoreCm);
  }
  assert.equal(s.darkTicks, 0);
});

test("300 ms delayed observation at 8 taps/s exits every actual stop within 60 seconds", () => {
  const s = newRun(), history = [];
  let nextTap = 18, stopped = 0, exits = 0, longest = 0;
  for (let i = 0; i < 7200 && s.mode !== "fall"; i++) {
    history.push([s.roll + 0.15 * s.rollRate, s.pitch + 0.15 * s.pitchRate]);
    const [x, y] = history[Math.max(0, i - 18)], length = Math.hypot(x, y);
    const tap = i >= nextTap;
    if (tap) nextTap += 7.5;
    step(s, tap && length ? [{ x: -x / length, forward: -y / length }] : []);
    if (s.mode === "brake") stopped++;
    else if (stopped) { exits++; longest = Math.max(longest, stopped); stopped = 0; }
    assert.ok(stopped * STEP < 60);
  }
  assert.ok(exits > 0 && longest > 0);
});

test("a rider can cross the former first gust with at most four corrections per second", () => {
  const s = newRun();
  for (let i = 0; i < 9000; i++) {
    const x = 2 * s.roll + s.rollRate, y = 2 * s.pitch + s.pitchRate, n = Math.hypot(x, y);
    step(s, i % 15 === 0 && n > 0.09 ? [{x: -x / n, forward: -y / n}] : []);
  }
  assert.ok(s.distance > 200, String(s.distance));
});

test("all sampled starting directions give a five-second introduction and eventually fall unaided", () => {
  for (let angle = 0; angle < 360; angle += 5) for (const degrees of [1.5, 2, 2.5]) {
    const s = { ...newRun(), ...startingLean(angle * Math.PI / 180, degrees * Math.PI / 180) };
    for (let i = 0; i < 900 && s.mode !== "fall"; i++) step(s);
    assert.equal(s.mode, "fall");
    assert.ok(s.elapsedTicks * STEP >= 5);
  }
});
