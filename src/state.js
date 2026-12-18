"use strict";

const MAP_STYLE_DEFAULTS = {
  customColors: [], reverseColors: false,
  legendTitle: "", legendLabels: [], legendShowMissing: true, legendMissingLabel: "No statistic",
  legendScale: 1, legendTextColor: "#20231f", legendBackgroundColor: "#ffffff", legendBackgroundOpacity: 0.92,
  layoutTextColor: "#20231f", layoutTextScale: 1, layoutPositions: {}
};

const state = {
  ...JSON.parse(JSON.stringify(MAP_STYLE_DEFAULTS)),
  mapMode: "statistics",
  categoryGroups: [{ id: "group-1", name: "Group 1", color: "#466db2" }],
  placeCategories: {},
  hiddenCodes: [], isolatedCodes: null, isolationLevel: null,
  legendColumns: 1, showInset: false, insetCode: "", insetPosition: { x: 0.72, y: 0.62 },
  comparison: { enabled: false, baselineColumn: "", currentColumn: "", method: "absolute", baselinePeriod: "", currentPeriod: "" },
  importProvenance: null,
  builtInData: "", rate: "none", symbol: "fill", bubbleData: "data:population",
  mapFont: "system", points: [], pointsLabel: "", pointColor: "#c2253b", pointSize: 1, pointLabels: false,
  view3d: "flat", view3dTurn: -22, view3dTilt: 45, view3dHeight: 1, landShadow: false, designItems: [],
  scopeId: "PH",
  level: "province",
  boundarySource: "generated",
  generatedBoundaryStatus: "not-loaded",
  generatedBoundaryMessage: "",
  generatedBarangayMessage: "",
  boundaryMetadata: {},
  palette: "density",
  classification: "equal",
  customThresholds: "",
  bins: 7,
  borderColor: "#ffffff",
  borderWidth: 0.45,
  missingColor: "#d8ded7",
  highlightColor: "#f05a41",
  backgroundColor: "#ffffff",
  transparent: false,
  exportWidth: 1600,
  exportHeight: 2000,
  layoutTitle: "Philippine map",
  layoutSubtitle: "",
  sourceNote: "Boundaries: PSA / NAMRIA via OCHA, places as of September 2026. Borders are approximate.",
  showLayoutText: true,
  importedRows: [],
  columns: [],
  keyColumn: "psgc_code",
  valueColumn: "value",
  labelColumn: "",
  labelMode: "none",
  labelSize: 10,
  showMapLegend: true,
  statisticLabel: "Value",
  metricUnit: "", metricPeriod: "", metricSource: "", numberPrecision: "auto", camera: null,
  placeOverrides: {},
  selectedCode: null,
  projectName: "Philippine map"
};

const layoutEditor = { enabled: false, design: false, selected: "legend" };
const el = {};
