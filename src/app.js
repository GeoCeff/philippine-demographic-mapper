"use strict";

document.addEventListener("DOMContentLoaded", init);
let mapViewBox = null;
let mapFittedViewBox = null;
let mapLayoutViewBox = null;
let mapContentViewBox = null;
let mapCanvasSize = null;
let cancelMapGesture = null;
let mapLabelTimer = null;
let mapViewKey = "";
const featureRenderCache = new WeakMap();
const layoutItemMetrics = new WeakMap();
let renderedFeatures = [];
let renderedValues = new Map();
let renderedJoin = null;
let mapPaintedViewBox = null;
let renderedScale = null, mapSpatialIndex = null, batchedViewport = null;
let renderedBatchOrder = new Map(), renderedBorderWidth = 0;

async function init() {
  cacheElements();
  populateStaticControls();
  bindEvents();
  bindWorkspaceEvents();
  if (typeof bindDataWorkspaceEvents === "function") bindDataWorkspaceEvents();
  if (typeof bindProjectWorkspaceEvents === "function") bindProjectWorkspaceEvents();
  const boundaries = loadGeneratedBoundaryFeatures();
  render();
  await boundaries;
  render();
  if (typeof initializeProjectSession === "function") await initializeProjectSession();
}

function cacheElements() {
  [
    "scopeSelect",
    "levelSelect",
    "boundarySourceSelect",
    "geographySearchInput",
    "geographyOptions",
    "fitMapButton",
    "clearSelectionButton",
    "densityNote",
    "csvInput",
    "loadRegionSample",
    "loadProvinceSample",
    "loadBarangaySample", "loadPopulationButton", "loadDensityButton", "rateSelect", "rateNotice", "symbolSelect",
    "keyColumnSelect",
    "valueColumnSelect",
    "matchSummary",
    "exportIssuesButton",
    "paletteSelect",
    "contrastNote",
    "classificationSelect",
    "customThresholdsInput",
    "binsInput",
    "binsOutput",
    "borderColorInput",
    "borderWidthInput",
    "missingColorInput",
    "highlightColorInput",
    "backgroundColorInput",
    "transparentInput",
    "layoutTitleInput",
    "layoutSubtitleInput",
    "sourceNoteInput",
    "showLayoutTextInput",
    "exportWidthInput",
    "exportHeightInput",
    "saveProjectButton",
    "loadProjectButton",
    "projectInput",
    "activePath",
    "mapTitle",
    "sourceStatus",
    "mapStage",
    "mapSvg",
    "mapTooltip",
    "selectionDetails",
    "reviewTable", "loadExampleValues", "downloadTemplateButton", "labelColumnSelect", "labelModeSelect", "labelSizeInput",
    "showMapLegendInput", "statisticLabelInput", "zoomInButton", "zoomOutButton", "retryBoundariesButton",
    "selectedPlaceLabel", "selectedPlaceValue", "placeValueSource", "applyPlaceButton", "resetPlaceButton", "drilldownButton", "editStatus", "labelStatus"
  ].forEach((id) => {
    el[id] = document.getElementById(id);
  });
}

function populateStaticControls() {
  el.paletteSelect.innerHTML = Object.entries(PALETTES)
    .map(([id, palette]) => `<option value="${id}">${escapeHtml(palette.label)}</option>`)
    .join("");
}

function bindEvents() {
  el.scopeSelect.addEventListener("change", () => {
    state.scopeId = el.scopeSelect.value;
    el.areaFilterInput.value = "";
    const scope = getScope();
    if (!scope.allowedLevels.includes(state.level)) {
      state.level = scope.preferredLevel;
    }
    state.selectedCode = null;
    render();
  });

  el.levelSelect.addEventListener("change", () => {
    state.level = el.levelSelect.value;
    state.selectedCode = null;
    render();
  });

  el.boundarySourceSelect.addEventListener("change", () => {
    state.boundarySource = el.boundarySourceSelect.value;
    state.scopeId = "PH";
    state.selectedCode = null;
    render();
  });

  el.geographySearchInput.addEventListener("change", selectSearchedGeography);
  el.geographySearchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); selectSearchedGeography(); }
  });
  el.geographySearchInput.addEventListener("input", updateGeographySuggestions);

  el.fitMapButton.addEventListener("click", () => {
    mapViewBox = null;
    state.selectedCode = null;
    render();
  });

  el.clearSelectionButton.addEventListener("click", () => {
    state.selectedCode = null;
    render();
    el.fitMapButton.focus();
  });

  el.csvInput.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try { await importDataFile(file); }
    finally { el.csvInput.value = ""; }
  });

  el.loadRegionSample.addEventListener("click", async () => {
    if (!await confirmDataReplacement()) return;
    parseImportedCsv(SAMPLE_REGION_CSV, { boundarySource: "fixture", scopeId: "PH", level: "region", projectName: "Regional sample map", sourceNote: "Illustrative statistics and demonstration shapes. Not population observations or real boundaries." });
    render();
  });

  el.loadProvinceSample.addEventListener("click", async () => {
    if (!await confirmDataReplacement()) return;
    parseImportedCsv(SAMPLE_PROVINCE_CSV, { boundarySource: "fixture", scopeId: "PH", level: "province", projectName: "Province sample map", sourceNote: "Illustrative statistics and demonstration shapes. Not population observations or real boundaries." });
    render();
  });

  el.loadBarangaySample.addEventListener("click", async () => {
    if (!await confirmDataReplacement()) return;
    parseImportedCsv(SAMPLE_BARANGAY_CSV, {
      boundarySource: "fixture",
      scopeId: "CITY-137404",
      level: "barangay",
      projectName: "Quezon City barangay sample",
      sourceNote: "Illustrative statistics and demonstration shapes. Not population observations or real boundaries."
    });
    render();
  });

  el.keyColumnSelect.addEventListener("change", () => {
    state.keyColumn = el.keyColumnSelect.value;
    render();
  });

  el.valueColumnSelect.addEventListener("change", () => {
    state.valueColumn = el.valueColumnSelect.value;
    if (state.comparison) state.comparison.enabled = false;
    render();
  });

  el.loadExampleValues.addEventListener("click", async () => {
    const features = [...new Map(getVisibleFeatures().map((feature) => [feature.code, feature])).values()];
    if (!features.length) return;
    if (!await confirmDataReplacement()) return;
    const rows = features.map((feature, index) => ({ psgc_code: feature.code, name: feature.name,
      value: 20 + (index * 137) % 1000, label: "" }));
    parseImportedCsv(rowsToCsv(["psgc_code", "name", "value", "label"], rows), { projectName: `${getScope().name}: illustrative statistics` });
    state.sourceNote = `Illustrative values, not demographic observations. PSA / NAMRIA boundaries: ${state.boundaryMetadata.snapshot || "sample"}.`;
    render();
  });
  el.loadPopulationButton.addEventListener("click", () => showPopulation("none"));
  el.loadDensityButton.addEventListener("click", () => showPopulation("perKm2"));
  el.rateSelect.addEventListener("change", () => { state.rate = el.rateSelect.value; if (state.rate !== "none" && state.numberPrecision === "auto") state.numberPrecision = "1"; render(); });
  el.symbolSelect.addEventListener("change", () => { state.symbol = el.symbolSelect.value; render(); });
  el.downloadTemplateButton.addEventListener("click", () => {
    const features = [...new Map(getVisibleFeatures().map((feature) => [feature.code, feature])).values()];
    const rows = features.map((feature) => ({ psgc_code: feature.code, name: feature.name, value: "", label: "" }));
    downloadBlob(new Blob([rowsToCsv(["psgc_code", "name", "value", "label"], rows, { spreadsheetSafe: true })], { type: "text/csv;charset=utf-8" }), `${slugify(getScope().name)}-${state.level}-template.csv`);
  });
  for (const [id, key] of [["labelModeSelect", "labelMode"], ["labelColumnSelect", "labelColumn"], ["statisticLabelInput", "statisticLabel"]]) {
    el[id].addEventListener(id === "statisticLabelInput" ? "input" : "change", () => { state[key] = el[id].value; render(); });
  }
  el.labelSizeInput.addEventListener("input", () => { state.labelSize = clamp(Number(el.labelSizeInput.value), 6, 24); render(); });
  el.showMapLegendInput.addEventListener("change", () => { state.showMapLegend = el.showMapLegendInput.checked; render(); });
  el.zoomInButton.addEventListener("click", () => glideZoom(0.65));
  el.zoomOutButton.addEventListener("click", () => glideZoom(1 / 0.65));
  el.retryBoundariesButton.addEventListener("click", async () => {
    const boundaries = loadGeneratedBoundaryFeatures();
    render();
    await boundaries;
    mapViewBox = null;
    render();
  });
  el.applyPlaceButton.addEventListener("click", () => {
    const feature = state.selectedCode ? featureByCode(state.selectedCode) : getVisibleFeatures()[0];
    if (!feature) return;
    const value = el.selectedPlaceValue.value.trim();
    const comparing = Boolean(state.comparison?.enabled);
    if (!comparing && value && !Number.isFinite(parseValue(value))) { el.editStatus.textContent = "Enter a number, or leave the statistic blank."; return; }
    state.placeOverrides[feature.code] = comparing
      ? { ...state.placeOverrides[feature.code], label: el.selectedPlaceLabel.value.trim() }
      : { label: el.selectedPlaceLabel.value.trim(), value };
    workspaceUi.drafts.delete(feature.code);
    if (state.labelMode === "none") state.labelMode = "both";
    state.selectedCode = feature.code;
    render();
    el.editStatus.textContent = comparing ? "Custom label applied. Edit baseline and current values in the Data table." : "Changes applied. Save your project to keep them.";
  });
  el.resetPlaceButton.addEventListener("click", () => {
    const feature = state.selectedCode ? featureByCode(state.selectedCode) : getVisibleFeatures()[0];
    if (feature && state.comparison?.enabled) {
      if (state.placeOverrides[feature.code]) delete state.placeOverrides[feature.code].label;
      if (!Object.keys(state.placeOverrides[feature.code] || {}).length) delete state.placeOverrides[feature.code];
    } else if (feature) delete state.placeOverrides[feature.code];
    if (feature) workspaceUi.drafts.delete(feature.code);
    render();
    el.editStatus.textContent = joinHasCsvValue(feature?.code) ? "Using the imported CSV again." : "Place edit cleared.";
  });
  el.drilldownButton.addEventListener("click", () => {
    const feature = state.selectedCode ? featureByCode(state.selectedCode) : getVisibleFeatures()[0];
    if (!feature || feature.level === "barangay") return;
    const scope = getScopes().find((item) => item.type === feature.level && item.code === feature.code);
    if (!scope) return;
    state.scopeId = scope.id;
    state.level = feature.level === "region" ? "province" : feature.level === "province" ? "city" : "barangay";
    state.selectedCode = null;
    render();
    setActivePanel("places", { focus: true });
  });
  bindMapNavigation();

  el.paletteSelect.addEventListener("change", () => {
    state.palette = el.paletteSelect.value;
    state.customColors = [];
    render();
  });

  el.classificationSelect.addEventListener("change", () => {
    state.classification = el.classificationSelect.value;
    render();
  });

  el.customThresholdsInput.addEventListener("input", () => {
    state.customThresholds = el.customThresholdsInput.value;
    render();
  });

  el.binsInput.addEventListener("input", () => {
    state.bins = Number(el.binsInput.value);
    render();
  });

  [
    ["borderColorInput", "borderColor"],
    ["missingColorInput", "missingColor"],
    ["highlightColorInput", "highlightColor"],
    ["backgroundColorInput", "backgroundColor"]
  ].forEach(([inputId, key]) => {
    el[inputId].addEventListener("input", () => {
      state[key] = el[inputId].value;
      if (key === "backgroundColor" && typeof keepTextReadable === "function") { state.transparent = false; keepTextReadable(); }
      render();
    });
  });

  el.borderWidthInput.addEventListener("input", () => {
    state.borderWidth = clamp(Number(el.borderWidthInput.value), 0, 8);
    render();
  });

  el.transparentInput.addEventListener("change", () => {
    state.transparent = el.transparentInput.checked;
    render();
  });

  [
    ["layoutTitleInput", "layoutTitle"],
    ["layoutSubtitleInput", "layoutSubtitle"],
    ["sourceNoteInput", "sourceNote"]
  ].forEach(([inputId, key]) => {
    el[inputId].addEventListener("input", () => {
      state[key] = el[inputId].value;
      render();
    });
  });

  el.showLayoutTextInput.addEventListener("change", () => {
    state.showLayoutText = el.showLayoutTextInput.checked;
    render();
  });

  el.exportWidthInput.addEventListener("input", () => {
    state.exportWidth = clamp(Number(el.exportWidthInput.value), 640, 5000);
    if (typeof updatePagePreview === "function") updatePagePreview();
  });

  el.exportHeightInput.addEventListener("input", () => {
    state.exportHeight = clamp(Number(el.exportHeightInput.value), 640, 5000);
    if (typeof updatePagePreview === "function") updatePagePreview();
  });

  el.exportIssuesButton.addEventListener("click", exportImportIssues);
  el.saveProjectButton.addEventListener("click", saveProject);
  el.loadProjectButton.addEventListener("click", () => el.projectInput.click());
  el.projectInput.addEventListener("change", loadProject);
}

