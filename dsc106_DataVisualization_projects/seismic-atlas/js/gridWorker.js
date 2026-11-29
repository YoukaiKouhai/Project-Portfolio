import { geometry } from "./gridMath.js";
import "../vendor/turf.min.js";
const cache = new Map();
onmessage = ({ data: { state, rows, cols, key } }) => {
  try {
    if (!cache.has(key)) {
      if (cache.size >= 12) cache.delete(cache.keys().next().value);
      cache.set(key, geometry(state, rows, cols, self.turf));
    }
    postMessage({ key, cells: cache.get(key) });
  } catch (e) {
    postMessage({ key, error: e.message });
  }
};
