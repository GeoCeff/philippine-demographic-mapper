"use strict";

// Official numbers that come with the app, and facts worked out from whatever is on the map.
const ALL_LEVELS = ["region", "province", "city", "barangay"];
const POVERTY_NOTE = "PSA full-year poverty incidence among population. Survey estimates for regions, provinces and large cities; provinces exclude their highly urbanized cities. Region IX and BARMM are blank because this table still counts Sulu under BARMM.";
const CENSUS_NOTE = "Philippine Statistics Authority census. Barangays whose area changed since 2020 are left blank.";
const BUILT_IN_DATA = {
  population: { name: "Population", unit: "people", period: "2024 census", count: true, levels: ALL_LEVELS, note: "2024 Census of Population, Philippine Statistics Authority. Area is measured from the map's own shapes." },
  population2020: { name: "Population", unit: "people", period: "2020 census", count: true, levels: ALL_LEVELS, key: "pop2020", note: CENSUS_NOTE },
  populationChange: { name: "Population change", unit: "%", period: "2020 to 2024", levels: ALL_LEVELS, change: true, note: CENSUS_NOTE },
  poverty2023: { name: "People living in poverty", unit: "%", period: "2023", key: "pov2023", cv: "cv2023", note: POVERTY_NOTE },
  poverty2021: { name: "People living in poverty", unit: "%", period: "2021", key: "pov2021", cv: "cv2021", note: POVERTY_NOTE },
  poverty2018: { name: "People living in poverty", unit: "%", period: "2018", key: "pov2018", cv: "cv2018", note: POVERTY_NOTE },
  povertyChange: { name: "Change in poverty", unit: "percentage points", period: "2018 to 2023", change: true, note: POVERTY_NOTE }
};
let builtInStatistics = null, statisticsRequest = null, statisticsFailed = false;

function builtInDataset(id = state.builtInData) { return Object.hasOwn(BUILT_IN_DATA, id) ? BUILT_IN_DATA[id] : null; }

// The map is drawn again once the bundled numbers arrive.
function ensureBuiltInStatistics() {
  if (!state.builtInData || state.builtInData === "population" || builtInStatistics || statisticsRequest || statisticsFailed) return;
  statisticsRequest = fetch("assets/data/statistics.json").then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
    .then(({ columns, values }) => { builtInStatistics = new Map(Object.entries(values).map(([code, row]) => [code, Object.fromEntries(row.map((value, index) => [columns[index], value]))])); })
    .catch(() => { statisticsFailed = true; }).then(() => { statisticsRequest = null; render(); });
}

function builtInValue(feature, id = state.builtInData) {
  if (id === "population") return feature.population ?? null;
  const row = builtInStatistics?.get(feature.code);
  if (!row) return null;
  if (id === "populationChange") return row.pop2020 > 0 && Number.isFinite(feature.population) ? (feature.population / row.pop2020 - 1) * 100 : null;
  if (id === "povertyChange") return Number.isFinite(row.pov2018) && Number.isFinite(row.pov2023) ? row.pov2023 - row.pov2018 : null;
  return row[BUILT_IN_DATA[id]?.key] ?? null;
}

async function showBuiltInData(id, rate = "none") {
  const data = builtInDataset(id);
  if (!data || !await confirmDataReplacement()) return;
  const name = rate === "perKm2" ? `${data.name} density` : data.name, title = `${name}, ${data.period.replace(" census", "")}`;
  statisticsFailed = false;
  Object.assign(state, { builtInData: id, rate, importedRows: [], columns: [], keyColumn: "psgc_code", valueColumn: "value", labelColumn: "", placeOverrides: {}, selectedCode: null, importProvenance: null,
    mapMode: "statistics", boundarySource: "generated", classification: data.change ? "equal" : "quantile", symbol: data.count && rate === "none" ? "bubbles" : "fill",
    palette: data.change ? "change" : state.palette === "change" ? "density" : state.palette,
    statisticLabel: name, metricUnit: data.unit, metricPeriod: data.period, metricSource: "Philippine Statistics Authority", numberPrecision: data.count ? "0" : "1",
    layoutTitle: title, projectName: title.replace(",", ""), sourceNote: PROJECT_STATE_DEFAULTS.sourceNote, comparison: { ...state.comparison, enabled: false } });
  if (data.levels !== ALL_LEVELS && !["region", "province"].includes(state.level)) Object.assign(state, { level: "province", scopeId: "PH" });
  resetWorkspaceEdits();
  render();
}

