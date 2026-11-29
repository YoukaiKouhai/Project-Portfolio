export const bounds = [-124.48, 32.53, -114.13, 42.01];
export const day = 86400000;
const local = (file) => new URL("../data/" + file, import.meta.url);
async function json(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw Error("Request failed (" + r.status + ")");
  if (r.status === 204) return { features: [] };
  return r.json();
}
export const boundary = () => json(local("california.geojson"));
export const region = () => json(local("region.geojson"));
export const faults = () => json(local("faults.geojson"));
export async function catalog(start, end, force, signal, progress) {
  // Keep compact tuples rather than raw GeoJSON. Magnitude is filtered locally.
  const key = "seismic-atlas-v1",
    span = start.slice(0, 10) + "/" + end.slice(0, 10);
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {}
  if (saved?.span !== span || !Array.isArray(saved?.events)) saved = null;
  if (!force && saved && Date.now() - saved.synced < 900000)
    return { ...saved, status: "Cached" };
  try {
    const events = [],
      seen = new Set();
    // FDSN offsets start at 1. Time-ordered pages of 1,000 support long ranges.
    for (let offset = 1; ; offset += 1000) {
      const q = new URLSearchParams({
        format: "geojson",
        starttime: start,
        endtime: end,
        minmagnitude: 2.5,
        minlatitude: bounds[1],
        maxlatitude: bounds[3],
        minlongitude: bounds[0],
        maxlongitude: bounds[2],
        eventtype: "earthquake",
        orderby: "time-asc",
        limit: 1000,
        offset,
      });
      const data = await json(
        "https://earthquake.usgs.gov/fdsnws/event/1/query?" + q,
        signal,
      );
      for (const f of data.features) {
        if (seen.has(f.id)) continue;
        seen.add(f.id);
        const row = [
          f.properties.time,
          f.properties.mag,
          ...f.geometry.coordinates.slice(0, 2),
        ];
        if (row.every(Number.isFinite)) events.push(row);
      }
      progress(events.length);
      if (data.features.length < 1000) break;
    }
    const result = {
      span,
      start,
      end,
      events: events.sort((a, b) => a[0] - b[0]),
      synced: Date.now(),
    };
    try {
      localStorage.setItem(key, JSON.stringify(result));
    } catch {}
    return { ...result, status: "Live" };
  } catch (e) {
    if (signal.aborted || !saved) throw e;
    return { ...saved, status: "Offline · stale cache" };
  }
}