function parseImportedCsv(text, overrides = {}) {
  const parsed = parseCsv(text);
  Object.assign(state, overrides);
  if (overrides.projectName) {
    state.layoutTitle = overrides.projectName;
  }
  state.builtInData = ""; state.rate = "none";
  state.importedRows = parsed.rows;
  state.columns = parsed.columns;
  state.keyColumn = chooseColumn(parsed.columns, ["psgc_code", "psgc", "code"], parsed.columns[0] || "psgc_code");
  state.valueColumn = chooseNumericColumn(parsed.rows, parsed.columns, state.keyColumn) || "";
  state.labelColumn = chooseColumn(parsed.columns, ["label", "annotation", "note"], "");
  state.placeOverrides = {};
  state.selectedCode = null;
  resetWorkspaceEdits();
  state.comparison = { enabled: false, baselineColumn: "", currentColumn: "", method: "absolute", baselinePeriod: "", currentPeriod: "" };
  state.importProvenance = null;
  if (el.areaFilterInput) el.areaFilterInput.value = "";
}

function render() {
  if (typeof sourceJoins !== "undefined") sourceJoins.clear();
  const scope = getScope();
  if (!scope.allowedLevels.includes(state.level)) {
    state.level = scope.preferredLevel;
  }
  maybeLoadGeneratedBarangaysForScope();
  if (typeof ensureBuiltInStatistics === "function") ensureBuiltInStatistics();
  const scopedFeatures = getVisibleFeatures(), join = buildJoin();
  const features = typeof filterVisibleMapFeatures === "function" ? filterVisibleMapFeatures(scopedFeatures) : scopedFeatures;
  syncControls(join, scopedFeatures);
  const raised = typeof build3dFeatures === "function" ? build3dFeatures(scopedFeatures, join) : scopedFeatures;
  if (raised === scopedFeatures) renderMap(features, join, scopedFeatures);
  else { const visible = new Set(features.map((feature) => feature.code)); renderMap(raised.filter((feature) => visible.has(feature.code)), join, raised); }
  renderSelection(join, scopedFeatures);
  renderMatchSummary(join);
  renderReviewTable(join);
  renderHeader(features);
  renderWorkspace(join, scopedFeatures);
  if (features !== scopedFeatures) {
    const total = new Set(scopedFeatures.map((feature) => feature.code)).size;
    const visible = new Set(features.map((feature) => feature.code)).size;
    el.mapStatus.textContent = `${visible} of ${total} places visible · ${total - visible} excluded. ${el.mapStatus.textContent}`;
  }
  if (typeof renderDataWorkspace === "function") renderDataWorkspace(join);
}

function syncControls(join = buildJoin(), visibleFeatures = getVisibleFeatures()) {
  const scope = getScope();
  filterAreaOptions();
  el.levelSelect.innerHTML = LEVELS.map((level) => {
    const disabled = scope.allowedLevels.includes(level.id) ? "" : " disabled";
    return `<option value="${level.id}"${disabled}>${escapeHtml(level.label)}</option>`;
  }).join("");
  el.levelSelect.value = state.level;
  el.boundarySourceSelect.value = state.boundarySource;
  updateGeographySuggestions();

  syncColumnSelect(el.keyColumnSelect, state.keyColumn);
  syncColumnSelect(el.valueColumnSelect, state.valueColumn);
  el.labelColumnSelect.innerHTML = `<option value="">No imported annotation</option>` + state.columns.map((column) => `<option value="${escapeAttr(column)}">${escapeHtml(column)}</option>`).join("");
  el.labelColumnSelect.value = state.labelColumn;
  el.labelModeSelect.value = state.labelMode;
  el.labelSizeInput.value = state.labelSize;
  el.showMapLegendInput.checked = state.showMapLegend;
  el.retryBoundariesButton.hidden = state.generatedBoundaryStatus === "ready" && !failedBarangayScopes.size && !viewportDetailFailed.size && ![...generatedBarangayDetailStatus.values()].includes("fallback");
  el.retryBoundariesButton.disabled = state.generatedBoundaryStatus === "loading";
  el.statisticLabelInput.value = state.statisticLabel;
  el.downloadTemplateButton.disabled = !visibleFeatures.length;
  el.loadExampleValues.disabled = !visibleFeatures.length;

  el.paletteSelect.value = state.palette;
  el.classificationSelect.value = state.classification;
  el.rateSelect.value = state.rate;
  el.rateSelect.disabled = state.boundarySource !== "generated" || Boolean(state.comparison?.enabled) || (typeof builtInDataset === "function" && Boolean(builtInDataset()) && !builtInDataset().count);
  el.symbolSelect.value = state.symbol;
  const isTotal = !(typeof builtInDataset === "function" && builtInDataset() && !builtInDataset().count) && state.rate === "none" && !state.comparison?.enabled && state.symbol === "fill" && join.valueByCode.size > 1 && /population|people|count|number|total|household|case|student|enrol|voter/i.test(state.statisticLabel);
  const unrated = state.rate === "none" ? 0 : join.rawValueByCode.size - join.valueByCode.size;
  el.rateNotice.textContent = isTotal ? "These look like totals. Places with more people stand out just for being bigger. A rate or bubbles usually compares places more fairly."
    : unrated ? `${unrated.toLocaleString()} places have no reliable ${state.rate === "perKm2" ? "area" : "population"}, so no rate is shown for them.` : "";
  el.customThresholdsInput.value = state.customThresholds;
  el.binsInput.value = state.bins;
  el.binsOutput.value = String(state.bins);
  el.borderColorInput.value = state.borderColor;
  el.borderWidthInput.value = state.borderWidth;
  el.missingColorInput.value = state.missingColor;
  el.highlightColorInput.value = state.highlightColor;
  el.backgroundColorInput.value = state.backgroundColor;
  el.transparentInput.checked = state.transparent;
  el.layoutTitleInput.value = state.layoutTitle;
  el.layoutSubtitleInput.value = state.layoutSubtitle;
  el.sourceNoteInput.value = state.sourceNote;
  el.showLayoutTextInput.checked = state.showLayoutText;
  el.exportWidthInput.value = state.exportWidth;
  el.exportHeightInput.value = state.exportHeight;
  el.exportIssuesButton.disabled = join.issueRows.length === 0;
  el.contrastNote.textContent = contrastWarning();
}

const CITY_ADMIN_TYPES = new Set(["component_city", "highly_urbanized_city", "independent_component_city"]);
const geographyAliasCache = new WeakMap();
const EMPTY_GEOGRAPHY_ALIASES = Object.freeze([]);

function normalizeGeographySearchKey(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
}

function geographyNameAliases(feature) {
  const canCache = feature !== null && typeof feature === "object";
  const name = feature?.name;
  const level = feature?.level;
  const adminType = feature?.adminType;
  const cacheableMeta = canCache
    && (name === null || (typeof name !== "object" && typeof name !== "function"))
    && (level === null || (typeof level !== "object" && typeof level !== "function"))
    && (adminType === null || (typeof adminType !== "object" && typeof adminType !== "function"));
  if (cacheableMeta) {
    const cached = geographyAliasCache.get(feature);
    if (cached && Object.is(cached.name, name) && Object.is(cached.level, level) && Object.is(cached.adminType, adminType)) {
      return cached.aliases;
    }
  }
  const official = normalizeGeographySearchKey(name);
  let aliases;
  if (!official) {
    aliases = EMPTY_GEOGRAPHY_ALIASES;
  } else if (level !== "city") {
    aliases = Object.freeze([official]);
  } else {
    const next = new Set([official]);
    const cityPrefix = /^city of (.+)$/.exec(official);
    const citySuffix = /^(.+) city$/.exec(official);
    const muniPrefix = /^municipality of (.+)$/.exec(official);
    const isCity = Boolean(cityPrefix || citySuffix || CITY_ADMIN_TYPES.has(adminType));
    const isMunicipality = Boolean(muniPrefix || adminType === "municipality");
    const base = cityPrefix?.[1] || citySuffix?.[1] || muniPrefix?.[1] || official;
    if (base) {
      if (isCity && !/\bcity\b/.test(base)) {
        next.add(base);
        next.add(`city of ${base}`);
        next.add(`${base} city`);
      } else if (isMunicipality && !/\bmunicipality\b/.test(base)) {
        next.add(base);
        next.add(`municipality of ${base}`);
      }
    }
    aliases = Object.freeze([...next]);
  }
  if (cacheableMeta) geographyAliasCache.set(feature, { name, level, adminType, aliases });
  return aliases;
}

function matchesGeographySearch(feature, codeQuery, nameQuery) {
  return feature.code.toLowerCase().includes(codeQuery)
    || (Boolean(nameQuery) && geographyNameAliases(feature).some((alias) => alias.includes(nameQuery)));
}

function selectSearchedGeography() {
  const raw = el.geographySearchInput.value;
  const codeQuery = raw.trim().toLowerCase();
  const nameQuery = normalizeGeographySearchKey(raw);
  const features = getAdminFeatures();
  let feature = codeQuery ? features.find((item) => item.code.toLowerCase() === codeQuery) : undefined;
  if (!feature && nameQuery) {
    const matches = [...new Map(features.filter((item) => geographyNameAliases(item).includes(nameQuery)).map((item) => [item.code, item])).values()];
    if (matches.length > 1) {
      const message = "Several places share this name. Choose a place code from the suggestions.";
      el.densityNote.textContent = message;
      if (el.searchStatus) el.searchStatus.textContent = message;
      return;
    }
    feature = matches[0];
  }
  if (!feature) { if (el.searchStatus) el.searchStatus.textContent = "No exact match. Choose a suggestion, or open an area first to search its barangays."; return; }
  state.level = feature.level;
  state.scopeId = scopeIdForFeature(feature);
  state.selectedCode = feature.code;
  workspaceUi.observedSelection = null;
  el.geographySearchInput.value = "";
  if (el.searchStatus) el.searchStatus.textContent = "";
  if (el.areaFilterInput) el.areaFilterInput.value = "";
  render();
}

function scopeIdForFeature(feature) {
  const scopes = getScopes();
  if (feature.level === "barangay") return scopes.find((scope) => scope.type === "city" && scope.code === feature.cityCode)?.id || state.scopeId;
  if (feature.level === "city") return scopes.find((scope) => scope.type === "province" && scope.code === feature.provinceCode)?.id || scopes.find((scope) => scope.type === "region" && scope.code === feature.regionCode)?.id || "PH";
  if (feature.level === "province") return scopes.find((scope) => scope.type === "region" && scope.code === feature.regionCode)?.id || "PH";
  return "PH";
}

function updateGeographySuggestions() {
  const raw = el.geographySearchInput.value;
  const codeQuery = raw.trim().toLowerCase();
  const nameQuery = normalizeGeographySearchKey(raw);
  const seen = new Set(), matches = [];
  for (const feature of getAdminFeatures()) {
    const matchesQuery = codeQuery
      ? matchesGeographySearch(feature, codeQuery, nameQuery)
      : featureMatchesLevel(feature, state.level);
    if (seen.has(feature.code) || !matchesQuery) continue;
    seen.add(feature.code);
    matches.push(feature);
    if (matches.length >= 80) break;
  }
  el.geographyOptions.innerHTML = matches.map((feature) => `<option value="${escapeAttr(feature.code)}">${escapeHtml(feature.name)} · ${escapeHtml(placeTypeLabel(feature))} · ${escapeHtml(featurePath(feature))}</option>`).join("");
  if (el.searchStatus) el.searchStatus.textContent = codeQuery && !matches.length ? "No results in the available places. Open an area to load its barangays." : "";
}

