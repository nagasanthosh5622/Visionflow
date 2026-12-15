// Recording stub of lightweight-charts v5. Deliberately has NO addCandlestickSeries etc., so v4-style calls would throw.
const log = (window.__lwc = window.__lwc || { charts: 0, series: [], removed: 0 });
const mkSeries = (type, pane) => { const s = { type, pane, data: [], lines: 0 }; log.series.push(s); return { setData: (d) => (s.data = d), createPriceLine: () => (s.lines++, {}), removePriceLine() {}, priceToCoordinate: (p) => 300 - p * 0.1, applyOptions() {}, update() {} }; };
export const ColorType = { Solid: "solid" }, CrosshairMode = { Normal: 0 }, PriceScaleMode = { Normal: 0, Logarithmic: 1 }, LineType = { Simple: 0, WithSteps: 1 };
export const CandlestickSeries = "Candlestick", LineSeries = "Line", AreaSeries = "Area", BarSeries = "Bar", HistogramSeries = "Histogram";
export const createSeriesMarkers = (s, m) => { log.markers = (log.markers || 0) + m.length; return { setMarkers: (x) => (log.markers = (log.markers || 0) + x.length) }; };
export const createChart = (el, opts) => { log.charts++; let n = 1;
  const panes = []; return { addSeries(def, o, pane = 0) { if (typeof def !== "string") throw new Error("addSeries needs a v5 series definition"); n = Math.max(n, pane + 1); return mkSeries(def, pane); },
    priceScale: () => ({ applyOptions() {} }), timeScale: () => ({ timeToCoordinate: (t) => (t % 1000) / 2, fitContent() {}, getVisibleLogicalRange: () => ({ from: 0, to: 50 }), setVisibleLogicalRange() {}, subscribeVisibleLogicalRangeChange() {} }),
    panes: () => Array.from({ length: n }, () => ({ setStretchFactor() {} })), subscribeCrosshairMove() {}, remove() { log.removed++; }, applyOptions() {} }; };
