import test from "node:test";
import assert from "node:assert/strict";
import {
  panoramaAt,
  resultAt,
  earnedTitle,
  labels,
  shareURL,
  gameURL,
} from "../src/progress.ts";
import { languages } from "../src/i18n.ts";

import { panicLines, rideWords } from "../src/ride-text.ts";

test("20 scenery transitions close the circuit without a cut", () => {
  for (let i = 0; i < 20; i++) {
    assert.deepEqual(panoramaAt(i * 5), {
      current: i,
      next: (i + 1) % 20,
      blend: 0,
    });
    assert.equal(panoramaAt(i * 5 + 2.5).blend, 0.5);
    assert.deepEqual(panoramaAt(100 + i * 5), panoramaAt(i * 5));
  }
  assert.ok(panoramaAt(99.99).blend > 0.999);
});
test("every supported language has 101 distinct titles and translated controls", () => {
  for (const lang of Object.keys(languages)) {
    const titles = new Set();
    for (let n = 0; n <= 100; n++) {
      titles.add(earnedTitle(2000 * n, lang));
      assert.equal(
        earnedTitle(2000 * n, lang),
        earnedTitle(2000 * n + 1999, lang),
      );
    }
    assert.equal(titles.size, 101, lang);
    assert.equal(labels(lang).length, 9, lang);
  }
});
test("score tiers, strict over-2km storm and share use this run", () => {
  for (let n = 1; n <= 4; n++) {
    assert.equal(resultAt(n * 50000 - 1).tier, n - 1);
    assert.equal(resultAt(n * 50000).tier, n);
  }
  assert.equal(resultAt(200000).storm, false);
  assert.deepEqual(resultAt(200001), { rank: 100, tier: 4, storm: true });
  assert.deepEqual(
    new URL(shareURL("ja", "ツナワタル", 200001)).searchParams
      .get("text")
      .split("\n"),
    [earnedTitle(200001, "ja"), "2,000.01m進んだ！", "#ツナワタル", gameURL],
  );
});

test("every locale has 50 different cries and the new ride messages", () => {
  for (const lang of Object.keys(languages)) {
    assert.equal(new Set(panicLines(lang)).size, 50, lang);
    assert.ok(rideWords[lang].slice(0, 4).every(Boolean));
  }
  assert.doesNotMatch(earnedTitle(15800, "ja"), /名手/);
  assert.match(earnedTitle(122000, "ja"), /名手/);
});