function syncColumnSelect(select, selected) {
  const options = state.columns.length ? state.columns : ["psgc_code", "value"];
  select.innerHTML = options.map((column) => `<option value="${escapeAttr(column)}">${escapeHtml(column)}</option>`).join("");
  if (options.includes(selected)) {
    select.value = selected;
  }
}

function contrastWarning() {
  if (!state.transparent && contrastRatio(state.missingColor, state.backgroundColor) < 1.2) {
    return `${state.mapMode === "categories" ? "Unassigned-place" : "Missing-data"} color is very close to the background.`;
  }
  if (state.mapMode === "categories") {
    const used = new Set(Object.values(state.placeCategories)), groups = state.categoryGroups.filter((group) => used.has(group.id));
    for (const [index, group] of groups.entries()) for (const other of groups.slice(index + 1)) {
      if ((group.pattern || "solid") === (other.pattern || "solid") && colorsLookAlike(group.color, other.color)) return `“${group.name}” and “${other.name}” look alike to some color-blind readers. Change a color or add a pattern.`;
    }
  }
  return "";
}

function renderHeader(visibleFeatures) {
  const scope = getScope();
  const levelLabel = LEVELS.find((level) => level.id === state.level)?.label || state.level;
  el.activePath.textContent = `${scope.name} / ${levelLabel}`;
  el.mapTitle.textContent = state.projectName || "Untitled demographic map";
  el.sourceStatus.textContent = getBoundarySourceLabel();

  const visibleCount = visibleFeatures.length;
  const metadata = state.boundarySource === "generated" ? boundaryMetadataText() : "";
  if (state.generatedBarangayMessage && state.boundarySource === "generated" && state.level === "barangay") {
    el.densityNote.textContent = `${visibleCount} ${levelLabel.toLowerCase()} feature${visibleCount === 1 ? "" : "s"} visible. ${state.generatedBarangayMessage}${metadata}`;
  } else if (state.generatedBoundaryStatus === "error") {
    el.densityNote.textContent = `${visibleCount} ${levelLabel.toLowerCase()} feature${visibleCount === 1 ? "" : "s"} visible. ${state.generatedBoundaryMessage}`;
  } else {
    el.densityNote.textContent = `${visibleCount.toLocaleString()} places shown.${metadata}`;
  }
}

function boundaryMetadataText() {
  const metadata = state.boundaryMetadata || {};
  const parts = [
    metadata.snapshot ? ` PSA place list ${metadata.snapshot}.` : "",
    metadata.namriaVersion ? ` NAMRIA shapes ${metadata.namriaVersion}.` : "",
    metadata.releaseTag ? ` Map source release ${metadata.releaseTag}.` : "",
    metadata.caveat ? ` ${metadata.caveat}` : ""
  ];
  return parts.join("");
}

function renderMap(visibleFeatures, join, scopedFeatures = visibleFeatures) {
  if (typeof cancelMapSelectionGesture === "function") cancelMapSelectionGesture();
  const focusedLayoutItem = document.activeElement?.closest?.("[data-layout-item]")?.getAttribute("data-layout-item");
  cancelMapGesture?.();
  hideTooltip();
  clearTimeout(mapLabelTimer);
  mapLabelTimer = null;
  const changedFeatures = renderedFeatures !== visibleFeatures;
  mapPaintedViewBox = null;
  renderedFeatures = visibleFeatures;
  renderedValues = join.valueByCode;
  renderedJoin = join;
  const scale = buildScale(scopedFeatures, join.valueByCode);
  renderedScale = scale;
  if (visibleFeatures.length > 3000) {
    if (changedFeatures || !mapSpatialIndex) mapSpatialIndex = createMapSpatialIndex(visibleFeatures, cachedFeatureGeometry);
  } else mapSpatialIndex = null;
  batchedViewport = null;
  const isolated = Array.isArray(state.isolatedCodes) && state.isolationLevel === state.level;
  const bounds = boundsFromFeatures(isolated && visibleFeatures.length ? visibleFeatures : scopedFeatures);
  const padding = Math.max(0.001, Math.min(bounds.width, bounds.height) * 0.08);
  const titlePad = state.showLayoutText ? Math.max(bounds.width * 0.09, bounds.height * 0.12) : 0;
  const notePad = state.showLayoutText ? Math.max(bounds.width * 0.05, bounds.height * 0.08) : 0;
  const contentViewBox = [
    bounds.minX - padding,
    bounds.minY - padding - titlePad,
    Math.max(0.001, bounds.width + padding * 2),
    Math.max(0.001, bounds.height + padding * 2 + titlePad + notePad)
  ];
  const rect = el.mapSvg.getBoundingClientRect();
  const canvasSize = { width: rect.width, height: rect.height };
  const fittedViewBox = rect.width > 0 && rect.height > 0 ? fitExportViewBox(contentViewBox, rect.width, rect.height) : contentViewBox;
  const key = `${state.boundarySource}:${state.scopeId}:${state.level}:${scopedFeatures.length}:${isolated ? state.isolatedCodes.join(",") : ""}`;
  if (mapViewKey !== key) clearViewportBoundaryDetail(false);
  if (!mapViewBox || mapViewKey !== key) mapViewBox = fittedViewBox;
  else if (mapCanvasSize && rect.width > 0 && rect.height > 0 && (rect.width !== mapCanvasSize.width || rect.height !== mapCanvasSize.height)) {
    cancelMapGesture?.();
    mapViewBox = mapBoxForCanvas(fittedViewBox, canvasSize);
  }
  let restoredCamera = false;
  if (state.camera && visibleFeatures.length && (state.boundarySource !== "generated" || state.generatedBoundaryStatus === "ready")) {
    const camera = state.camera;
    if (camera.scopeId === state.scopeId && camera.level === state.level && camera.boundarySource === state.boundarySource && (state.boundarySource !== "generated" || !camera.snapshot || camera.snapshot === state.boundaryMetadata.snapshot)) {
      mapViewBox = fitExportViewBox(camera.viewBox, rect.width || 1, rect.height || 1);
      restoredCamera = true;
    }
    state.camera = null;
  }
  mapContentViewBox = contentViewBox;
  mapFittedViewBox = fittedViewBox;
  if (rect.width > 0 && rect.height > 0) mapCanvasSize = canvasSize;
  mapViewKey = key;
  const viewBox = mapViewBox;
  mapLayoutViewBox = [...viewBox];

  el.mapSvg.setAttribute("viewBox", viewBox.join(" "));
  el.mapSvg.innerHTML = "";

  if (!state.transparent) {
    const rect = createSvgElement("rect", {
      class: "map-background",
      x: viewBox[0],
      y: viewBox[1],
      width: viewBox[2],
      height: viewBox[3],
      fill: state.backgroundColor
    });
    el.mapSvg.appendChild(rect);
  }
  el.mapSvg.appendChild(createSvgElement("g", { class: "map-backdrop" }));

  if (!visibleFeatures.length) {
    const text = createSvgElement("text", {
      x: viewBox[0] + viewBox[2] / 2,
      y: viewBox[1] + viewBox[3] / 2,
      "text-anchor": "middle",
      fill: "#667066",
      "font-size": 18
    });
    text.textContent = scopedFeatures.length ? "All places are hidden. Use Show all places to restore the map." : "No features in this scope";
    el.mapSvg.appendChild(text);
    return;
  }

  const definitions = createSvgElement("defs", {});
  const clip = createSvgElement("clipPath", { id: "map-viewport-clip", clipPathUnits: "userSpaceOnUse" });
  clip.appendChild(createSvgElement("rect", { class: "map-viewport-clip", x: viewBox[0], y: viewBox[1], width: viewBox[2], height: viewBox[3] }));
  definitions.appendChild(clip);
  if (typeof renderCategoryPatterns === "function") renderCategoryPatterns(definitions, viewBox);
  el.mapSvg.appendChild(definitions);
  const geography = createSvgElement("g", { class: "map-geography", "clip-path": "url(#map-viewport-clip)" });
  el.mapSvg.appendChild(geography);

  if (!mapSpatialIndex && typeof renderLandArt === "function") renderLandArt(visibleFeatures, contentViewBox, geography);
  const dashed = typeof dashedBorders === "function" && dashedBorders();
  if (state.boundarySource !== "generated") {
    geography.appendChild(createSvgElement("path", { d: visibleFeatures.map(pathFromFeature).join(" "),
      fill: "rgba(32, 35, 31, 0.08)", "fill-rule": "evenodd", transform: "translate(7 9)" }));
  }

  const fragment = document.createDocumentFragment();
  renderedBorderWidth = borderWidthFor(visibleFeatures, viewBox, rect.width || 900);
  const tabStop = Math.max(0, visibleFeatures.findIndex((feature) => feature.code === state.selectedCode));
  if (mapSpatialIndex) renderBatchedGeography(geography);
  else (visibleFeatures[0]?.parts ? raisedParts(visibleFeatures) : visibleFeatures.map((feature, record) => ({ feature, record }))).forEach(({ feature, record, part }) => {
    const featureValue = join.valueByCode.get(feature.code);
    const selected = state.selectedCode === feature.code;
    const group = createSvgElement("g", {
      class: `map-feature${selected ? " is-selected" : ""}`,
      "data-code": feature.code,
      "data-record": record,
      tabindex: record === tabStop ? 0 : -1,
      role: "button",
      "aria-label": `${feature.name}, ${placeTypeLabel(feature)}, ${/^\d{10}$/.test(feature.code) && feature.matchStatus !== "unmatched" ? "PSGC code" : "Source identifier"} ${feature.code}. ${state.mapMode === "categories" ? `Category: ${categoryForPlace(feature.code)?.name || "Unassigned"}. ` : ""}Press Enter ${workspaceUi.categoryPaint ? "to paint with the active category" : "for details and editing"}.`
    });

    const fill = getFeatureFill(feature, featureValue, scale);
    if (part) {
      // Only a place's largest island takes keyboard focus; the others stay clickable.
      if (!part.main) { for (const key of ["tabindex", "role", "aria-label"]) group.removeAttribute(key); group.setAttribute("aria-hidden", "true"); }
      if (part.walls) group.appendChild(createSvgElement("path", { class: "map-wall", d: part.walls, fill: wallColor(feature, fill) }));
    }
    const path = createSvgElement("path", {
      d: part ? part.rings.map(pathFromPolygon).join(" ") : mapGeometryPath(feature),
      fill,
      "fill-rule": "evenodd",
      ...landOpacity(),
      stroke: selected ? state.highlightColor : dashed ? "none" : state.borderColor,
      "stroke-width": selected ? renderedBorderWidth + 1.4 : renderedBorderWidth,
      "stroke-linejoin": "round",
      "vector-effect": "non-scaling-stroke"
    });
    group.appendChild(path);

    fragment.appendChild(group);
  });
  geography.appendChild(fragment);
  if (dashed) renderDashedBorders(visibleFeatures, renderedBorderWidth, geography);
  if (!mapSpatialIndex && typeof appendMapEditingSelection === "function") appendMapEditingSelection(geography, visibleFeatures);
  renderBubbles(visibleFeatures, join, viewBox, geography);
  renderPlaceLabels(visibleFeatures, join, viewBox, geography);
  if (typeof renderPoints === "function") renderPoints(viewBox, geography);
  const layout = createSvgElement("g", { class: "map-layout" });
  el.mapSvg.appendChild(layout);
  renderNavigationLayout(focusedLayoutItem);
  if (restoredCamera) Promise.resolve().then(maybeLoadViewportBoundaryDetail);
}

function landOpacity() { return state.page.landOpacity < 1 ? { "fill-opacity": state.page.landOpacity } : {}; }

function cachedFeatureGeometry(feature) {
  if (!featureRenderCache.has(feature)) featureRenderCache.set(feature, { bounds: boundsFromFeatures([feature]) });
  return featureRenderCache.get(feature);
}

function mapGeometryPath(feature, batch = false) {
  const cached = cachedFeatureGeometry(feature), key = batch ? "batchPath" : "path";
  return cached[key] ??= batch ? batchPathFromFeature(feature) : pathFromFeature(feature);
}

