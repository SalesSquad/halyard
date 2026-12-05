import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { loadScores, qualifies, saveScore } from "../src/game/scores.ts";

const key = "halyard-scores-v1";
const row = (score, wave = 3, at = 100) => ({ name: "Pilot", score, wave, at });
let records;
let writes;
function seed(rows) {
  records.set(key, JSON.stringify({ v: 1, rows }));
}

beforeEach(() => {
  records = new Map();
  writes = 0;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (name) => records.get(name) ?? null,
      setItem(name, value) { writes += 1; records.set(name, value); },
    },
  });
});

test("qualification agrees with score, wave, earlier finish, and stable ties", () => {
  seed(Array.from({ length: 8 }, () => row(100)));
  const board = loadScores();
  assert.equal(qualifies(101, board, 1, 200), true);
  assert.equal(qualifies(100, board, 4, 200), true);
  assert.equal(qualifies(100, board, 2, 200), false);
  assert.equal(qualifies(100, board, 3, 99), true);
  assert.equal(qualifies(100, board, 3, 100), false);
  assert.equal(qualifies(100, board, 3, 101), false);
});

test("reload ranks the entire sanitized board before capping at eight", () => {
  seed([row(100), row(1), row(7), row(2), row(9), row(3), row(8), row(4), row(101), row(10)]);
  assert.deepEqual(loadScores().map((entry) => entry.score), [101, 100, 10, 9, 8, 7, 4, 3]);
});

test("save-time recheck refuses a stale qualification without rewriting the board", () => {
  assert.equal(qualifies(100, [], 3, 200), true);
  seed(Array.from({ length: 8 }, (_, i) => row(200 + i)));
  const before = records.get(key);
  const result = saveScore(row(100, 3, 200));
  assert.equal(writes, 0);
  assert.equal(records.get(key), before);
  assert.equal(result.accepted, false);
  assert.deepEqual(result.rows, loadScores());
});

test("a better same-score wave is admitted, written, and survives reload", () => {
  seed(Array.from({ length: 8 }, () => row(100)));
  const run = { ...row(100, 4, 200), name: "New pilot" };
  const result = saveScore(run);
  assert.deepEqual(result.rows?.[0] ?? result[0], run);
  assert.deepEqual(loadScores()[0], run);
  assert.equal(writes, 1);
  assert.equal(result.accepted, true);
});
