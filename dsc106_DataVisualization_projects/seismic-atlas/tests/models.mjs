import assert from "node:assert/strict";
import { test } from "node:test";
import {
  backtest,
  cellId,
  metrics,
  ranked,
  transitions,
} from "../js/gridMath.js";
import { bounds, day } from "../js/api.js";

test("bounding-box edges resolve into valid corner cells", () => {
  assert.equal(cellId(bounds[0], bounds[3], 6, 5), 0);
  assert.equal(cellId(bounds[2], bounds[1], 6, 5), 29);
});
test("transitions include repeats and normalize by source", () => {
  const matrix = transitions([0, 1, 0, 1, 1]);
  assert.deepEqual(ranked(matrix.get(0)), [{ id: 1, n: 2, p: 1 }]);
  assert.equal(ranked(matrix.get(1))[0].p, 0.5);
  assert.deepEqual(ranked(matrix.get(2)), []);
});
test("renewal summaries use the window end and withhold unsupported fits", () => {
  const m = metrics(
    [
      [0, 3],
      [day, 4],
    ],
    3,
    2 * day,
  );
  assert.equal(m.ratio, 1);
  assert.equal(m.p30, -Math.expm1(-30));
  assert.equal(m.fit, null);
  assert.equal(metrics([], 3, day).p30, null);
});
test("magnitude fit uses cumulative counts at the threshold", () => {
  const m = metrics(
    [3, 3, 3, 3, 3, 3, 3.1, 3.1, 3.1, 3.2].map((v, i) => [i * day, v]),
    3,
    10 * day,
  );
  assert.deepEqual(
    m.curve.map((q) => q.cum),
    [10, 4, 1],
  );
  assert.ok(Math.abs(m.fit.b - 5) < 1e-8);
});
test("holdout-only transitions cannot leak into predictions or chance baseline", () => {
  const last = backtest([0, 1, 0, 1, 0, 1, 0, 1, 2, 2], 3).at(-1);
  assert.deepEqual(last, { n: 2, hits: 0, covered: 1, expected: 1 / 3, id: 2 });
});
