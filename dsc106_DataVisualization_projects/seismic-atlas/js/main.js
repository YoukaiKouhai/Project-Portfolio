import { catalog, boundary, region, day } from "./api.js";
import {
  cellId,
  label,
  ranked,
  metrics,
  transitions,
  backtest,
  tokens, sequenceIndex, match, activity, findAnalogs,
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
  series, keys, excitation,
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
  for(const id of ["uniform","first","hybrid"]) $(id).textContent="–";
  $("replay-reading").textContent = "";
  revision++;
  $("progress").value = 0;
  $("score").textContent =
    "Chronological 80/20 split · frozen transition counts.";
}
function enabled(yes) {
  if (!yes) $("reading").textContent = "No catalog summary available yet.";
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
  const here = label(id, cols());
  const i=ids.lastIndexOf(id);
  const context=match(sequenceIndex(keys,ids,i),keys,ids,i);
  const destinations=row=>ranked(row).slice(0,3).map(v=>label(v.id,cols())+" ("+percent(v.p)+")").join(", ");
  $("sequence").textContent=context.n
    ? "Matched "+context.support+" earlier "+(context.n===1?"single-cell transitions (fallback)":"sequences of "+context.n+" events")+" ending in "+
      ids.slice(i-context.n+1,i+1).map(v=>label(v,cols())).join(" → ")+". Leading successors: "+destinations(context.row)+"."
    : "No earlier matching sequence for this cell.";
  const neighbors=findAnalogs(series,i), counts=new Map();
  for(const j of neighbors)counts.set(ids[j+1],(counts.get(ids[j+1])||0)+1);
  $("analogs").textContent=neighbors.length?"After the "+neighbors.length+" closest earlier states, the leading destinations were "+destinations(counts)+".":"No earlier states available for comparison.";
  const boost=excitation[cells.indexOf(cell)], base=events.length/((end-start)/day);
  $("intensity").textContent="At the window end, the Hawkes activity score is "+(base+boost).toPrecision(3)+" events/day: historical rate "+base.toPrecision(3)+" plus recent excitation "+boost.toPrecision(2)+". This is a rate, not a probability.";
  const days = ms => (ms / day).toLocaleString(undefined, {maximumFractionDigits: 1});
  const leaders = targets.filter(v => v.n === targets[0].n);
  const names = leaders.slice(0, 4).map(v => label(v.id, cols())).join(", ");
  const outgoing = targets.reduce((sum, v) => sum + v.n, 0);
  const next = !leaders.length ? "No event in this cell had a later event in the filtered sequence." :
    (leaders.length === 1 ? "Cell " + names + " was the most frequent next location" :
      "Cells " + names + (leaders.length > 4 ? " and " + (leaders.length-4) + " others" : "") + " tied for the most frequent next location") +
    " after a quake in " + here + ": " + leaders[0].n + " of " + outgoing + " observed transitions (" +
    percent(leaders[0].p) + (leaders.length > 1 ? " each" : "") + "). This is a historical share, not a warning.";
  const threshold = min() < 4 ? 4 : 5;
  const paragraphs = [
    ["Current sample", "Over " + days(end-start) + " days, the filtered California catalog contains " + ids.length.toLocaleString() +
      " earthquakes of magnitude " + min().toFixed(1) + " or greater. " + events.length.toLocaleString() + " fell in the selected cell, " + here + "."],
    ["Where next?", next],
    ["How often?", m.gap ? "Quakes in " + here + " were " + days(m.gap * day) + " days apart on average. At the end of this window, " +
      days(end-m.last) + " days had passed since its last quake. A constant-rate model gives a " + percent(m.p30) +
      " chance of at least one qualifying quake here in 30 days; the average gap is not a countdown." :
      "There are not enough distinct event times here to estimate a waiting time or a 30-day chance."],
    ["How large?", m.fit ? "Given a qualifying quake in " + here + ", the magnitude model estimates a " +
      percent(10 ** (-m.fit.b * (threshold - min()))) + " chance it reaches magnitude " +
      threshold.toFixed(1) + " or larger. This is conditional on a quake occurring, not a 30-day probability." :
      "This sample does not support a magnitude estimate. The atlas needs at least 10 events, three occupied magnitude bins and a declining fitted curve."]
  ];
  $("reading").replaceChildren(...paragraphs.map(([heading, body]) => {
    const p = document.createElement("p"), strong = document.createElement("strong");
    strong.textContent = heading + " ";
    p.append(strong, body);
    return p;
  }));
}
function analyze() {
  groups = new Map();
  ids = [];
  series = [];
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
    series.push(e);
  }
  matrix = transitions(ids);
  keys=tokens(series,ids);
  excitation=activity(series,ids,cells,end);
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
    const result = backtest(ids, cells.length, series, cells),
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
      $("uniform").textContent=percent(q.uniform);
      $("first").textContent=percent(q.hits/q.n);
      $("hybrid").textContent=percent(q.patternHits/q.n);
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
        ") · Markov coverage " +
        percent(q.covered / q.n);
      if (i < result.length - 1) requestAnimationFrame(replay);
      else $("replay-reading").textContent = "On "+q.n+" held-out earthquakes, sequence + Hawkes located "+q.patternHits+" within its top three, versus "+q.hits+" for first-order counts. This tests location only; one split does not establish forecasting skill.";
    }
    requestAnimationFrame(replay);
  };
  await load(false, true);
}
init().catch((e) => {
  $("status").textContent = "Atlas unavailable: " + e.message;
});
