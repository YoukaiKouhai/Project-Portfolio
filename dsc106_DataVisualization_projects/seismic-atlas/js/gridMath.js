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
// Each token describes one qualifying event relative to its statewide predecessor.
export function tokens(events, ids) {
  return events.map(([t,m],i) => {
    const gap = i ? (t-events[i-1][0])/day : null;
    return [ids[i],m<3.5?"low":m<4.5?"mid":"high",gap===null?"first":gap<1?"short":gap<=7?"week":"long"].join(":");
  });
}
export function sequenceIndex(keys, ids, end) {
  const index = new Map();
  for(let i=0;i<end;i++) {
    for(let n=1;n<=3 && n<=i+1;n++) {
      const key=n===1?String(ids[i]):keys.slice(i-n+1,i+1).join("/");
      if(!index.has(key)) index.set(key,new Map());
      const row=index.get(key), target=ids[i+1];
      row.set(target,(row.get(target)||0)+1);
    }
  }
  return index;
}
export function match(index,keys,ids,i) {
  for(let n=Math.min(3,i+1);n>=1;n--) {
    const key=n===1?String(ids[i]):keys.slice(i-n+1,i+1).join("/");
    const row=index.get(key);
    if(row) return {n,row, support:[...row.values()].reduce((a,b)=>a+b,0)};
  }
  return {n:0,row:new Map(),support:0};
}
// Seven-day features exclude the current event. Scale only on earlier candidates.
export function findAnalogs(events,currentIdx,k=15) {
  if(currentIdx<1 || k<1)return [];
  const features=[], queue=[];
  let left=0,head=0;
  for(let i=0;i<=currentIdx;i++) {
    const [t,m,x,y]=events[i];
    while(events[left][0]<t-7*day)left++;
    while(head<queue.length && queue[head]<left)head++;
    features.push([y,x,m,Math.log1p(i?(t-events[i-1][0])/3600000:0),i-left,
      head<queue.length?events[queue[head]][1]:0]);
    while(queue.length>head && events[queue.at(-1)][1]<=m)queue.pop();
    queue.push(i);
  }
  const query=features.pop(), variance=query.map((_,j)=>{
    const avg=features.reduce((s,f)=>s+f[j],0)/features.length;
    return features.reduce((s,f)=>s+(f[j]-avg)**2,0)/features.length;
  });
  return features.map((f,i)=>({i,d:f.reduce((s,x,j)=>s+(variance[j]?(x-query[j])**2/variance[j]:0),0)}))
    .sort((a,b)=>a.d-b.d || a.i-b.i).slice(0,k).map(v=>v.i);
}
// A magnitude-weighted impulse is distributed across cells, then decays with a
// two-day e-folding time. Fixed kernels are illustrative, not fitted ETAS parameters.
function impulse(event,src,cells) {
  const [,m,x,y]=event;
  const weights=cells.map(c=>{
    const [lon,lat]=c.center;
    const km=c.id===src?0:111*Math.hypot(lat-y,(lon-x)*Math.cos(y*Math.PI/180));
    return Math.exp(-km/60);
  });
  const sum=weights.reduce((a,b)=>a+b,0);
  return weights.map(w=>0.15*10**(0.4*(m-3))*w/sum/2);
}
export function activity(events,ids,cells,end) {
  const rates=cells.map(()=>0);
  for(let i=0;i<events.length;i++){
    const age=(end-events[i][0])/day;
    if(age>60)continue; // negligible after 30 decay constants
    const add=impulse(events[i],ids[i],cells);
    add.forEach((v,j)=>rates[j]+=v*Math.exp(-age/2));
  }
  return rates;
}
export function backtest(ids, activeCount, events, cells) {
  const split = Math.floor(ids.length * 0.8);
  if (split < 2 || split === ids.length) return [];
  const matrix = transitions(ids.slice(0, split)),
    ranks = new Map(),
    steps = [];
  const keys=events?tokens(events,ids):[], index=events?sequenceIndex(keys,ids,split-1):null;
  const trainCounts=new Map();
  for(const id of ids.slice(0,split))trainCounts.set(id,(trainCounts.get(id)||0)+1);
  const span=events?Math.max(1,(events[split-1][0]-events[0][0])/day):1;
  let excitation=events?activity(events.slice(0,split),ids,cells,events[split-1][0]):[];
  let patternHits=0, hits = 0,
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
    if(events){
      const context=match(index,keys,ids,i-1);
      const rates=cells.map((c,j)=>((trainCounts.get(c.id)||0)+1/activeCount)/span+excitation[j]);
      const total=rates.reduce((a,b)=>a+b,0);
      // Three pseudo-observations from normalized Hawkes intensities smooth sparse matches.
      const picks=cells.map((c,j)=>[c.id,(context.row.get(c.id)||0)+3*rates[j]/total])
        .sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,3);
      patternHits+=Number(picks.some(([id])=>id===ids[i]));
      Object.assign(steps.at(-1),{patternHits,uniform:Math.min(3,activeCount)/activeCount});
      const decay=Math.exp(-(events[i][0]-events[i-1][0])/(2*day));
      const add=impulse(events[i],ids[i],cells);
      excitation=excitation.map((v,j)=>v*decay+add[j]);
    }
  }
  return steps;
}