// The 2024 census comes with the map itself, so it follows every area and map level.
function showPopulation(rate) { return showBuiltInData("population", rate); }

function isCountStatistic() {
  if (state.rate !== "none" || state.comparison?.enabled) return false;
  return builtInDataset() ? Boolean(builtInDataset().count) : /population|people|count|number|total|household|case|student|enrol|voter/i.test(state.statisticLabel);
}

// One entry per place, highest first. Every render makes a new value map, so it can key the sorted copy.
const rankings = new WeakMap();
function rankedPlaces(features = renderedFeatures, values = renderedValues) {
  if (rankings.get(values)?.features !== features) rankings.set(values, { features, ranked: rankPlaces(features, values) });
  return rankings.get(values).ranked;
}
function rankPlaces(features, values) {
  return [...new Map(features.map((feature) => [feature.code, feature])).values()].filter((feature) => Number.isFinite(values.get(feature.code)))
    .map((feature) => ({ name: feature.name, code: feature.code, value: values.get(feature.code) })).sort((a, b) => b.value - a.value);
}

function statisticText(value) {
  const text = Math.abs(value) >= 1e6 ? `${Number((value / 1e6).toPrecision(3))} million` : formatNumber(value);
  return activeMetricDetails().unit === "%" ? `${text}%` : text;
}

function quickFacts(ranked = rankedPlaces()) {
  if (!ranked.length) return [];
  const total = ranked.reduce((sum, item) => sum + item.value, 0), lowest = ranked.at(-1), middle = (ranked[Math.floor((ranked.length - 1) / 2)].value + ranked[Math.floor(ranked.length / 2)].value) / 2;
  const counts = isCountStatistic() && lowest.value >= 0 && total > 0, facts = counts ? [["Total", statisticText(total)]] : [];
  facts.push(["Highest", `${ranked[0].name}: ${statisticText(ranked[0].value)}`], ["Lowest", `${lowest.name}: ${statisticText(lowest.value)}`], ["Middle place", statisticText(middle)]);
  if (counts && ranked.length > 10) facts.push(["Top 5 hold", `${formatNumber(ranked.slice(0, 5).reduce((sum, item) => sum + item.value, 0) / total * 100, 1)}% of the total`]);
  if (lowest.value < 0 && ranked[0].value > 0) facts.push(["Increased", `${ranked.filter((item) => item.value > 0).length.toLocaleString()} of ${ranked.length.toLocaleString()} places`]);
  return facts;
}

function placeProfile(feature, value) {
  if (!Number.isFinite(value)) return [];
  const ranked = rankedPlaces(), facts = [], total = ranked.reduce((sum, item) => sum + item.value, 0), variation = builtInStatistics?.get(feature.code)?.[builtInDataset()?.cv];
  if (ranked.length > 1 && ranked.some((item) => item.code === feature.code)) {
    facts.push(["Rank", `${(ranked.findIndex((item) => item.value === value) + 1).toLocaleString()} of ${ranked.length.toLocaleString()} (highest first)`]);
    if (isCountStatistic() && ranked.at(-1).value >= 0 && total > 0) facts.push(["Share of total", `${formatNumber(value / total * 100, 2)}%`]);
  }
  if (Number.isFinite(variation)) facts.push(["Precision", `${variation > 20 ? "Rough estimate" : variation > 10 ? "Fair" : "Good"} (coefficient of variation ${formatNumber(variation, 1)}%)`]);
  return facts;
}
