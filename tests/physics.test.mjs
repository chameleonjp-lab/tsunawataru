import test from "node:test";
import assert from "node:assert/strict";
import {
  newRun,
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
test("each completed 100 m compounds both components of a tap and a new run resets it", () => {
  for (const [cm, factor] of [[0, 1], [9999, 1], [10000, 1.1], [19999, 1.1], [20000, 1.21], [30000, 1.331]]) {
    const start = { ...newRun(), scoreCm: cm, distance: cm / 100 };
    const neutral = { ...start }, tapped = { ...start };
    step(neutral);
    step(tapped, [{ x: 0.6, forward: -0.8 }]);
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

test("wind starts at 150 m and every 65 m afterward, with 180 fixed steps and no retrigger while stopped", () => {
  for (const [index, mark] of [150, 215, 280, 345].entries()) {
    const s = { ...newRun(), origin: mark - 1, local: 0.96, distance: mark - 0.04,
      scoreCm: mark * 100 - 4, speed: tuning.speed, roll: 0, pitch: 0 };
    step(s);
    assert.ok(s.scoreCm < mark * 100);
    assert.equal(s.windTicks, 0);
    step(s);
    assert.ok(s.scoreCm >= mark * 100);
    if (mark === 150) {
      assert.equal(s.flockAge, 0);
      for (let i = 0; i < 285; i++) {
        assert.equal(s.windTicks, 0);
        Object.assign(s, { roll: 0, pitch: 0.2, rollRate: 0, pitchRate: 0 });
        step(s);
      }
    }
    assert.equal(s.windTicks, 180);
    const direction = s.windDirection;
    assert.equal(Math.sign(direction.x), [0, 1, -1, -1][index]);
    for (let i = 1; i <= 180; i++) {
      // Keep a braking rider at this mark without crossing another threshold.
      Object.assign(s, { roll: 0, pitch: 0.2, rollRate: 0, pitchRate: 0, mode: "brake" });
      step(s);
      assert.equal(s.windDirection, direction);
      assert.equal(s.windTicks, 180 - i);
    }
    step(s);
    assert.equal(s.windTicks, 0);
  }
});

test("wind pushes over time, halves tap impulses and lets the rider carry momentum after it stops", () => {
  const base = { ...newRun(), roll: 0.11, pitch: -0.03, distance: 216, scoreCm: 21600, mode: "brake" };
  const tap = { x: -0.8, forward: -0.6 };
  const normal = { ...base }, normalTap = { ...base };
  step(normal);
  step(normalTap, [tap]);
  const windy = { ...base, windTicks: 1, windDirection: { x: 0.8, forward: 0.6 } }, one = { ...windy }, two = { ...windy };
  step(windy);
  step(one, [tap]);
  step(two, [tap, tap]);
  for (const rate of ["rollRate", "pitchRate"]) {
    assert.ok(windy[rate] > normal[rate]);
    const correction = normalTap[rate] - normal[rate];
    assert.ok(Math.abs(one[rate] - windy[rate] - correction / 2) < 1e-12);
    assert.ok(Math.abs(two[rate] - windy[rate] - correction) < 1e-12);
  }
  assert.ok(one.roll > 0.10);
  assert.equal(one.windTicks, 0);
  const after = { ...one }, afterTap = { ...one };
  step(after);
  step(afterTap, [tap]);
  assert.ok(after.roll > 0.10);
  assert.ok(Math.abs(afterTap.rollRate - after.rollRate - (normalTap.rollRate - normal.rollRate)) < 1e-12);
});


test("only outward gravity is 20% stronger without a flock or wind", () => {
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

test("a gust due after the meter reappears waits only the remaining interval", () => {
  const s = { ...newRun(), scoreCm: 60500, flockAge: 220 };
  advanceHazards(s, 60499); // 150 + 7 × 65, five metres past the birds at 600 m.
  assert.equal(s.pendingWind, 7);
  for (let t = 221; t < 285; t++) {
    assert.equal(s.windTicks, 0);
    advanceHazards(s, s.scoreCm);
  }
  assert.equal(s.windTicks, 180);
  assert.equal(s.pendingWind, -1);
});
