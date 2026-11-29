import { faults } from "./api.js";
import { label } from "./gridMath.js";
import { readPalette } from "./palette.js";
export function mapView(select, region) {
  let palette = readPalette();
  const map = L.map("map", {
    zoomSnap: 0.25,
    preferCanvas: true,
    minZoom: 4,
    maxZoom: 12,
    maxBounds: [
      [29, -130],
      [46, -108],
    ],
  }).fitBounds([
    [32.53, -124.48],
    [42.01, -114.13],
  ]);
  const basemap = L.geoJSON(region, {
    style: {
      color: palette.border,
      weight: 1,
      fillColor: palette.land,
      fillOpacity: 1,
    },
    interactive: false,
  }).addTo(map);
  for (const [name, lat, lon] of [
    ["Sacramento", 38.58, -121.49],
    ["San Francisco", 37.77, -122.42],
    ["Los Angeles", 34.05, -118.24],
    ["San Diego", 32.72, -117.16],
    ["Reno", 39.53, -119.81],
    ["Las Vegas", 36.17, -115.14],
  ]) {
    L.marker([lat, lon], {
      keyboard: false,
      interactive: false,
      icon: L.divIcon({
        className: "place",
        html: name,
        iconSize: [80, 16],
        iconAnchor: [0, 8],
      }),
    }).addTo(map);
  }
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(
    map.getContainer(),
  );
  L.control.scale({ imperial: false }).addTo(map);
  const grid = L.layerGroup().addTo(map),
    arcs = L.layerGroup().addTo(map);
  const pane = map.createPane("transitions");
  pane.style.zIndex = 450;
  pane.style.pointerEvents = "none";
  const arrows = L.svg({ pane: "transitions" }).addTo(map);
  let faultLayer,
    layers = new Map(),
    prior;
  return {
    updateTheme() {
      palette = readPalette();
      basemap.setStyle({color: palette.border, fillColor: palette.land});
      faultLayer?.setStyle({color: palette.fault});
    },
    clear() {
      grid.clearLayers();
      arcs.clearLayers();
      layers.clear();
      prior = null;
    },
    async faults(on) {
      if (!faultLayer && on)
        faultLayer = L.geoJSON(await faults(), {
          style: { color: palette.fault, weight: 1.6 },
          interactive: false,
        });
      if (faultLayer) {
        if (on) faultLayer.addTo(map);
        else faultLayer.remove();
      }
    },
    draw(cells, cols, groups, chosen, targets, mode, years) {
      if (prior !== cells) {
        grid.clearLayers();
        layers.clear();
        prior = cells;
        for (const c of cells) {
          const layer = L.geoJSON(c.shape)
            .addTo(grid)
            .on("click", () => select(c.id));
          layers.set(c.id, layer);
        }
      }
      arcs.clearLayers();
      const probs = new Map(targets.map((v) => [v.id, v.p]));
      const values = cells.map((c) =>
        mode === "next"
          ? probs.get(c.id) || 0
          : (groups.get(c.id)?.length || 0) / years,
      );
      const max = Math.max(0, ...values);
      cells.forEach((c, i) => {
        const v = values[i],
          bin = v
            ? 1 + Math.min(3, Math.floor((4 * Math.log1p(v)) / Math.log1p(max)))
            : 0;
        layers.get(c.id).setStyle({
          fillColor: palette["bin" + bin],
          color: c.id === chosen ? palette.selected : palette.grid,
          weight: c.id === chosen ? 3 : 1,
          fillOpacity: 0.72,
        });
        layers
          .get(c.id)
          .bindTooltip(
            label(c.id, cols) +
              " · " +
              (mode === "next"
                ? targets.length
                  ? (100 * v).toFixed(1) + "%"
                  : "No observed successors"
                : v.toFixed(1) + " events/year"),
          );
      });
      if (mode === "next") {
        const loc = (id) => cells.find((c) => c.id === id)?.center;
        const a = loc(chosen);
        for (const { id, p } of targets.slice(0, 5)) {
          const b = loc(id);
          if (!a || !b) continue;
          const [x, y] = a,
            dx = b[0] - x,
            dy = b[1] - y,
            points = [];
          for (let j = 0; j <= 24; j++) {
            const t = j / 24,
              k = 0.7 * t * (1 - t);
            points.push(
              id === chosen
                ? [
                    y + 0.14 * Math.sin(t * 2 * Math.PI),
                    x + 0.14 * (1 - Math.cos(t * 2 * Math.PI)),
                  ]
                : [y + t * dy + k * dx, x + t * dx - k * dy],
            );
          }
          const opts = {
            renderer: arrows,
            interactive: false,
            color: palette.arrow,
            weight: 1 + 4 * p,
          };
          L.polyline(points, {
            ...opts,
            weight: opts.weight + 4,
            opacity: 0.15,
          }).addTo(arcs);
          const path = L.polyline(points, opts).addTo(arcs).getElement();
          if (path && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            const length = path.getTotalLength();
            path.animate(
              [
                {
                  strokeDasharray: length + " " + length,
                  strokeDashoffset: length,
                },
                { strokeDasharray: length + " " + length, strokeDashoffset: 0 },
              ],
              { duration: 320, easing: "ease-out" },
            );
          }
          const tail = map.latLngToLayerPoint(points[17]),
            tip = map.latLngToLayerPoint(points[18]);
          const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
          const head = [-0.55, 0.55].map((q) =>
            map.layerPointToLatLng([
              tip.x - 8 * Math.cos(angle + q),
              tip.y - 8 * Math.sin(angle + q),
            ]),
          );
          L.polygon([head[0], points[18], head[1]], {
            ...opts,
            weight: 1,
            fillOpacity: 1,
          }).addTo(arcs);
        }
      }
      return max;
    },
  };
}