function renderBatchedGeography(geography = el.mapSvg.querySelector(".map-geography")) {
  if (!mapSpatialIndex || !geography) return;
  const [x, y, width, height] = mapViewBox;
  if (batchedViewport && x >= batchedViewport.minX && y >= batchedViewport.minY && x + width <= batchedViewport.maxX && y + height <= batchedViewport.maxY && width * 4 >= batchedViewport.width) return;
  batchedViewport = { minX: x - width / 2, minY: y - height / 2, maxX: x + width * 1.5, maxY: y + height * 1.5, width: width * 2 };
  const items = mapSpatialIndex.query(batchedViewport);
  // Once every place is drawn, panning or zooming out never needs another build.
  if (items.length === renderedFeatures.length) Object.assign(batchedViewport, { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 });
  geography.replaceChildren();
  if (typeof renderLandArt === "function") renderLandArt(renderedFeatures, mapContentViewBox, geography);
  const batches = new Map(), selected = [];
  renderedBatchOrder = new Map();
  for (const item of items.sort((a, b) => a.record - b.record)) {
    if (item.feature.code === state.selectedCode) selected.push(item);
    const color = getFeatureFill(item.feature, renderedValues.get(item.feature.code), renderedScale);
    if (!batches.has(color)) batches.set(color, []);
    batches.get(color).push(item.feature);
  }
  for (const [color, features] of batches) {
    renderedBatchOrder.set(color, renderedBatchOrder.size);
    geography.appendChild(createSvgElement("path", {
    class: "map-batch", d: features.map((feature) => mapGeometryPath(feature, true)).join(" "), fill: color, "fill-rule": "nonzero", ...landOpacity(),
    stroke: state.borderColor, "stroke-width": renderedBorderWidth, "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke", "data-feature-count": features.length
    }));
  }
  for (const { feature, record } of selected) geography.appendChild(selectedOverlay(feature, record));
  if (typeof appendMapEditingSelection === "function") appendMapEditingSelection(geography, renderedFeatures);
}

