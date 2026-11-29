# California Seismic Atlas

A static, browser-only exploration of historical catalog patterns. From the portfolio root, run `python -m http.server 8000` and open `/dsc106_DataVisualization_projects/seismic-atlas/`. GitHub Pages uses the same relative paths. No build, key, training job, or data-update script.

## Sources and ingestion
- [USGS FDSN event service](https://earthquake.usgs.gov/fdsnws/event/1/): UTC time windows, earthquake event type, M >= 2.5, and the requested California bounding box. Requests are paged in chronological batches of 1,000 and deduplicated by event ID. ComCat revisions can affect results between requests. A snapshot is cached for 15 minutes; opening the app revalidates against USGS and Refresh bypasses freshness. Network failure can fall back to a matching, explicitly marked stale snapshot.
- [Simplified state boundary](https://github.com/PublicaMundi/MappingAPI/blob/master/data/geojson/us-states.json): California feature only. Not a survey-grade coastline; offshore islands, near-border events and the catalog bounding box limit coverage.
- [USGS Quaternary Fault and Fold Database, California layer 4](https://earthquake.usgs.gov/arcgis/rest/services/haz/Qfaults/MapServer/4): simplified linework for names matching San Andreas, Hayward, Garlock and San Jacinto; not an exhaustive active-fault inventory. Fault proximity does not identify a causative fault.
- Regional outlines from the same simplified US states collection provide a tile-free basemap. City labels are geographic reference points, not earthquake locations.
- Leaflet 1.9.4, Turf 7.2.0 and Chart.js 4.4.7 are vendored from jsDelivr so code does not depend on CDN availability. Only the live catalog requires an external connection.

## Models

The “Analyze through” slider truncates the chosen catalog window before building every summary, including the backtest. Moving it does not make another network request. The fault overlay is geographic context and is not a model input.
Rows run north to south; columns run west to east. Turf intersects rectangles with the state polygon in a worker. Events are state-masked once per fetch; assigning filtered events to row-major states uses direct coordinate arithmetic. Clipped grids are cached. Rates are counts divided by catalog years, not area-normalized densities. Changing resolution or origin changes the result (modifiable areal unit problem, MAUP).

**Next location:** count adjacent pairs in the statewide, chronological, threshold-filtered sequence; divide each source row by its outgoing count. A self-transition is legitimate. No smoothing or invented probabilities for unseen rows. Equal probabilities break by cell ID.

**Time:** mean gap = (last time - first time)/(n - 1). Under a stationary exponential waiting-time model the chance of at least one event in 30 days is 1 - exp(-30/mean gap in days). The elapsed/mean ratio uses the window end, not today's date for an old window. It is not stress or strain. Undefined gaps are omitted. Finite-window censoring and aftershock clustering can bias these summaries.

**Magnitude:** least squares on log10 cumulative counts versus 0.1-unit magnitude thresholds estimates log10 N = a - bM. Require 10 events, three occupied bins and a negative fitted slope. The intercept describes counts over this window. Given a qualifying event, the conditional exceedance for x >= minimum is 10^(-b(x-minimum)); it is one below the cutoff. Extrapolations beyond observed magnitudes can be highly unstable. Cumulative bins are correlated and detection completeness is not guaranteed.

**Backtest:** freeze destination counts at floor(0.8n). Rank the remaining events using (1) uniform expected top-three chance min(3, active cells)/active cells, (2) first-order counts with unsupported destinations omitted, and (3) counts from the longest matching sequence plus three pseudo-observations distributed by normalized Hawkes intensity. Every held-out event contributes to every denominator. The hybrid uses observed history through the source, never the destination being scored. A single split does not establish forecast skill.

**Excitation and analogs:** each earthquake contributes 0.15 × 10^(0.4(M−3)) expected offspring, spread by exp(−distance/60 km) across active cells and decaying as exp(−age/2 days)/2 per day. Source-cell distance is zero; other distances use a local latitude-adjusted centroid approximation. This is a fixed illustrative kernel, not a fitted seismological model. Inspector analogs are up to 15 earlier states ranked by Euclidean distance after scaling six features by historical standard deviations; constant features are ignored. Their known successors are summarized separately from the model race.

Historical exploration only. No deterministic prediction, physical strain inference, official probability, warning or safety decision. Probabilities for the next statewide location and probabilities for at least one event in a cell over 30 days answer different questions.

## Verification
From this directory, run `node --test tests/models.mjs` in Node 22.12+ for deterministic model checks. In the browser, choose **Use most recent quake**, toggle major faults, change the grid and time cutoff, then run the backtest. A missing training row must never produce guessed destinations.
