import { catalog, boundary, region, day } from "./api.js";
import {
  cellId,
  label,
  ranked,
  metrics,
  transitions,
  backtest,
} from "./gridMath.js";
import { mapView } from "./mapView.js";
import { charts } from "./charts.js";
const $ = (id) => document.getElementById(id),
  percent = (p) => (p * 100).toFixed(1) + "%",
  stamp = (t) =>
    new Date(t).toISOString().slice(0, 16).replace("T", " ") + " UTC";
let state,
  worker,
  map,
  request,
  record,
  inside = [],
  cells = [],
  groups,
  ids,
  matrix,
  selected,
  gridKey = "",
  pending = "",
  frame,
  revision = 0;
const rows = () => +$("rows").value,
  cols = () => +$("cols").value,
  min = () => +$("mag").value;
function stopTest() {
  revision++;
  $("progress").value = 0;
  $("score").textContent =
    "Chronological 80/20 split · frozen transition counts.";
}
function enabled(yes) {
  for (const id of [
    "latest",
    "run",
    "cell",
    "mode",
    "rows",
    "cols",
    "mag",
    "through",
  ])
    $(id).disabled = !yes;
  document.querySelector("aside").hidden = !yes;
}
function cutoff() {
  const start = Date.parse(record.start);
  return (
    start +
    ((Date.parse(record.end) - start) * Number($("through").value)) / 100
  );
}
function inspect(id) {
  selected = id;
  $("cell").value = id;
  const events = groups.get(id) || [],
    targets = ranked(matrix.get(id)),
    end = cutoff(),
    start = Date.parse(record.start);
  const m = metrics(events, min(), end),
    cell = cells.find((c) => c.id === id);
  const max = map.draw(
    cells,
    cols(),
    groups,
    id,
    targets,
    $("mode").value,
    (end - start) / (365.25 * day),
  );
  $("legend").textContent =
    $("mode").value === "next"
      ? targets.length
        ? "0 to " + percent(max) + " · next statewide event"
        : "No observed transitions from this cell"
      : "0 to " + max.toFixed(1) + " events / cell / year";
  $("info").textContent =
    label(id, cols()) +
    " · " +
    events.length +
    " events · " +
    cell.box.map((v) => v.toFixed(2)).join(", ") +
    " (W, S, E, N). Latest: " +
    (m.last ? stamp(m.last) : "none");
  $("gap").textContent = m.gap ? m.gap.toFixed(1) + " d" : "—";
  $("chance").textContent = m.p30 === null ? "—" : percent(m.p30);
  $("ratio").textContent = m.ratio === null ? "—" : m.ratio.toFixed(1) + "×";
  $("rank").replaceChildren(
    ...targets.slice(0, 5).map((v) => {
      const li = document.createElement("li");
      li.textContent =
        label(v.id, cols()) +
        " · " +
        percent(v.p) +
        " (" +
        v.n +
        " transitions)";
      return li;
    }),
  );
  if (!targets.length) $("rank").textContent = "No observed successors.";
  $("fit").textContent = m.fit
    ? "a = " +
      m.fit.a.toFixed(2) +
      " · b = " +
      m.fit.b.toFixed(2) +
      " | Given an event: " +
      [4, 5, 6]
        .map(
          (x) =>
            "M ≥ " +
            x +
            ": " +
            percent(10 ** (-m.fit.b * Math.max(0, x - min()))),
        )
        .join(" · ")
    : "Fit withheld: need 10 events and three occupied magnitude bins.";
  charts(events, m, start, end);
}
function analyze() {
  groups = new Map();
  ids = [];
  const active = new Set(cells.map((c) => c.id));
  const end = cutoff(),
    threshold = min(),
    nr = rows(),
    nc = cols();
  $("throughVal").value = stamp(end).slice(0, 10);
  for (const e of inside) {
    if (e[0] > end) break;
    if (e[1] < threshold) continue;
    const id = cellId(e[2], e[3], nr, nc);
    if (!active.has(id)) continue;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(e);
    ids.push(id);
  }
  matrix = transitions(ids);
  $("cell").replaceChildren(
    ...cells.map((c) => new Option(label(c.id, cols()), c.id)),
  );
  enabled(true);
  $("latest").disabled = !ids.length;
  $("run").disabled = ids.length < 3;
  inspect(active.has(selected) ? selected : (ids.at(-1) ?? cells[0].id));
  const last = ids.length ? groups.get(ids.at(-1)).at(-1)[0] : null;
  $("status").textContent =
    record.status +
    " · synced " +
    stamp(record.synced) +
    " · " +
    ids.length.toLocaleString() +
    " matching California events · latest " +
    (last ? stamp(last) : "none");
}
function rebuild() {
  stopTest();
  if (!record) return;
  const key = rows() + "x" + cols();
  if (key === gridKey && cells.length) {
    analyze();
    return;
  }
  $("status").textContent = "Clipping " + key + " grid…";
  $("cell").disabled = true;
  $("run").disabled = true;
  $("latest").disabled = true;
  if (pending) return;
  pending = key;
  worker.postMessage({ key, state, rows: rows(), cols: cols() });
}
async function load(force = false, initial = false) {
  request?.abort();
  const control = (request = new AbortController());
  record = null;
  stopTest();
  enabled(false);
  map.clear();
  gridKey = "";
  $("legend").textContent = "Awaiting catalog";
  const custom = $("window").value === "custom";
  $("fromLabel").hidden = $("toLabel").hidden = !custom;
  let end = new Date(),
    start = new Date(end);
  if (custom) {
    start = new Date($("from").value);
    end = new Date(Math.min(Date.now(), Date.parse($("to").value) + day - 1));
  } else
    start.setUTCFullYear(start.getUTCFullYear() - Number($("window").value));
  if (!(start < end)) {
    $("status").textContent =
      "Choose a start date before the end of the selected window.";
    return;
  }
  $("status").textContent = "Contacting USGS…";
  try {
    const data = await catalog(
      start.toISOString(),
      end.toISOString(),
      force,
      control.signal,
      (n) => {
        $("status").textContent =
          "Loading USGS · " + n.toLocaleString() + " bounding-box events";
      },
    );
    if (control !== request) return;
    record = data;
    inside = data.events.filter((e) =>
      turf.booleanPointInPolygon([e[2], e[3]], state),
    );
    selected = null;
    rebuild();
    if (initial && data.status === "Cached") await load(true);
  } catch (e) {
    if (control === request)
      $("status").textContent =
        "Catalog unavailable: " + e.message + ". Refresh to retry.";
  }
}
async function init() {
  const switcher = $("atlas-theme");
  switcher.value = document.documentElement.dataset.theme;
  switcher.onchange = () => {
    document.documentElement.dataset.theme = switcher.value;
    try { localStorage.setItem("theme", switcher.value); } catch {}
    map?.updateTheme();
    if (record && selected != null && gridKey === rows() + "x" + cols()) inspect(selected);
  };
  enabled(false);
  state = await boundary();
  map = mapView(
    (id) => {
      if (record && gridKey === rows() + "x" + cols()) inspect(id);
    },
    await region(),
  );
  worker = new Worker(new URL("./gridWorker.js", import.meta.url), {
    type: "module",
  });
  worker.onmessage = ({ data }) => {
    pending = "";
    if (!record) return;
    if (data.key !== rows() + "x" + cols()) {
      rebuild();
      return;
    }
    if (data.error) {
      $("status").textContent = data.error;
      return;
    }
    cells = data.cells;
    gridKey = data.key;
    selected = null;
    analyze();
  };
  worker.onerror = (e) => {
    pending = "";
    $("status").textContent = "Grid worker failed: " + e.message;
  };
  const today = new Date().toISOString().slice(0, 10);
  $("from").max = $("to").max = $("to").value = today;
  $("from").value = new Date(Date.now() - 365 * day).toISOString().slice(0, 10);
  for (const id of ["window", "from", "to"]) $(id).onchange = () => load();
  $("refresh").onclick = () => load(true);
  for (const id of ["rows", "cols", "mag", "through"])
    $(id).oninput = () => {
      $(id + "Val").value = $(id).value;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(rebuild);
    };
  $("mode").onchange = () => {
    if (record && gridKey === rows() + "x" + cols()) inspect(selected);
  };
  $("cell").onchange = () => inspect(+$("cell").value);
  $("latest").onclick = () => {
    $("mode").value = "next";
    inspect(ids.at(-1));
  };
  $("faults").onchange = async () => {
    const input = $("faults");
    input.disabled = true;
    try {
      await map.faults(input.checked);
    } catch {
      input.checked = false;
      $("status").textContent = "Fault overlay unavailable.";
    } finally {
      input.disabled = false;
    }
  };
  $("run").onclick = () => {
    const result = backtest(ids, cells.length),
      token = ++revision,
      time = performance.now();
    function replay(now) {
      if (revision !== token || !result.length) return;
      const i = Math.max(
        0,
        Math.min(
          result.length - 1,
          Math.floor(((now - time) / 2200) * result.length),
        ),
      );
      const q = result[i];
      $("progress").value = q.n / result.length;
      $("score").textContent =
        q.n +
        "/" +
        result.length +
        " · actual " +
        label(q.id, cols()) +
        " · top-3 hits " +
        q.hits +
        "/" +
        q.n +
        " (" +
        percent(q.hits / q.n) +
        ") · uniform " +
        percent(q.expected / q.n) +
        " · coverage " +
        percent(q.covered / q.n);
      if (i < result.length - 1) requestAnimationFrame(replay);
    }
    requestAnimationFrame(replay);
  };
  await load(false, true);
}
init().catch((e) => {
  $("status").textContent = "Atlas unavailable: " + e.message;
});