function selectedOverlay(feature, record) {
    const group = createSvgElement("g", { class: "map-feature is-selected", "data-code": feature.code, "data-record": record, tabindex: 0, role: "button", "aria-label": `${feature.name}. Press Enter for details and editing.` });
    group.appendChild(createSvgElement("path", { d: mapGeometryPath(feature), fill: getFeatureFill(feature, renderedValues.get(feature.code), renderedScale), "fill-rule": "evenodd", ...landOpacity(), stroke: state.highlightColor, "stroke-width": renderedBorderWidth + 1.4, "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }));
    return group;
}

// Choosing a place on the nationwide barangay map changes one outline and the side panel; its 42,000 shapes stay as they are.
function renderSelectedPlace() {
  const geography = el.mapSvg.querySelector(".map-geography");
  if (!mapSpatialIndex || !renderedJoin || !geography) { render(); return; }
  geography.querySelectorAll(".is-selected").forEach((node) => node.remove());
  renderedFeatures.forEach((feature, record) => { if (feature.code === state.selectedCode) geography.appendChild(selectedOverlay(feature, record)); });
  const features = getVisibleFeatures();
  renderSelection(renderedJoin, features);
  renderWorkspace(renderedJoin, features);
  if (state.labelMode !== "none") refreshNavigationLabels();
}

function mapFeatureFromEvent(event) {
  const group = event.target.closest?.(".map-feature");
  if (group) return renderedFeatures[Number(group.dataset.record)];
  if (!mapSpatialIndex || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return null;
  const rect = el.mapSvg.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return null;
  const point = mapPointFromClient(event.clientX, event.clientY);
  return point ? mapSpatialIndex.hit(point, ({ feature }) => feature.code === state.selectedCode ? Infinity : renderedBatchOrder.get(getFeatureFill(feature, renderedValues.get(feature.code), renderedScale)) || 0)?.feature : null;
}

function customLabelForFeature(feature, join) {
  const override = state.placeOverrides[feature.code];
  return override && Object.hasOwn(override, "label") ? override.label : String(join.importedRowByCode.get(feature.code)?.[state.labelColumn] || "");
}

function renderPlaceLabels(features, join, viewBox, target = el.mapSvg) {
  if (state.labelMode === "callout" && typeof renderCalloutLabels === "function") { renderCalloutLabels(features, join, viewBox, target); return; }
  if (state.labelMode === "none") { el.labelStatus.textContent = ""; return; }
  const font = Math.sqrt(viewBox[2] * viewBox[3]) * state.labelSize / 900, glyph = 0.56 * mapFont().wide, [left, top, across, down] = viewBox;
  const inView = features.filter((feature) => { const b = cachedFeatureGeometry(feature).bounds; return b.maxX >= left && b.minX <= left + across && b.maxY >= top && b.minY <= top + down && (feature.level !== "barangay" || feature.code === state.selectedCode || b.width * b.height > font * font * 2); });
  // Large and populous places are named first; the others appear while zooming in.
  const spread = (feature) => { const b = cachedFeatureGeometry(feature).bounds; return b.width * b.height; }, people = (feature) => feature.population || 0;
  const widest = inView.reduce((most, feature) => Math.max(most, spread(feature)), 1e-9), busiest = inView.reduce((most, feature) => Math.max(most, people(feature)), 1);
  const weight = new Map(inView.map((feature) => [feature, feature.code === state.selectedCode ? 9 : Math.sqrt(spread(feature) / widest) + Math.sqrt(people(feature) / busiest)]));
  const boxes = [], seen = new Set(), earlier = shownLabels;
  shownLabels = new Set();
  const free = (box) => !boxes.some((other) => box.x < other.x + other.width && box.x + box.width > other.x && box.y < other.y + other.height && box.y + box.height > other.y);
  for (const feature of [...weight.keys()].sort((a, b) => weight.get(b) - weight.get(a)).slice(0, 2500)) {
    if (seen.has(feature.code)) continue;
    seen.add(feature.code);
    const cache = cachedFeatureGeometry(feature);
    if (!Object.hasOwn(cache, "labelPoint")) cache.labelPoint = labelPointForFeature(feature);
    if (!cache.labelPoint) continue;
    const selected = feature.code === state.selectedCode, fontSize = font * ({ region: 1.25, city: 0.94, barangay: 0.88 }[feature.level] || 1), room = cache.bounds.width;
    const name = state.page.labelNames || typeof shortPlaceName !== "function" ? feature.name : shortPlaceName(feature.name, feature.regionCode), tight = name.length * fontSize * glyph > room;
    // A town too small for its name becomes a dot with the name beside it. Long names of wider places take two lines.
    const dot = feature.level === "city" && tight;
    const options = { fontSize, color: state.page.labelColor, halo: state.page.labelHalo, weight: state.page.labelWeight, nameLines: dot || !tight ? [name] : splitLabel(name),
      showName: ["name", "both"].includes(state.labelMode), showValue: ["value", "both"].includes(state.labelMode), customLabel: customLabelForFeature(feature, join),
      valueLabel: state.mapMode === "categories" ? categoryForPlace(feature.code)?.name || "Unassigned" : undefined };
    const value = join.valueByCode.get(feature.code), lines = formatFeatureLabel(feature, value, options);
    if (!lines.length) continue;
    const width = Math.max(...lines.map((line) => line.length)) * fontSize * glyph, height = lines.length * fontSize * 1.2, { x, y } = cache.labelPoint, gap = fontSize * 0.5, pad = fontSize * 0.18;
    const spots = dot ? [[gap, 0, "start"], [-gap, 0, "end"], [0, height / 2 + gap, "middle"], [0, -height / 2 - gap, "middle"]] : [[0, 0, "middle"], [0, height * 0.8, "middle"], [0, -height * 0.8, "middle"]];
    const placed = spots.map(([dx, dy, anchor]) => ({ point: { x: x + dx, y: y + dy }, anchor, box: { x: x + dx - (anchor === "start" ? 0 : anchor === "end" ? width : width / 2) - pad, y: y + dy - height / 2, width: width + pad * 2, height } }))
      .find(({ box }) => selected || (box.x >= left && box.x + box.width <= left + across && box.y >= top && box.y + box.height <= top + down && free(box)));
    const point = { x: x - gap / 2, y: y - gap / 2, width: gap, height: gap };
    if (!placed || (dot && !selected && !free(point))) continue;
    const label = createFeatureLabel(feature, value, { ...options, point: placed.point, anchor: placed.anchor }), look = `map-label${earlier.has(feature.code) ? "" : " is-arriving"}`;
    if (!label) continue;
    label.setAttribute("class", look);
    if (dot) {
      target.appendChild(createSvgElement("circle", { class: look, cx: x, cy: y, r: fontSize * 0.2, fill: options.halo || "#ffffff", stroke: options.color, "stroke-width": fontSize * 0.15, "pointer-events": "none" }));
      boxes.push(point);
    }
    target.appendChild(label); boxes.push(placed.box); shownLabels.add(feature.code);
    if (shownLabels.size >= 300) break;
  }
  el.labelStatus.textContent = `${shownLabels.size} ${shownLabels.size === 1 ? "name" : "names"} shown. More appear as you zoom in.`;
}
let shownLabels = new Set();

// "Negros Occidental" in two lines of about the same length.
function splitLabel(name) {
  const middle = name.length / 2, cut = [...name.matchAll(/ /g)].map(({ index }) => index).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  return name.length < 10 || cut === undefined ? [name] : [name.slice(0, cut), name.slice(cut + 1)];
}

// Circle area, not width, grows with the number. The largest circle keeps one size at every zoom.
function largestBubble(features, join) { return features.reduce((max, feature) => Math.max(max, join.valueByCode.get(feature.code) || 0), 0); }
function bubbleRadius(value, largest, viewBox) { return largest > 0 && value > 0 ? Math.min(viewBox[2], viewBox[3]) * 0.04 * Math.sqrt(value / largest) : 0; }

function renderBubbles(features, join, viewBox, target, largest = largestBubble(features, join), scale = 1) {
  if (!["bubbles", "both"].includes(state.symbol) || state.mapMode === "categories") return;
  if (state.symbol === "both") {
    if (!(join = bubbleJoin())) return;
    // An inset uses the same circle sizes as the main map.
    largest = largestBubble(scale === 1 ? features : getVisibleFeatures(), join);
  }
  // ponytail: the 2,000 largest circles; smaller ones would be specks behind them.
  const places = features.filter((feature) => join.valueByCode.get(feature.code) > 0).sort((a, b) => join.valueByCode.get(b.code) - join.valueByCode.get(a.code)).slice(0, 2000);
  const group = createSvgElement("g", { class: "map-bubbles", "pointer-events": "none", fill: bubbleColor(), "fill-opacity": 0.65, stroke: state.symbol === "both" && bubbleColor() === "#f4f1ea" ? "#1b1d21" : "#ffffff" });
  for (const feature of places) {
    const cache = cachedFeatureGeometry(feature);
    if (!Object.hasOwn(cache, "labelPoint")) cache.labelPoint = labelPointForFeature(feature);
    if (cache.labelPoint) group.appendChild(createSvgElement("circle", { cx: cache.labelPoint.x, cy: cache.labelPoint.y, r: bubbleRadius(join.valueByCode.get(feature.code), largest, viewBox) * scale, "stroke-width": 0.8, "vector-effect": "non-scaling-stroke" }));
  }
  target.appendChild(group);
}

// With two statistics, colors show the main one and circles the other.
function bubbleJoin() { return typeof joinForSource === "function" ? joinForSource(state.bubbleData) : null; }
function bubbleColor() { if (state.symbol === "both") return relativeLuminance(hexToChannels(state.backgroundColor)) < 0.2 ? "#f4f1ea" : "#1d2a3a"; const colors = state.customColors.length ? state.customColors : PALETTES[state.palette].colors; return colors[Math.max(0, colors.length - 2)]; }

function renderMapLegend(scale, features, join, viewBox, target = el.mapSvg) {
  if (!state.showMapLegend) return;
  const entries = legendEntries(scale, features, join, viewBox);
  if (!entries.length) return;
  const unit = layoutUnitsPerPixel(viewBox), size = 12 * unit * state.legendScale, padding = size * 0.8, glyph = size * 0.58 * mapFont().wide, boldGlyph = size * 0.62 * mapFont().wide;
  const symbolWidth = Math.max(size * 2, ...entries.map((entry) => (entry.radius || 0) * 2)), textLeft = symbolWidth + size * 0.8, { legendTitleSize: titleScale, legendSwatch } = state.page, titleSize = size * titleScale;
  // A bar only suits ordered color groups; circles, points and "no statistic" stay as rows under it.
  const ordered = entries.filter((entry) => entry.index >= 0), bar = state.page.legendLayout === "bar" && state.mapMode !== "categories" && ordered.length > 1 ? legendBar(scale, ordered, size, glyph, viewBox[2] * 0.85 - padding * 2) : null, listed = bar ? entries.filter((entry) => entry.index < 0) : entries;
  const columns = Math.max(1, Math.min(Number(state.legendColumns) || 1, listed.length || 1, Math.floor(viewBox[2] * 0.85 / (110 * unit)) || 1));
  // On narrow country maps the legend fits in the sea west of Luzon, which has more room than the northeast corner.
  const beside = layoutCanvasWidth() < 600 && getScope().type === "country" && columns === 1;
  const maxColumnWidth = Math.min(260 * unit, viewBox[2] * (beside ? 0.39 : 0.85) / columns), maxChars = Math.max(3, Math.floor((maxColumnWidth - padding * 2 - textLeft) / glyph));
  const heading = state.legendTitle.trim() || (state.mapMode === "categories" ? "Categories" : statisticHeading());
  const titleLines = wrapLayoutText(heading, Math.max(3, Math.floor((Math.max(bar ? bar.width + padding * 2 : 0, maxColumnWidth * columns) - padding * 2) / (boldGlyph * titleScale))));
  const rows = listed.map((entry) => ({ ...entry, lines: wrapLayoutText(entry.label, maxChars) }));
  const columnWidth = Math.min(Math.max(maxColumnWidth, bar ? (bar.width + padding * 2) / columns : 0), Math.max(
    ...rows.flatMap((row) => row.lines.map((line) => padding * 2 + textLeft + line.length * glyph)),
    ...titleLines.map((line) => (padding * 2 + line.length * boldGlyph * titleScale) / columns), bar ? (bar.width + padding * 2) / columns : 0
  ));
  const rowsPerColumn = Math.ceil(rows.length / columns), rowHeight = (row) => Math.max(1.5 * size, (row.lines.length * 1.2 + 0.3) * size, (row.radius || 0) * 2.1);
  const width = columnWidth * columns;
  const height = padding * 2 + titleLines.length * titleSize * 1.25 + size * 0.5 + (bar ? bar.height : 0) + Math.max(0, ...Array.from({ length: columns }, (_, index) => rows.slice(index * rowsPerColumn, (index + 1) * rowsPerColumn).reduce((sum, row) => sum + rowHeight(row), 0)));
  const legend = createSvgElement("g", { class: "map-export-legend", "font-family": mapFontFamily(), "font-size": size, fill: state.legendTextColor });
  legend.appendChild(createSvgElement("rect", { x: 0, y: 0, width, height, rx: size * state.page.legendRadius, fill: state.legendBackgroundColor, "fill-opacity": state.legendBackgroundOpacity, ...(state.page.legendOutline ? { stroke: state.page.legendOutline, "stroke-width": size * 0.08 } : {}) }));
  let top = padding;
  titleLines.forEach((line) => { const text = createSvgElement("text", { x: padding, y: top + titleSize, "font-size": titleSize, "font-weight": 700 }); text.textContent = line; legend.appendChild(text); top += titleSize * 1.25; });
  top += size * 0.5;
  if (bar) { bar.draw(legend, padding, top); top += bar.height; }
  const rowTop = top;
  rows.forEach((row, rowIndex) => {
    const column = Math.floor(rowIndex / rowsPerColumn), left = padding + column * columnWidth;
    if (rowIndex % rowsPerColumn === 0) top = rowTop;
    legend.appendChild(row.radius ? createSvgElement("circle", { cx: left + symbolWidth / 2, cy: top + rowHeight(row) / 2, r: row.radius, fill: row.color, "fill-opacity": row.solid ? 1 : 0.65 }) : createSvgElement("rect", { x: left + (legendSwatch === "round" ? size * 0.4 : 0), y: top + (legendSwatch === "line" ? size * 0.42 : 0), width: size * (legendSwatch === "round" ? 1.2 : 2), height: size * (legendSwatch === "line" ? 0.36 : 1.2), rx: legendSwatch === "round" ? size * 0.6 : 0, fill: row.color, stroke: state.legendTextColor, "stroke-opacity": 0.3, "stroke-width": 0.6, "vector-effect": "non-scaling-stroke" }));
    row.lines.forEach((line, index) => { const text = createSvgElement("text", { x: left + textLeft, y: top + (row.radius ? rowHeight(row) / 2 + size * 0.35 : size) + size * index * 1.2 }); text.textContent = line; legend.appendChild(text); });
    top += rowHeight(row);
  });
  const canvasWidth = layoutCanvasWidth();
  const textBottom = [...target.querySelectorAll('[data-layout-item="title"], [data-layout-item="subtitle"]')].reduce((bottom, node) => {
    const metrics = layoutItemMetrics.get(node);
    return Math.max(bottom, Number(node.getAttribute("data-layout-y")) + (metrics?.height || 0) / viewBox[3]);
  }, 0);
  const near = 0.04 + pageInset(), far = 0.96 - pageInset() - width / viewBox[2], below = Math.max(0.14, textBottom + 0.035), low = 0.9 - pageInset() - height / viewBox[3], usual = { x: beside ? near : far, y: canvasWidth < 600 ? below : 0.045 + pageInset() };
  addLayoutItem("legend", legend, viewBox, target, { width, height }, state.layoutPositions.legend || features.length > 3000 ? usual : clearestSpot([usual, ...[0, 1, 0.25, 0.5, 0.75].flatMap((step) => [near, far].map((x) => ({ x, y: below + Math.max(0, low - below) * step }))), ...[0, 1].map((step) => ({ x: (near + far) / 2, y: below + Math.max(0, low - below) * step }))], [width / viewBox[2], height / viewBox[3]], features, viewBox === mapViewBox ? mapFittedViewBox : viewBox));
}

// A name half hidden by the legend is worse than none; it returns when the legend moves away.
function clearCoveredLabels() {
  const legend = el.mapSvg.querySelector('[data-layout-item="legend"]'), metrics = legend && layoutItemMetrics.get(legend);
  if (!metrics || typeof legend.getBBox !== "function") return;
  const [x, y, width, height] = mapViewBox, left = x + Number(legend.getAttribute("data-layout-x")) * width, top = y + Number(legend.getAttribute("data-layout-y")) * height;
  const right = left + metrics.width / metrics.viewBox[2] * width, bottom = top + metrics.height / metrics.viewBox[3] * height;
  for (const label of el.mapSvg.querySelectorAll(".map-geography > text.map-label")) {
    const box = label.getBBox(), covered = box.x < right && box.x + box.width > left && box.y < bottom && box.y + box.height > top, dot = label.previousElementSibling;
    for (const node of dot?.tagName === "circle" && dot.classList.contains("map-label") ? [label, dot] : [label]) if (covered) node.setAttribute("display", "none"); else node.removeAttribute("display");
  }
}

// The first spot along the edges without land under it, or the one that hides the least.
// ponytail: looks at 100 points per spot, so a tiny island can slip between them; use more points if that matters. It follows the fitted map, so it stays put while zooming.
function clearestSpot(spots, [width, height], features, view) {
  if (!view) return spots[0];
  const hidden = spots.map((spot) => {
    const left = view[0] + spot.x * view[2], top = view[1] + spot.y * view[3], right = left + width * view[2], bottom = top + height * view[3];
    const rings = features.filter((feature) => { const { bounds } = cachedFeatureGeometry(feature); return bounds.maxX > left && bounds.minX < right && bounds.maxY > top && bounds.minY < bottom; }).flatMap((feature) => feature.polygons);
    return rings.length ? Array.from({ length: 100 }, (_, index) => ({ x: left + (index % 10 + 0.5) / 10 * (right - left), y: top + (Math.floor(index / 10) + 0.5) / 10 * (bottom - top) })).filter((point) => rings.some((ring) => selectionPolygonContains(point, ring))).length : 0;
  });
  return spots[hidden.indexOf(Math.min(...hidden))];
}

// One strip of color with the values where each group ends written below it.
function legendBar(scale, entries, size, glyph, room) {
  const named = state.legendLabels.some((label) => label?.trim()), edges = named ? entries.map((entry) => entry.label) : scale.labels?.length === entries.length + 1 ? scale.labels : [entries[0].autoLabel, ...entries.slice(1).map(() => ""), entries.at(-1).autoLabel];
  const longest = Math.max(...edges.map((label) => label.length)) * glyph * 0.85, overhang = named ? 0 : longest / 2, step = Math.min(Math.max(size * 2.2, longest + size * 0.6), (room - overhang * 2) / entries.length), every = Math.max(1, Math.ceil((longest + size * 0.3) / step)), last = edges.length - 1;
  return { width: step * entries.length + overhang * 2, height: size * 2.6, draw(legend, left, top) {
    entries.forEach((entry, index) => legend.appendChild(createSvgElement("rect", { x: left + overhang + index * step, y: top, width: step, height: size * 1.1, fill: entry.color })));
    edges.forEach((label, index) => {
      // When labels would touch, only some are written; the last one always is.
      if (!label || label.endsWith("∞") || (index !== last && (index % every || last - index < every))) return;
      const text = createSvgElement("text", { x: left + overhang + (index + (named ? 0.5 : 0)) * step, y: top + size * 2.05, "font-size": size * 0.85, "text-anchor": "middle" }); text.textContent = label; legend.appendChild(text);
    });
  } };
}

function legendEntries(scale, features, join, viewBox = null) {
  const entries = colorLegendEntries(scale, features, join, viewBox);
  if (!viewBox) return entries;
  const circles = state.symbol === "both" && state.mapMode !== "categories" ? bubbleJoin() : null, largest = circles ? largestBubble(features, circles) : 0;
  if (largest > 0) for (const value of [largest, Number((largest / 5).toPrecision(1))]) entries.push({ color: bubbleColor(), radius: bubbleRadius(value, largest, viewBox), label: value === largest ? `${sourceLabel(state.bubbleData)}: ${formatNumber(value)}` : formatNumber(value), index: -1 });
  if (state.points.length && typeof pointRadius === "function") entries.push({ color: state.pointColor, radius: pointRadius(viewBox), solid: true, label: state.pointsLabel.trim() || "Points", index: -1 });
  return entries;
}

function colorLegendEntries(scale, features, join, viewBox = null) {
  if (state.mapMode === "categories") {
    const used = new Set(features.map((feature) => categoryForPlace(feature.code)?.id));
    const entries = state.categoryGroups.filter((group) => used.has(group.id)).map((group) => ({ color: typeof categoryPatternFill === "function" ? categoryPatternFill(group) : group.color, label: group.name, index: -1 }));
    if (state.legendShowMissing && used.has(undefined)) entries.push({ color: state.missingColor, label: "Unassigned", index: -1 });
    return entries;
  }
  const values = [...new Set(features.map((feature) => feature.code))].map((code) => join.valueByCode.get(code)).filter(Number.isFinite);
  if (state.symbol === "bubbles" && viewBox) {
    const largest = Math.max(0, ...values), round = (value) => Number(value.toPrecision(1));
    const sizes = largest > 0 ? [largest, round(largest / 4), round(largest / 20)] : [];
    const missing = state.legendShowMissing && features.some((feature) => !Number.isFinite(join.valueByCode.get(feature.code)));
    return [...sizes.map((value) => ({ color: bubbleColor(), radius: bubbleRadius(value, largest, viewBox), label: formatNumber(value), index: -1 })),
      ...(missing ? [{ color: state.missingColor, label: state.legendMissingLabel.trim() || "No statistic", index: -1 }] : [])];
  }
  const min = scale.domain?.[0] ?? (values.length ? Math.min(...values) : 0), max = scale.domain?.[1] ?? (values.length ? Math.max(...values) : 0);
  const entries = values.length ? scale.colors.map((color, index) => {
    const automatic = state.classification === "highlight" ? "With statistic" : scale.labels?.length === scale.colors.length + 1
      ? scale.labels[index] === "−∞" ? `${scale.labels[index + 1]} or less` : scale.labels[index + 1] === "+∞" ? `Over ${scale.labels[index]}` : `${scale.labels[index]} – ${scale.labels[index + 1]}` : formatNumber(min + (max - min) * index / Math.max(1, scale.colors.length - 1));
    return { color, label: state.legendLabels[index]?.trim() || automatic, autoLabel: automatic, index };
  }) : [];
  if (state.legendShowMissing && features.some((feature) => !Number.isFinite(join.valueByCode.get(feature.code)))) entries.push({ color: state.missingColor, label: state.legendMissingLabel.trim() || "No statistic", index: -1 });
  return entries;
}

// Once a page holds design items, text follows the page instead of the screen, so a design looks the same on a phone and in files.
function layoutUnitsPerPixel(viewBox) { return state.designItems.length ? Math.sqrt(viewBox[2] * viewBox[3]) / 620 : viewBox[2] / Math.max(1, el.mapSvg.getBoundingClientRect().width); }
function layoutCanvasWidth() { return state.designItems.length ? 1000 : el.mapSvg.getBoundingClientRect().width; }

function wrapLayoutText(text, length) {
  return String(text).split(/\r?\n/).flatMap((paragraph) => {
    const lines = [""];
    for (const word of paragraph.trim().split(/\s+/)) {
      const parts = word.match(new RegExp(`.{1,${Math.max(1, length)}}`, "gu")) || [""];
      for (const part of parts) {
        if (lines.at(-1) && lines.at(-1).length + part.length + 1 > length) lines.push(part);
        else lines[lines.length - 1] += (lines.at(-1) ? " " : "") + part;
      }
    }
    return lines;
  });
}

function addLayoutItem(id, group, viewBox, target, fallback, defaultPosition) {
  group.setAttribute("data-layout-item", id);
  group.setAttribute("class", `${group.getAttribute("class") || ""} layout-item${layoutEditor.selected === id || layoutEditor.also.includes(id) ? " is-layout-selected" : ""}`.trim());
  target.appendChild(group);
  const measured = group.getBBox?.();
  const box = measured?.width > 0 && measured?.height > 0 ? measured : { x: 0, y: 0, ...fallback };
  const margin = 6 * layoutUnitsPerPixel(viewBox);
  // Design items keep the size they were given and may run past the edge of the page.
  const free = state.designItems.some((item) => item.id === id);
  const fit = free ? 1 : Math.max(0.001, Math.min(1, (viewBox[2] - margin * 2) / box.width, (viewBox[3] - margin * 2) / box.height));
  const rotation = state.designItems.find((item) => item.id === id)?.rotation || 0;
  layoutItemMetrics.set(group, { box, fit, free, rotation, width: box.width * fit, height: box.height * fit, viewBox });
  positionLayoutItem(group, state.layoutPositions[id] || (typeof defaultPosition === "function" ? defaultPosition(layoutItemMetrics.get(group)) : defaultPosition));
  if (layoutEditor.enabled) {
    group.setAttribute("tabindex", "0"); group.setAttribute("role", "button");
    group.setAttribute("aria-label", `Move ${id === "source" ? "source note" : typeof designItemName === "function" ? designItemName(id) : id}. Arrow keys move; Shift moves farther.`);
    group.appendChild(createSvgElement("rect", { "data-editor-only": "true", class: "layout-edit-outline", x: box.x, y: box.y, width: box.width, height: box.height, fill: "transparent", stroke: "#2563b0", "stroke-width": 1.5 * layoutUnitsPerPixel(viewBox) / fit, "stroke-dasharray": `${4 * layoutUnitsPerPixel(viewBox) / fit} ${3 * layoutUnitsPerPixel(viewBox) / fit}` }));
  }
}

function positionLayoutItem(group, position) {
  const metrics = layoutItemMetrics.get(group);
  if (!metrics) return null;
  const { box, fit, free, rotation, width, height, viewBox: [x, y, canvasWidth, canvasHeight] } = metrics;
  const marginX = Math.min(0.02, 6 / Math.max(1, el.mapSvg.getBoundingClientRect().width));
  const marginY = marginX * canvasWidth / canvasHeight;
  const next = free ? { x: clamp(position.x, 0.02 - width / canvasWidth, 0.98), y: clamp(position.y, 0.02 - height / canvasHeight, 0.98) } : { x: clamp(position.x, marginX, Math.max(marginX, 1 - width / canvasWidth - marginX)), y: clamp(position.y, marginY, Math.max(marginY, 1 - height / canvasHeight - marginY)) };
  group.setAttribute("transform", `translate(${x + next.x * canvasWidth} ${y + next.y * canvasHeight}) scale(${fit}) translate(${-box.x} ${-box.y})${rotation ? ` rotate(${rotation} ${box.x + box.width / 2} ${box.y + box.height / 2})` : ""}`);
  group.setAttribute("data-layout-x", next.x); group.setAttribute("data-layout-y", next.y);
  return next;
}

function selectLayoutItem(id, keep = false) {
  if (id && !["legend", "title", "subtitle", "source"].includes(id) && !(typeof isDesignItem === "function" && isDesignItem(id))) return;
  // In the page editor, choosing one item of a group chooses the whole group.
  if (layoutEditor.design) { const chosen = selectedLayoutIds(); layoutEditor.also = keep && chosen.includes(id) ? chosen.filter((other) => other !== id) : groupMembers(id); } else layoutEditor.also = [];
  layoutEditor.selected = id;
  el.mapSvg.querySelectorAll("[data-layout-item]").forEach((group) => group.classList.toggle("is-layout-selected", group.getAttribute("data-layout-item") === id || layoutEditor.also.includes(group.getAttribute("data-layout-item"))));
  syncLayoutControls();
  if (typeof syncDesignControls === "function") syncDesignControls(true);
}

function setLayoutEditMode(enabled) {
  if (layoutEditor.design && !enabled && workspaceUi.activePanel === "design") { selectLayoutItem(""); return; }
  const wasEnabled = layoutEditor.enabled;
  const active = typeof document !== "undefined" ? document.activeElement : null;
  const onLayoutItem = Boolean(active?.closest?.("[data-layout-item]")) && (!el.mapSvg?.contains || el.mapSvg.contains(active));
  layoutEditor.design = false;
  if (enabled && typeof mapEditing !== "undefined" && mapEditing.tool !== "inspect") setMapEditingTool("inspect");
  if (enabled && workspaceUi.categoryPaint) setCategoryPaint(false);
  cancelMapGesture?.();
  layoutEditor.enabled = Boolean(enabled);
  hideTooltip();
  if (enabled) closeWorkspacePanel();
  el.mapSvg.classList.toggle("is-arranging", layoutEditor.enabled);
  renderNavigationLayout();
  if (enabled && !el.mapSvg.querySelector(`[data-layout-item="${layoutEditor.selected}"]`)) {
    const first = el.mapSvg.querySelector("[data-layout-item]");
    if (first) selectLayoutItem(first.getAttribute("data-layout-item"));
    else { layoutEditor.enabled = false; el.mapSvg.classList.remove("is-arranging"); }
  }
  syncLayoutControls();
  if (layoutEditor.enabled) el.mapSvg.querySelector(`[data-layout-item="${layoutEditor.selected}"]`)?.focus?.();
  else if (wasEnabled && onLayoutItem) {
    const isVisible = (node) => Boolean(node && !node.hidden && !node.disabled && node.isConnected !== false
      && node.getAttribute?.("hidden") == null && node.getAttribute?.("aria-hidden") !== "true"
      && !node.closest?.("[hidden]") && !node.closest?.("[inert]") && !node.closest?.('[aria-hidden="true"]')
      && (typeof node.getClientRects !== "function" || node.getClientRects().length > 0));
    const fallback = [el.arrangeMapButton, el.fitMapButton].find(isVisible)
      || [...(el.mapSvg?.querySelectorAll?.(".map-feature") || [])].find((node) => node.getAttribute?.("role") && node.getAttribute?.("tabindex") === "0" && isVisible(node));
    fallback?.focus?.();
  }
}

function moveLayoutItem(id, position) {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return;
  const group = el.mapSvg.querySelector(`[data-layout-item="${id}"]`);
  if (!group) return;
  const next = positionLayoutItem(group, position);
  if (next) state.layoutPositions[id] = next;
  if (typeof updateCalloutLines === "function") updateCalloutLines();
  selectLayoutItem(id, true);
}

function setLayoutPreset(id, preset) {
  const group = el.mapSvg.querySelector(`[data-layout-item="${id}"]`), metrics = group && layoutItemMetrics.get(group);
  if (!metrics) return;
  const width = metrics.width / metrics.viewBox[2], height = metrics.height / metrics.viewBox[3];
  const positions = { "top-left": { x: 0.025, y: 0.025 }, "top-right": { x: 0.975 - width, y: 0.025 }, "bottom-left": { x: 0.025, y: 0.975 - height }, "bottom-right": { x: 0.975 - width, y: 0.975 - height }, center: { x: (1 - width) / 2, y: (1 - height) / 2 } };
  if (positions[preset]) moveLayoutItem(id, positions[preset]);
}

function resetLayoutPositions() { cancelMapGesture?.(); state.layoutPositions = {}; renderNavigationLayout(); syncLayoutControls(); }

function mapBoxForCanvas(fittedBox, size) {
  const fitTolerance = mapFittedViewBox ? Math.min(mapFittedViewBox[2], mapFittedViewBox[3]) * 1e-7 : 0;
  if (!mapViewBox || !mapCanvasSize || !mapFittedViewBox || mapViewBox.every((value, index) => Math.abs(value - mapFittedViewBox[index]) <= fitTolerance)) return fittedBox;
  const [x, y, width, height] = mapViewBox;
  const unitsPerPixel = width / mapCanvasSize.width;
  const newWidth = size.width * unitsPerPixel, newHeight = size.height * unitsPerPixel;
  return [x + (width - newWidth) / 2, y + (height - newHeight) / 2, newWidth, newHeight];
}

function resizeMapViewport() {
  if (!mapViewBox || !mapContentViewBox) return;
  const { width, height } = el.mapSvg.getBoundingClientRect();
  if (width <= 0 || height <= 0 || (mapCanvasSize?.width === width && mapCanvasSize?.height === height)) return;
  cancelMapGesture?.();
  const fittedBox = fitExportViewBox(mapContentViewBox, width, height);
  const box = mapBoxForCanvas(fittedBox, { width, height });
  mapCanvasSize = { width, height };
  mapFittedViewBox = fittedBox;
  updateMapViewport(box);
  renderNavigationLayout();
  refreshNavigationLabels();
}

function renderNavigationLayout(focusedItem = document.activeElement?.closest?.("[data-layout-item]")?.getAttribute("data-layout-item")) {
  const layout = el.mapSvg.querySelector(".map-layout");
  if (!layout || !renderedJoin) return;
  const backdrop = el.mapSvg.querySelector(".map-backdrop") || layout;
  layout.replaceChildren();
  if (backdrop !== layout) { backdrop.replaceChildren(); backdrop.removeAttribute("transform"); }
  layout.removeAttribute("transform");
  mapLayoutViewBox = [...mapViewBox];
  const art = typeof pageArt === "function" ? pageArt(mapViewBox) : null;
  if (art) backdrop.appendChild(art.under);
  if (state.showLayoutText) renderLayoutText(mapViewBox, layout);
  renderMapLegend(renderedScale || buildScale(renderedFeatures, renderedValues), renderedFeatures, renderedJoin, mapViewBox, layout);
  if (typeof renderMapInset === "function") renderMapInset(mapViewBox, layout, renderedJoin);
  if (typeof renderDesignItems === "function") renderDesignItems(mapViewBox, layout, backdrop);
  if (art) layout.appendChild(art.over);
  el.mapSvg.classList.toggle("is-arranging", layoutEditor.enabled);
  if (layoutEditor.enabled && focusedItem) el.mapSvg.querySelector(`[data-layout-item="${focusedItem}"]`)?.focus?.();
  clearCoveredLabels();
}

// Repainting thousands of shapes per frame is the slow part of a gesture. While one is active, large maps
// keep the painted geography and only move its layer; settleMapViewport then repaints it sharply in place.
function moveMapViewport(box) {
  const geography = renderedFeatures.length > 500 || renderedFeatures[0]?.parts || state.page.coast !== "none" || state.page.shadowBlur ? el.mapSvg.querySelector(".map-geography") : null;
  if (!geography) { updateMapViewport(box); return; }
  if (!mapPaintedViewBox) {
    mapPaintedViewBox = mapViewBox;
    geography.removeAttribute("clip-path");
    geography.classList.add("is-moving");
  }
  mapViewBox = box;
  const [x, y, width] = mapPaintedViewBox, scale = width / box[2];
  geography.style.transform = `translate(${x - box[0] * scale}px, ${y - box[1] * scale}px) scale(${scale})`;
  renderBatchedGeography(geography);
  if (typeof updateCalloutLines === "function") updateCalloutLines();
}

function settleMapViewport() { if (mapPaintedViewBox) updateMapViewport(mapViewBox); }

function updateMapViewport(box) {
  if (mapPaintedViewBox) {
    mapPaintedViewBox = null;
    const geography = el.mapSvg.querySelector(".map-geography");
    geography?.classList.remove("is-moving");
    geography?.setAttribute("clip-path", "url(#map-viewport-clip)");
    if (geography) geography.style.transform = "";
  }
  mapViewBox = box;
  el.mapSvg.setAttribute("viewBox", box.join(" "));
  el.mapSvg.querySelectorAll(".map-background, .map-viewport-clip").forEach((node) => {
    ["x", "y", "width", "height"].forEach((key, index) => node.setAttribute(key, box[index]));
  });
  if (mapLayoutViewBox) for (const layout of el.mapSvg.querySelectorAll(".map-layout, .map-backdrop")) {
    const [x, y, width, height] = mapLayoutViewBox;
    layout.setAttribute("transform", `translate(${box[0]} ${box[1]}) scale(${box[2] / width} ${box[3] / height}) translate(${-x} ${-y})`);
  }
  renderBatchedGeography();
  if (typeof updateCalloutLines === "function") updateCalloutLines();
}

function refreshNavigationLabels() {
  settleMapViewport();
  clearTimeout(mapLabelTimer);
  mapLabelTimer = null;
  const geography = el.mapSvg.querySelector(".map-geography");
  if (!geography || !renderedJoin) return;
  geography.querySelectorAll(".map-label, .map-bubbles, .map-points").forEach((node) => node.remove());
  const width = borderWidthFor(renderedFeatures, mapViewBox, mapCanvasSize?.width || 900);
  if (width !== renderedBorderWidth) {
    renderedBorderWidth = width;
    geography.querySelectorAll(".map-batch, .map-borders, .map-feature > path").forEach((node) => node.setAttribute("stroke-width", node.parentNode?.classList?.contains("is-selected") ? width + 1.4 : width));
  }
  renderBubbles(renderedFeatures, renderedJoin, mapViewBox, geography);
  renderPlaceLabels(renderedFeatures, renderedJoin, mapViewBox, geography);
  if (typeof renderPoints === "function") renderPoints(mapViewBox, geography);
  if (state.designItems.some((item) => item.type === "scale")) renderNavigationLayout();
  clearCoveredLabels();
  if (typeof requestBasemap === "function") requestBasemap();
  maybeLoadViewportBoundaryDetail();
}

function mapPointFromClient(clientX, clientY) {
  const matrix = el.mapSvg.getScreenCTM();
  if (!matrix) return null;
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  if (!mapPaintedViewBox) return point;
  const scale = mapViewBox[2] / mapPaintedViewBox[2];
  return new DOMPoint(mapViewBox[0] + (point.x - mapPaintedViewBox[0]) * scale, mapViewBox[1] + (point.y - mapPaintedViewBox[1]) * scale);
}

function zoomMap(factor, anchor = null) {
  if (!mapViewBox || !Number.isFinite(factor) || factor <= 0) return;
  const [x, y, width, height] = mapViewBox;
  const fittedWidth = mapFittedViewBox?.[2] || width;
  const newWidth = clamp(width * factor, Math.max(1e-9, fittedWidth / 4096), fittedWidth * 8);
  if (newWidth === width) return;
  const ratio = newWidth / width;
  const point = anchor || { x: x + width / 2, y: y + height / 2 };
  moveMapViewport([point.x - (point.x - x) * ratio, point.y - (point.y - y) * ratio, newWidth, height * ratio]);
  hideTooltip();
  clearTimeout(mapLabelTimer);
  mapLabelTimer = setTimeout(refreshNavigationLabels, 120);
}

// Tab reaches the map once; arrow keys then move to the nearest place in that direction.
function focusNeighbor(group, key) {
  const center = (feature) => { const { bounds } = cachedFeatureGeometry(feature); return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }; };
  const origin = center(renderedFeatures[Number(group.dataset.record)]), horizontal = key === "ArrowLeft" || key === "ArrowRight", sign = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  let best = null, bestDistance = Infinity;
  for (const node of el.mapSvg.querySelectorAll(".map-feature")) {
    if (!node.getAttribute("role")) continue;
    const point = center(renderedFeatures[Number(node.dataset.record)]), dx = point.x - origin.x, dy = point.y - origin.y;
    const ahead = sign * (horizontal ? dx : dy), aside = Math.abs(horizontal ? dy : dx), distance = ahead + aside * 2;
    if (ahead > 0 && aside <= ahead * 2 && distance < bestDistance) { best = node; bestDistance = distance; }
  }
  if (!best) return;
  group.setAttribute("tabindex", "-1"); best.setAttribute("tabindex", "0"); best.focus();
}

function bindMapNavigation() {
  let drag = null, moved = false, pinch = null;
  const touches = new Map();
  const cancelPinch = () => {
    const ids = [...touches.keys()];
    touches.clear(); pinch = null; drag = null; moved = true;
    for (const id of ids) if (el.mapSvg.hasPointerCapture?.(id)) el.mapSvg.releasePointerCapture(id);
    el.mapSvg.classList.remove("is-panning");
    refreshNavigationLabels();
  };
  const finishDrag = (event) => {
    if (event.type === "lostpointercapture" && event.target !== el.mapSvg && el.mapSvg.hasPointerCapture?.(event.pointerId)) return;
    if (pinch && touches.has(event.pointerId)) {
      if (event.type !== "pointerup") { cancelPinch(); return; }
      touches.delete(event.pointerId); pinch = null;
      settleMapViewport();
      if (el.mapSvg.hasPointerCapture?.(event.pointerId)) el.mapSvg.releasePointerCapture(event.pointerId);
      const remaining = [...touches.entries()][0], matrix = el.mapSvg.getScreenCTM();
      drag = remaining && matrix ? { id: remaining[0], x: remaining[1].x, y: remaining[1].y,
        box: [...mapViewBox], inverse: matrix.inverse() } : null;
      if (!drag) { touches.clear(); el.mapSvg.classList.remove("is-panning"); }
      refreshNavigationLabels();
      return;
    }
    if (!drag || event.pointerId !== drag.id) return;
    touches.delete(event.pointerId);
    const finished = drag, dragged = moved;
    if (event.type === "pointercancel") moved = true;
    drag = null;
    if (el.mapSvg.hasPointerCapture?.(event.pointerId)) el.mapSvg.releasePointerCapture(event.pointerId);
    el.mapSvg.classList.remove("is-panning");
    if (finished.layoutId) {
      if (layoutEditor.design) { clearSnapGuides(); if (event.type === "pointercancel") Object.assign(state.layoutPositions, finished.starts); }
      if (event.type === "pointercancel") {
        if (finished.savedPosition) state.layoutPositions[finished.layoutId] = finished.savedPosition;
        else delete state.layoutPositions[finished.layoutId];
        renderNavigationLayout();
      }
      syncLayoutControls();
    } else if (dragged) refreshNavigationLabels();
  };
  cancelMapGesture = () => { if (pinch) cancelPinch(); else if (drag) finishDrag({ pointerId: drag.id, type: "pointercancel" }); };
  const select = (event) => {
    if (event.type === "click" && moved) { moved = false; return; }
    if (typeof consumeMapEditingClick === "function" && consumeMapEditingClick(event)) return;
    if (layoutEditor.enabled) {
      const item = event.target.closest?.("[data-layout-item]");
      if (layoutEditor.picking && !item && pickCalloutPlace(mapFeatureFromEvent(event))) return;
      // Shift was already handled when the pointer went down.
      if (item) { if (!(layoutEditor.design && event.shiftKey)) selectLayoutItem(item.getAttribute("data-layout-item")); }
      else if (layoutEditor.design) selectLayoutItem("");
      return;
    }
    const feature = mapFeatureFromEvent(event);
    if (!feature) return;
    if (typeof applyMapEditingTool === "function" && applyMapEditingTool(feature, event)) return;
    if (state.mapMode === "categories" && workspaceUi.categoryPaint) {
      if (!assignPlaceCategory(feature.code, workspaceUi.activeCategoryId)) return;
      const keyboard = event.type === "keydown";
      render();
      if (keyboard) el.mapSvg.querySelector(`[data-code="${feature.code}"]`)?.focus();
      return;
    }
    state.selectedCode = feature.code === state.selectedCode && workspaceUi.editorOpen ? null : feature.code;
    workspaceUi.observedSelection = null;
    renderSelectedPlace();
  };
  el.mapSvg.addEventListener("click", select);
  el.mapSvg.addEventListener("keydown", (event) => {
    if (layoutEditor.enabled && event.key === "Escape") { event.preventDefault(); event.stopPropagation?.(); setLayoutEditMode(false); return; }
    const item = event.target.closest?.("[data-layout-item]");
    if (layoutEditor.enabled && !layoutEditor.design && item && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault(); event.stopPropagation?.();
      const amount = event.shiftKey ? 0.05 : 0.01;
      moveLayoutItem(item.getAttribute("data-layout-item"), { x: Number(item.getAttribute("data-layout-x")) + (event.key === "ArrowRight" ? amount : event.key === "ArrowLeft" ? -amount : 0), y: Number(item.getAttribute("data-layout-y")) + (event.key === "ArrowDown" ? amount : event.key === "ArrowUp" ? -amount : 0) });
      return;
    }
    const focused = event.target.closest?.(".map-feature");
    if (focused && !event.altKey && !event.ctrlKey && !event.metaKey && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      focusNeighbor(focused, event.key);
      return;
    }
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(event); }
  });
  el.mapSvg.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !mapViewBox) return;
    settleMapViewport();
    const item = event.target.closest?.("[data-layout-item]");
    if (event.pointerType === "touch" && !layoutEditor.enabled && (!item || touches.size)) {
      if (touches.size >= 2 || (!touches.size && event.isPrimary === false) || (drag && !touches.has(drag.id))) return;
      event.preventDefault();
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.size === 2) {
        const [a, b] = touches.values(), matrix = el.mapSvg.getScreenCTM();
        if (!matrix) { touches.delete(event.pointerId); return; }
        const inverse = matrix.inverse();
        pinch = { distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), box: [...mapViewBox], inverse,
          anchor: new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2).matrixTransform(inverse) };
        drag = null; moved = true;
        for (const id of touches.keys()) el.mapSvg.setPointerCapture(id);
        el.mapSvg.classList.add("is-panning"); hideTooltip();
        return;
      }
    }
    if (event.isPrimary === false || drag || pinch) return;
    event.preventDefault();
    if (layoutEditor.enabled && (item || !layoutEditor.design)) {
      if (!item) return;
      const layoutId = item.getAttribute("data-layout-item");
      if (layoutEditor.design && event.shiftKey) { toggleLayoutSelection(layoutId); moved = false; return; }
      selectLayoutItem(layoutId, true); item.focus?.();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, layoutId, position: { x: Number(item.getAttribute("data-layout-x")), y: Number(item.getAttribute("data-layout-y")) }, savedPosition: state.layoutPositions[layoutId] ? { ...state.layoutPositions[layoutId] } : null, starts: layoutEditor.design ? layoutStarts(movableIds()) : null };
      moved = false; hideTooltip();
      return;
    }
    if (item) return;
    const matrix = el.mapSvg.getScreenCTM();
    if (!matrix) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, box: [...mapViewBox], inverse: matrix.inverse() };
    moved = false;
  });
  el.mapSvg.addEventListener("pointermove", (event) => {
    if (touches.has(event.pointerId)) touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch) {
      if (!touches.has(event.pointerId)) return;
      if (!(event.buttons & 1)) { cancelPinch(); return; }
      const [a, b] = touches.values(), distance = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      const [x, y, width, height] = pinch.box, fittedWidth = mapFittedViewBox?.[2] || width;
      const newWidth = clamp(width * pinch.distance / distance, Math.max(1e-9, fittedWidth / 4096), fittedWidth * 8);
      const ratio = newWidth / width, point = new DOMPoint((a.x + b.x) / 2, (a.y + b.y) / 2).matrixTransform(pinch.inverse);
      moveMapViewport([pinch.anchor.x - (point.x - x) * ratio, pinch.anchor.y - (point.y - y) * ratio, newWidth, height * ratio]);
      hideTooltip();
      return;
    }
    if (drag) {
      if (event.pointerId !== drag.id) return;
      if (!(event.buttons & 1)) { finishDrag(event); return; }
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4 && !moved) { moved = true; el.mapSvg.setPointerCapture(event.pointerId); if (!drag.layoutId) el.mapSvg.classList.add("is-panning"); }
      if (moved) {
        if (drag.layoutId) {
          const rect = el.mapSvg.getBoundingClientRect();
          const position = { x: drag.position.x + dx / rect.width, y: drag.position.y + dy / rect.height };
          if (drag.starts) moveSelection(drag.layoutId, event.altKey ? position : snapLayoutPosition(drag.layoutId, position), drag.starts); else moveLayoutItem(drag.layoutId, position);
        } else {
          const matrix = drag.inverse;
          moveMapViewport([drag.box[0] - dx * matrix.a - dy * matrix.c, drag.box[1] - dx * matrix.b - dy * matrix.d, drag.box[2], drag.box[3]]);
        }
        hideTooltip();
      }
      return;
    }
    if (layoutEditor.enabled) { hideTooltip(); return; }
    const feature = mapFeatureFromEvent(event);
    if (feature) showTooltip(event, feature, renderedValues.get(feature.code), renderedJoin); else hideTooltip();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) el.mapSvg.addEventListener(type, finishDrag);
  el.mapSvg.addEventListener("dragstart", (event) => event.preventDefault());
  el.mapSvg.addEventListener("pointerleave", (event) => { hideTooltip(); if (!moved) finishDrag(event); });
  el.mapSvg.addEventListener("wheel", (event) => {
    if (!mapViewBox || !event.deltaY) return;
    if (typeof uiSettings === "object" && uiSettings.wheel === "ctrl" && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (drag || pinch) return;
    const point = mapPointFromClient(event.clientX, event.clientY);
    if (!point) return;
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.mapSvg.getBoundingClientRect().height : 1);
    zoomMap(Math.exp(clamp(pixels, -240, 240) * 0.002), point);
  }, { passive: false });
  if (typeof ResizeObserver === "function") {
    let pendingResize = null;
    new ResizeObserver(() => {
      if (pendingResize !== null) return;
      pendingResize = requestAnimationFrame(() => { pendingResize = null; resizeMapViewport(); });
    }).observe(el.mapSvg);
  }
}

