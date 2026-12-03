import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFlight } from "../src/game/flight-summary.mjs";

test("reports active simulation time and separately counts clears", () => {
  assert.deepEqual(summarizeFlight(0, 0), { timeLabel: "0:00", wavesCleared: 0 });
  assert.deepEqual(summarizeFlight(59.99, 2), { timeLabel: "0:59", wavesCleared: 2 });
  assert.deepEqual(summarizeFlight(60, 3), { timeLabel: "1:00", wavesCleared: 3 });
  assert.deepEqual(summarizeFlight(605.4, 17), { timeLabel: "10:05", wavesCleared: 17 });
});
