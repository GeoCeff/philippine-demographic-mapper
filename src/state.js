"use strict";

const MAP_STYLE_DEFAULTS = {
  customColors: [], reverseColors: false,
  legendTitle: "", legendLabels: [], legendShowMissing: true, legendMissingLabel: "No statistic",
  legendScale: 1, legendTextColor: "#20231f", legendBackgroundColor: "#ffffff", legendBackgroundOpacity: 0.92,
  layoutTextColor: "#20231f", layoutTextScale: 1, layoutPositions: {}
};

// The look of the page, sea, coast, titles and legend. src/design-options.js describes each one.
const DESIGN_SETTINGS = {
  pageColor2: "", pageAngle: 90, pagePattern: "none", pagePatternColor: "#20231f", pagePatternSize: 1, pagePatternOpacity: 0.12, pageImage: "", pageImageOpacity: 0.35,
  frame: "none", frameColor: "#20231f", frameWidth: 1.5, frameInset: 3,
  shadowColor: "", shadowAngle: 55, shadowDistance: 1.3, shadowBlur: 0,
  coast: "none", coastColor: "#7fb2c9", coastWidth: 3, borderStyle: "solid", landOpacity: 1, basemap: "none", basemapOpacity: 1, graticule: false, graticuleColor: "#9db4bf",
  titleFont: "", titleColor: "", titleWeight: "800", titleSize: 1, titleAlign: "left", titleSpacing: 0, titleItalic: false, titleCaps: false, subtitleColor: "", subtitleSize: 1, sourceSize: 1,
  labelColor: "#2b3036", labelHalo: "#ffffff", labelWeight: "600", labelNames: false,
  legendLayout: "list", legendSwatch: "box", legendTitleSize: 1, legendOutline: "", legendRadius: 0.4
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
  view3d: "flat", view3dTurn: -22, view3dTilt: 45, view3dHeight: 1, landShadow: false, designItems: [], page: { ...DESIGN_SETTINGS },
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
  labelMode: "name",
  labelSize: 13,
  showMapLegend: true,
  statisticLabel: "Value",
  metricUnit: "", metricPeriod: "", metricSource: "", numberPrecision: "auto", camera: null,
  placeOverrides: {},
  selectedCode: null,
  projectName: "Philippine map"
};

const layoutEditor = { enabled: false, design: false, selected: "legend", also: [] };
const el = {};