function pageInset() { const { frame, frameInset, frameWidth } = state.page; return frame === "none" ? 0 : frameInset / 100 + frameWidth / 400 + 0.01; }

function renderLayoutText(viewBox, target = el.mapSvg) {
  const unit = layoutUnitsPerPixel(viewBox), width = viewBox[2], height = viewBox[3], { page } = state;
  const narrow = layoutCanvasWidth() < 600;
  // Inside a frame, text starts further in so the frame never crosses it.
  const inset = pageInset();
  let nextY = 0.025 + inset;
  const metric = activeMetricDetails();
  const source = [state.sourceNote, [metric.period, metric.source].filter(Boolean).join(" · "), typeof basemapCredit === "function" && el.mapSvg.contains(target) ? basemapCredit() : ""].filter(Boolean).join("\n");
  for (const [id, content, baseSize, weight, color, look] of [
    ["title", page.titleCaps ? state.layoutTitle.toUpperCase() : state.layoutTitle, 20 * page.titleSize, page.titleWeight, page.titleColor, { font: page.titleFont, align: page.titleAlign, spacing: page.titleSpacing, italic: page.titleItalic }],
    ["subtitle", state.layoutSubtitle, 12 * page.subtitleSize, 400, page.subtitleColor, { align: page.titleAlign }], ["source", source, 9 * page.sourceSize, 400, "", {}]]) {
    if (!content.trim()) continue;
    const size = baseSize * unit * state.layoutTextScale, { font, align = "left", spacing = 0, italic } = look, glyph = 0.6 * mapFont(font).wide * (id === "title" && page.titleCaps ? 1.15 : 1) + spacing;
    const maxWidth = width * (id === "source" || narrow || align !== "left" ? 0.9 : 0.62);
    const lines = wrapLayoutText(content.trim(), Math.max(8, Math.floor(maxWidth / (size * glyph))));
    const group = createSvgElement("g", { "font-family": mapFontFamily(font), fill: color || state.layoutTextColor, ...(align === "left" ? {} : { "text-anchor": align === "center" ? "middle" : "end" }), ...(spacing ? { "letter-spacing": spacing * size } : {}), ...(italic ? { "font-style": "italic" } : {}) });
    lines.forEach((line, index) => {
      const text = createSvgElement("text", { x: 0, y: size * (1 + index * 1.25), "font-size": size, "font-weight": weight });
      text.textContent = line;
      group.appendChild(text);
    });
    const block = { width: Math.max(1, ...lines.map((line) => line.length)) * size * glyph, height: size * (lines.length * 1.25) }, top = nextY;
    const position = id === "source" ? { x: 0.955 - inset - block.width / width, y: 0.975 - inset - block.height / height } : (metrics) => ({ x: align === "left" ? 0.045 + inset : align === "center" ? 0.5 - metrics.width / width / 2 : 0.955 - inset - metrics.width / width, y: top });
    addLayoutItem(id, group, viewBox, target, block, position);
    if (id !== "source") nextY += (layoutItemMetrics.get(group)?.height || block.height) / height + 0.012;
  }
}

