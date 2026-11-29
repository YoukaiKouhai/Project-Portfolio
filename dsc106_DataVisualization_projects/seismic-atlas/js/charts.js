import { readPalette } from "./palette.js";
let hist, timeline;
export function charts(events, { curve, fit }, start, end) {
  hist?.destroy();
  timeline?.destroy();
  const palette = readPalette();
  Chart.defaults.color = palette.muted;
  Chart.defaults.borderColor = palette.line;
  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: { legend: { labels: { boxWidth: 10 } } },
  };
  hist = new Chart(document.querySelector("#hist"), {
    type: "bar",
    data: {
      labels: curve.map((q) => q.m.toFixed(1)),
      datasets: [
        {
          label: "Bin count",
          data: curve.map((q) => q.n),
          backgroundColor: palette.series,
          yAxisID: "y",
        },
        {
          type: "line",
          label: "Cumulative",
          data: curve.map((q) => q.cum),
          borderColor: palette.text,
          pointRadius: 0,
          yAxisID: "log",
        },
        ...(fit
          ? [
              {
                type: "line",
                label: "G-R fit",
                data: curve.map((q) => 10 ** (fit.a - fit.b * q.m)),
                borderColor: palette.fault,
                pointRadius: 0,
                yAxisID: "log",
              },
            ]
          : []),
      ],
    },
    options: {
      ...options,
      scales: {
        x: { title: { display: true, text: "Magnitude" } },
        y: { beginAtZero: true, title: { display: true, text: "Events" } },
        log: {
          type: "logarithmic",
          position: "right",
          title: { display: true, text: "Cumulative (log)" },
        },
      },
    },
  });
  const counts = Array(24).fill(0),
    step = (end - start) / 24;
  for (const [t] of events)
    counts[Math.min(23, Math.max(0, Math.floor((t - start) / step)))]++;
  timeline = new Chart(document.querySelector("#timeline"), {
    type: "line",
    data: {
      labels: counts.map((_, i) =>
        new Date(start + i * step).toISOString().slice(0, 10),
      ),
      datasets: [
        {
          label: "Events per interval",
          data: counts,
          borderColor: palette.series,
          backgroundColor: palette.area,
          fill: true,
          pointRadius: 0,
        },
      ],
    },
    options: {
      ...options,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { maxTicksLimit: 3 } },
        y: { beginAtZero: true, ticks: { precision: 0 } },
      },
    },
  });
}
