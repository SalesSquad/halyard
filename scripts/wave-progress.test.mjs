import test from "node:test";
import assert from "node:assert/strict";
import { waveProgress } from "../src/game/wave-progress.mjs";

test("opening wave does not look cleared before the first arrival", () => {
  assert.deepEqual(waveProgress(7, 7, [], 0), { total: 7, remaining: 7, cleared: 0, seconds: 0 });
});

test("launching opponents does not move the clear gauge but defeating one does", () => {
  assert.equal(waveProgress(7, 5, [{ on: true }, { on: true }], 0).cleared, 0);
  assert.equal(waveProgress(7, 5, [{ on: true }, { on: false }], 0).cleared, 1);
});

test("the intermission rounds up and the next wave replaces the old bar", () => {
  assert.deepEqual(waveProgress(7, 0, [], 1.45), { total: 7, remaining: 0, cleared: 7, seconds: 2 });
  assert.equal(waveProgress(7, 0, [], 0.02).seconds, 1);
  assert.deepEqual(waveProgress(9, 9, [], 0), { total: 9, remaining: 9, cleared: 0, seconds: 0 });
});