function renderSelection(join, visibleFeatures) {
  const selected = state.selectedCode ? featureByCode(state.selectedCode) : null;
  const feature = selected;

  if (!feature) {
    el.selectionDetails.innerHTML = `<p class="empty-state">No selected geography.</p>`;
    for (const id of ["selectedPlaceLabel", "selectedPlaceValue", "applyPlaceButton", "resetPlaceButton", "drilldownButton"]) el[id].disabled = true;
    return;
  }

  const value = join.valueByCode.get(feature.code);
  for (const id of ["selectedPlaceLabel", "selectedPlaceValue", "applyPlaceButton", "resetPlaceButton"]) el[id].disabled = false;
  el.selectedPlaceValue.disabled = Boolean(state.comparison?.enabled);
  el.selectedPlaceValue.title = state.comparison?.enabled ? "Calculated comparison. Edit baseline/current cells in the Data table." : "";
  if (el.placeValueSource) el.placeValueSource.textContent = state.comparison?.enabled
    ? "Comparison is calculated from the imported columns. Edit those cells in the Data table; manual values are kept for normal statistics mode."
    : `${state.rate === "perKm2" ? "Enter the total; the map shows it per square kilometer. " : state.rate === "per1000" ? "Enter the total; the map shows it per 1,000 people. " : ""}Applied edits take priority over imported data. A blank statistic clears the value; missing is not zero.`;
  el.drilldownButton.hidden = feature.level === "barangay" || !getScopes().some((scope) => scope.type === feature.level && scope.code === feature.code);
  el.drilldownButton.textContent = ({ region: "View provinces and independent cities", province: "View cities and municipalities", city: "View barangays" })[feature.level] || "View child map";
  const draft = workspaceUi.drafts.get(feature.code);
  el.drilldownButton.disabled = false;
  if (workspaceUi.observedSelection !== state.selectedCode) el.editStatus.textContent = "";
  if (draft) el.editStatus.textContent = "Unapplied changes. Choose Apply changes to update the map.";
  el.selectedPlaceLabel.value = draft ? draft.label : customLabelForFeature(feature, join);
  el.selectedPlaceValue.value = draft ? draft.value : String(join.rawValueByCode.get(feature.code) ?? "");
  el.resetPlaceButton.textContent = join.importedRowByCode.has(feature.code) ? "Use CSV value again" : "Clear place edit";
  el.resetPlaceButton.disabled = !Object.hasOwn(state.placeOverrides, feature.code) && !draft;
  if (state.comparison?.enabled) {
    el.resetPlaceButton.textContent = "Clear custom label";
    el.resetPlaceButton.disabled = !Object.hasOwn(state.placeOverrides[feature.code] || {}, "label") && !draft;
    if (!draft) el.editStatus.textContent = "Comparison is calculated from the baseline and current columns. Edit those cells in the Data table.";
  }
  el.selectionDetails.innerHTML = `
    ${placeDetailsMarkup(feature, value, join)}
    ${visibleFeatures.filter((item) => item.code === feature.code).length > 1 ? '<p class="note">The source assigns this code to several geometry records. A statistic applies to all of them; review the coverage report before publication.</p>' : ""}
  `;
}

