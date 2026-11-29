import { bounds, day } from "./api.js";
const [west, south, east, north] = bounds;
export function cellId(x, y, rows, cols) {
  const c = Math.min(cols - 1, Math.floor(((x - west) / (east - west)) * cols));
  const r = Math.min(
    rows - 1,
    Math.floor(((north - y) / (north - south)) * rows),
  );
  return r * cols + c;
}
export const label = (id, cols) =>
  String.fromCharCode(65 + Math.floor(id / cols)) + (1 + (id % cols));
export function geometry(state, rows, cols, t) {
  const cells = [];
  // Only boundary cells need polygon clipping. Segment envelopes deliberately
  // overestimate intersections, so narrow coastal slivers are never skipped.
  const edges = state.geometry.coordinates.flatMap((ring) =>
    ring.slice(1).map(([x, y], i) => {
      const [a, b] = ring[i];
      return [Math.min(x, a), Math.min(y, b), Math.max(x, a), Math.max(y, b)];
    }),
  );
  for (let id = 0; id < rows * cols; id++) {
    const r = Math.floor(id / cols),
      c = id % cols,
      dx = (east - west) / cols,
      dy = (north - south) / rows;
    const box = [
      west + c * dx,
      north - (r + 1) * dy,
      west + (c + 1) * dx,
      north - r * dy,
    ];
    const crosses = edges.some(
      ([w, s, e, n]) =>
        w <= box[2] && e >= box[0] && s <= box[3] && n >= box[1],
    );
    if (!crosses && !t.booleanPointInPolygon([box[0], box[1]], state)) continue;
    const rectangle = t.bboxPolygon(box);
    const shape = crosses
      ? t.intersect(t.featureCollection([state, rectangle]))
      : rectangle;
    if (shape)
      cells.push({
        id,
        box,
        shape,
        center: t.centerOfMass(shape).geometry.coordinates,
      });
  }
  return cells;
}
export function transitions(ids) {
  // Count consecutive statewide events, including repeats inside one cell.
  const matrix = new Map();
  for (let i = 1; i < ids.length; i++) {
    const from = ids[i - 1],
      to = ids[i];
    if (!matrix.has(from)) matrix.set(from, new Map());
    const row = matrix.get(from);
    row.set(to, (row.get(to) || 0) + 1);
  }
  return matrix;
}
export function ranked(row) {
  const pairs = [...(row || [])].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const total = pairs.reduce((n, p) => n + p[1], 0);
  return pairs.map(([id, n]) => ({ id, n, p: n / total }));
}
export function metrics(events, min, end) {
  const n = events.length,
    last = events.at(-1)?.[0];
  const gap = n > 1 ? (last - events[0][0]) / day / (n - 1) : 0;
  // Histogram and cumulative fit share 0.1-M bins; retain empty bins for plotting.
  const bins = [];
  for (const [, mag] of events) {
    const k = Math.floor((mag - min) * 10 + 1e-8);
    bins[k] = (bins[k] || 0) + 1;
  }
  let total = 0;
  const curve = [];
  for (let k = bins.length - 1; k >= 0; k--) {
    total += bins[k] || 0;
    curve.unshift({ m: min + k / 10, n: bins[k] || 0, cum: total });
  }
  let fit = null;
  if (n >= 10 && bins.filter(Boolean).length >= 3) {
    const mx = curve.reduce((s, q) => s + q.m, 0) / curve.length,
      my = curve.reduce((s, q) => s + Math.log10(q.cum), 0) / curve.length;
    const b =
      -curve.reduce((s, q) => s + (q.m - mx) * (Math.log10(q.cum) - my), 0) /
      curve.reduce((s, q) => s + (q.m - mx) ** 2, 0);
    if (b > 0) fit = { a: my + b * mx, b };
  }
  return {
    last,
    gap,
    ratio: gap ? (end - last) / day / gap : null,
    p30: gap ? -Math.expm1(-30 / gap) : null,
    curve,
    fit,
  };
}
export function backtest(ids, activeCount) {
  const split = Math.floor(ids.length * 0.8);
  if (split < 2 || split === ids.length) return [];
  const matrix = transitions(ids.slice(0, split)),
    ranks = new Map(),
    steps = [];
  let hits = 0,
    covered = 0,
    expected = 0;
  for (let i = split; i < ids.length; i++) {
    const src = ids[i - 1];
    if (!ranks.has(src)) ranks.set(src, ranked(matrix.get(src)).slice(0, 3));
    const picks = ranks.get(src);
    covered += Number(picks.length > 0);
    expected += picks.length / activeCount;
    hits += Number(picks.some((v) => v.id === ids[i]));
    steps.push({ n: i - split + 1, hits, covered, expected, id: ids[i] });
  }
  return steps;
}