function renderMatchSummary(join) {
  el.matchSummary.innerHTML = [
    ["Imported rows", state.importedRows.length],
    ["Places with values", join.valueByCode.size],
    ["Rows needing attention", new Set(join.issueRows.map((issue) => issue.rowNumber)).size],
    ["Manual place edits", join.manualCount]
  ]
    .map(([label, value]) => `<div class="summary-item"><strong>${value}</strong><span>${label}</span></div>`)
    .join("");
}

function renderReviewTable(join) {
  const issues = join.issueRows.map((item) => ({
    status: item.status,
    severity: item.severity,
    code: item.code,
    rowNumber: item.rowNumber,
    inputName: item.inputName,
    matchedName: item.matchedName,
    valueText: item.valueText,
    detail: item.detail
  }));
  const issueRowNumbers = new Set(issues.map((item) => item.rowNumber));
  const matched = join.matchedRows.filter((item) => !issueRowNumbers.has(item.rowNumber)).slice(0, Math.max(0, 12 - issues.length)).map((item) => ({
    status: Number.isFinite(item.value) ? "Mapped" : "Matched",
    severity: Number.isFinite(item.value) ? "ok" : "warn",
    code: item.code,
    rowNumber: item.rowNumber,
    inputName: getImportedName(item.row),
    matchedName: item.feature.name,
    valueText: item.valueText ?? (Number.isFinite(item.value) ? formatNumber(item.value) : ""),
    detail: Number.isFinite(item.value) ? "Ready for map styling." : "Geography matched, but the value is blank or non-numeric."
  }));
  const rows = [...issues, ...matched].slice(0, 18);

  if (!state.importedRows.length) {
    el.reviewTable.innerHTML = `<p class="empty-state">No imported rows.</p>`;
    return;
  }

  if (!rows.length) {
    el.reviewTable.innerHTML = `<p class="empty-state">No import rows to review.</p>`;
    return;
  }

  el.reviewTable.innerHTML = `
    <div class="review-heading">
      <span>${join.issueRows.length ? `${join.issueRows.length} issue${join.issueRows.length === 1 ? "" : "s"} found` : "All imported rows are clean for this scope"}</span>
      <span>${join.unmatchedRows.length} unmatched</span>
    </div>
    <table class="review-table">
      <thead><tr><th>Data row</th><th>Status</th><th>Place code</th><th>Input place</th><th>Matched place</th><th>Statistic entry</th><th>Note</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (row) => `<tr class="review-row review-row-${escapeAttr(row.severity)}"><td>${row.rowNumber}</td><td><span class="status-badge status-${escapeAttr(row.severity)}">${escapeHtml(row.status)}</span></td><td><code>${escapeHtml(row.code || "-")}</code></td><td>${escapeHtml(row.inputName || "-")}</td><td>${escapeHtml(row.matchedName || "-")}</td><td>${escapeHtml(row.valueText?.trim() || "Blank")}</td><td>${escapeHtml(row.detail || "-")}</td></tr>`
          )
          .join("")}
      </tbody>
    </table>
    ${join.issueRows.length > rows.filter((row) => row.severity !== "ok").length ? `<p class="empty-state">Export issues CSV to review all problem rows.</p>` : ""}
  `;
}
