"use strict";

const dataWorkspace = { pending: null, file: null, choices: new Map(), reviewPage: 0, reviewFilter: "all", tablePage: 0, tableQuery: "", tableFilter: "all", tableOrder: "map", message: "", loading: false, request: 0, cancelRead: null };
let importReviewCache = null;

function invalidateImportReview() { importReviewCache = null; }

function captureImportReviewKey(pending, featureIndex = getLevelFeatureIndex(), scope = getScope()) {
  const adminFeatures = typeof generatedAdminFeatures !== "undefined" ? generatedAdminFeatures : null;
  const missingShapes = typeof generatedMissingShapes !== "undefined" ? generatedMissingShapes : null;
  return {
    pending,
    file: dataWorkspace.file,
    rows: pending.rows,
    rowsLength: pending.rows?.length ?? 0,
    columns: pending.columns,
    columnsLength: pending.columns?.length ?? 0,
    settingsKey: JSON.stringify(pending.settings),
    choicesKey: JSON.stringify([...dataWorkspace.choices]),
    boundarySource: state.boundarySource,
    scopeId: state.scopeId,
    level: state.level,
    scopeKey: JSON.stringify(scope),
    features: featureIndex.features,
    featuresLength: featureIndex.features?.length ?? 0,
    byCode: featureIndex.byCode,
    byCodeSize: featureIndex.byCode?.size ?? 0,
    adminFeatures,
    adminFeaturesLength: adminFeatures?.length ?? 0,
    missingShapes,
    missingShapesSize: missingShapes?.size ?? 0,
    placeChanges: typeof PLACE_CHANGES !== "undefined" ? PLACE_CHANGES : null
  };
}

function importReviewKeysMatch(a, b) {
  return a.pending === b.pending && a.file === b.file && a.rows === b.rows && a.rowsLength === b.rowsLength
    && a.columns === b.columns && a.columnsLength === b.columnsLength
    && a.settingsKey === b.settingsKey && a.choicesKey === b.choicesKey
    && a.boundarySource === b.boundarySource && a.scopeId === b.scopeId && a.level === b.level
    && a.scopeKey === b.scopeKey && a.features === b.features && a.featuresLength === b.featuresLength
    && a.byCode === b.byCode && a.byCodeSize === b.byCodeSize
    && a.adminFeatures === b.adminFeatures && a.adminFeaturesLength === b.adminFeaturesLength
    && a.missingShapes === b.missingShapes && a.missingShapesSize === b.missingShapesSize
    && a.placeChanges === b.placeChanges;
}

function normalizePlaceName(value) { return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en"); }

// Spelling differences that never distinguish two places: accents, punctuation, "City of", and saint abbreviations.
function looseNameKey(value) {
  return normalizePlaceName(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\([^)]*\)/g, " ").replace(/\b(?:bgy|brgy|barangay|city of|city|municipality of|pob(?:lacion)?)\b\.?/g, " ")
    .replace(/\bsto\b\.?/g, "santo").replace(/\bsta\b\.?/g, "santa").replace(/\bst\b\.?/g, "saint").replace(/\bgen\b\.?/g, "general").replace(/[^a-z0-9]+/g, "");
}

function editDistance(a, b, max = Infinity) {
  if (max < 0) return max + 1;
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (a.length > b.length) [a, b] = [b, a];
  const m = a.length, n = b.length;
  if (!m) return n;
  const bounded = Number.isFinite(max), band = bounded ? Math.floor(max) : n, stop = bounded ? max + 1 : Infinity;
  let prev = new Array(n + 1), curr = new Array(n + 1);
  const initEnd = bounded ? Math.min(n, band) : n;
  for (let j = 0; j <= initEnd; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const from = Math.max(1, i - band), to = Math.min(n, i + band);
    const charA = a[i - 1];
    curr[0] = i <= band ? i : stop;
    if (from > 1) curr[from - 1] = stop;
    let rowMin = curr[0];
    for (let j = from; j <= to; j++) {
      const up = bounded && j === i + band ? stop : prev[j];
      const cost = prev[j - 1] + (charA === b[j - 1] ? 0 : 1);
      const value = Math.min(curr[j - 1] + 1, up + 1, cost);
      curr[j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (bounded && rowMin > max) return stop;
    const tmp = prev; prev = curr; curr = tmp;
  }
  return bounded && prev[n] > max ? stop : prev[n];
}

// Finds the parents of any city or barangay code, loaded or not: a barangay code starts with its city's seven digits.
function smallerPlaceFinder(level) {
  const admin = new Map(generatedAdminFeatures.map((feature) => [feature.code, feature]));
  return (raw) => {
    const { code } = resolveImportedCode(raw, (item) => admin.has(item));
    const city = /^\d{10}$/.test(code) ? admin.get(`${code.slice(0, 7)}000`) : null;
    if (!city || city.level !== "city" || level === "city" && code === city.code) return null;
    return { code, target: level === "region" ? city.regionCode : level === "city" || isIndependentCity(city) ? city.code : city.provinceCode };
  };
}

// Adds city or barangay counts up to the map level. Only the first row of a repeated place is added.
function rollUpRows(parsed, settings, placeOf) {
  const totals = new Map(), seen = new Set(), problems = { unknown: 0, blank: 0, repeated: 0 };
  for (const row of parsed.rows) {
    const place = placeOf(row[settings.keyColumn]), value = parseValue(row[settings.valueColumn]);
    if (!place?.target) { problems.unknown++; continue; }
    if (!Number.isFinite(value)) { problems.blank++; continue; }
    if (seen.has(place.code)) { problems.repeated++; continue; }
    seen.add(place.code);
    const total = totals.get(place.target) || { sum: 0, places: 0 };
    total.sum += value; total.places++; totals.set(place.target, total);
  }
  return { columns: [settings.keyColumn, settings.valueColumn, "places_added"], problems, added: seen.size,
    rows: [...totals].map(([code, total]) => ({ [settings.keyColumn]: code, [settings.valueColumn]: String(Number(total.sum.toPrecision(15))), places_added: String(total.places) })) };
}

function canRollUp(pending) {
  if (state.boundarySource !== "generated" || state.level === "barangay" || pending.settings.matchMode !== "code" || pending.settings.mode !== "numeric") return false;
  const placeOf = smallerPlaceFinder(state.level), own = getLevelFeatureIndex().byCode;
  return pending.rows.slice(0, 200).some((row) => { const code = row[pending.settings.keyColumn]; return placeOf(code) && !own.has(resolveImportedCode(code, (item) => own.has(item)).code); });
}

function reviewTabularImport(parsed, settings, features, scope, choices = new Map()) {
  const byCode = new Map(features.map((feature) => [feature.code, feature])), byName = settings.matchMode === "name" ? new Map() : null;
  if (byName) for (const feature of byCode.values()) {
    const name = normalizePlaceName(feature.name);
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(feature);
  }
  let looseNames = null;
  const suggestionCache = new Map();
  const suggest = (text) => {
    const key = looseNameKey(text);
    if (!key) return [];
    if (suggestionCache.has(key)) return suggestionCache.get(key);
    if (!looseNames) {
      looseNames = new Map();
      for (const feature of byCode.values()) if (featureInScope(feature, scope)) {
        const name = looseNameKey(feature.name);
        if (!looseNames.has(name)) looseNames.set(name, []);
        looseNames.get(name).push(feature);
      }
    }
    let result;
    if (looseNames.has(key)) result = looseNames.get(key).slice(0, 12);
    // ponytail: typo search only for lists up to 2,500 names; choose a smaller area to get it for barangays.
    else if (key.length < 5 || looseNames.size > 2500) result = [];
    else {
      const limit = key.length < 8 ? 1 : 2;
      result = [];
      for (const [name, places] of looseNames) {
        if (Math.abs(name.length - key.length) > limit || editDistance(name, key, limit) > limit) continue;
        for (const place of places) {
          result.push(place);
          if (result.length === 6) break;
        }
        if (result.length === 6) break;
      }
    }
    if (suggestionCache.size < 50000) suggestionCache.set(key, result);
    return result;
  };
  const records = parsed.rows.map((row, index) => {
    const key = row[settings.keyColumn], parent = normalizePlaceName(row[settings.parentColumn]);
    const code = settings.matchMode === "name" ? null : resolveImportedCode(key, (item) => byCode.has(item));
    let candidates = code ? [byCode.get(code.code)].filter(Boolean) : byName.get(normalizePlaceName(key)) || [];
    const suggested = !code && !candidates.length;
    if (suggested) candidates = suggest(key);
    if (settings.matchMode === "name" && parent) candidates = candidates.filter((feature) => [feature.regionName, feature.provinceName, feature.cityName, feature.regionCode, feature.provinceCode, feature.cityCode].some((value) => normalizePlaceName(value) === parent));
    candidates = candidates.filter((feature) => featureInScope(feature, scope));
    const chosen = choices.has(index) ? candidates.find((feature) => feature.code === choices.get(index)) : candidates.length === 1 && !suggested ? candidates[0] : null;
    const missing = code && (PLACE_CHANGES.split[code.code] || PLACE_CHANGES.merged[code.code] || (generatedMissingShapes.has(code.code) ? "A real barangay, but no official map shape is published for it" : ""));
    const matched = [suggested ? "Matched to the place you chose" : "Matched", code?.note, code && PLACE_CHANGES.resized[code.code] && `Check the year: ${PLACE_CHANGES.resized[code.code]}`].filter(Boolean).join(". ");
    return { index, row, candidates, suggested: suggested && candidates.length > 0, recoded: Boolean(chosen && /^Older/.test(code?.note)), feature: chosen, code: chosen?.code || "",
      reason: choices.get(index) === "" ? "Excluded by you" : chosen ? matched : suggested && candidates.length ? "Similar name — confirm the place or exclude" : candidates.length > 1 ? "Ambiguous name — choose a place or exclude" : missing || "No exact place in this area and map level" };
  });
  const groups = new Map();
  for (const record of records) if (record.code) { if (!groups.has(record.code)) groups.set(record.code, []); groups.get(record.code).push(record); }
  for (const group of groups.values()) if (group.length > 1) {
    const keep = settings.duplicates === "first" ? group[0] : settings.duplicates === "last" ? group.at(-1) : null;
    for (const record of group) { record.duplicate = true; record.reason = record === keep ? "Duplicate — selected row kept" : "Duplicate — excluded"; if (record !== keep) record.code = ""; }
  }
  if (settings.mode === "numeric" && settings.valueColumn) for (const record of records) {
    if (!record.code) continue;
    const text = String(record.row[settings.valueColumn] ?? "").trim();
    if (text && !Number.isFinite(parseValue(text))) {
      record.invalidValue = true; record.code = ""; record.reason = `Excluded: non-numeric statistic in “${settings.valueColumn}”. Choose another column or import categories.`;
    } else if (!text) record.reason += " — blank statistic remains missing (not zero)";
  }
  return { records, accepted: records.filter((record) => record.code), skipped: records.filter((record) => !record.code), duplicateCount: records.filter((record) => record.duplicate).length,
    invalidValueCount: records.filter((record) => record.invalidValue).length, recodedCount: records.filter((record) => record.recoded).length, ambiguousCount: records.filter((record) => (record.candidates.length > 1 || record.suggested) && !record.feature && choices.get(record.index) !== "").length };
}

function getComparisonValueDetails(row, comparison = state.comparison) {
  const baseline = parseValue(row?.[comparison?.baselineColumn]), current = parseValue(row?.[comparison?.currentColumn]);
  let reason = "";
  if (!Number.isFinite(baseline) || !Number.isFinite(current)) reason = "Baseline or current value is missing or non-numeric; no change is calculated.";
  else if (comparison.method === "percent" && baseline === 0) reason = "Percentage change is undefined for a zero baseline; this place is shown as missing.";
  else if (comparison.method === "percent" && baseline < 0) reason = "Percentage change requires a positive baseline; use absolute change for negative baselines.";
  const value = reason ? NaN : comparison.method === "percent" ? (current - baseline) / baseline * 100 : current - baseline;
  return { baseline, current, value: Number.isFinite(value) ? value : NaN, reason: reason || (Number.isFinite(value) ? "" : "The change is outside the supported numeric range.") };
}

function getImportedRowValue(row) { return state.comparison?.enabled ? getComparisonValueDetails(row).value : parseValue(row[state.valueColumn]); }
function getImportedValueIssue(row) { return state.comparison?.enabled ? getComparisonValueDetails(row).reason : ""; }
function comparisonHeading(comparison = state.comparison) { return `${comparison?.method === "percent" ? "Percentage" : "Absolute"} change: ${comparison?.baselinePeriod || comparison?.baselineColumn || "baseline"} → ${comparison?.currentPeriod || comparison?.currentColumn || "current"}`; }
function comparisonDescription(row) {
  const details = getComparisonValueDetails(row);
  return `${comparisonHeading()}. ${state.comparison.baselineColumn}: ${Number.isFinite(details.baseline) ? formatNumber(details.baseline) : "missing"}; ${state.comparison.currentColumn}: ${Number.isFinite(details.current) ? formatNumber(details.current) : "missing"}.${details.reason ? ` ${details.reason}` : ""}`;
}

async function readTabularFile(file, sheetName = "", request = dataWorkspace.request) {
  if (file.size > 25_000_000) throw new Error("Import files must be at most 25 MB. Split larger files first.");
  const buffer = await file.arrayBuffer();
  if (request !== dataWorkspace.request) throw new Error("Import cancelled.");
  return new Promise((resolve, reject) => {
    const worker = new Worker("src/data-import-worker.js"), timeout = setTimeout(() => { finish(); reject(new Error("Import stopped after 15 seconds. Export a smaller sheet as CSV.")); }, 15000);
    const finish = () => { clearTimeout(timeout); worker.terminate(); if (dataWorkspace.cancelRead === cancel) dataWorkspace.cancelRead = null; };
    const cancel = () => { finish(); reject(new Error("Import cancelled.")); }; dataWorkspace.cancelRead = cancel;
    worker.onmessage = ({ data }) => { finish(); data.error ? reject(new Error(data.error)) : resolve(data.parsed); };
    worker.onerror = () => { finish(); reject(new Error("The file reader could not run. Serve this app over HTTP and retry with CSV or XLSX.")); };
    worker.postMessage({ buffer, fileName: file.name, sheetName }, [buffer]);
  });
}

async function importDataFile(file, sheetName = "") {
  if (!file) return;
  const request = ++dataWorkspace.request;
  dataWorkspace.cancelRead?.();
  dataWorkspace.loading = true; dataWorkspace.message = "Reading file locally…"; renderDataWorkspace();
  try {
    const parsed = await readTabularFile(file, sheetName, request);
    if (request !== dataWorkspace.request) return;
    const keyColumn = chooseColumn(parsed.columns, ["psgc_code", "psgc", "code", "name", "area_name", "location"], parsed.columns[0]);
    dataWorkspace.pending = { ...parsed, settings: { matchMode: /code|psgc/i.test(keyColumn) ? "code" : "name", keyColumn,
      parentColumn: chooseColumn(parsed.columns, ["parent", "parent_name", "city", "municipality", "province", "region"], ""),
      valueColumn: chooseNumericColumn(parsed.rows, parsed.columns, keyColumn) || parsed.columns.find((column) => column !== keyColumn) || "",
      categoryColumn: chooseColumn(parsed.columns, ["category", "group", "class"], ""), mode: "numeric", duplicates: "exclude", combine: "none" } };
    dataWorkspace.file = file; dataWorkspace.choices.clear(); dataWorkspace.reviewPage = 0; dataWorkspace.reviewFilter = "all"; invalidateImportReview();
    dataWorkspace.message = "Review the place matching and skipped rows before applying. Existing map data stays in place until Apply.";
    if (typeof setActivePanel === "function") setActivePanel("data");
  } catch (error) { if (request === dataWorkspace.request) dataWorkspace.message = error.message; }
  finally { if (request === dataWorkspace.request) { dataWorkspace.loading = false; renderDataWorkspace(); } }
}

function computeImportReviewEntry(pending) {
  const featureIndex = getLevelFeatureIndex(), scope = getScope();
  const key = captureImportReviewKey(pending, featureIndex, scope);
  const canCombine = canRollUp(pending);
  pending.rolled = pending.settings.combine === "sum" && canCombine ? rollUpRows(pending, pending.settings, smallerPlaceFinder(state.level)) : null;
  const review = reviewTabularImport(pending.rolled || pending, pending.settings, featureIndex.features, scope, dataWorkspace.choices);
  importReviewCache = { key, review, rolled: pending.rolled, canCombine };
  return importReviewCache;
}

function importReview() {
  const pending = dataWorkspace.pending;
  if (!pending) { invalidateImportReview(); return null; }
  return computeImportReviewEntry(pending).review;
}

function getDisplayImportReviewEntry(pending) {
  if (importReviewCache && importReviewCache.rolled === pending.rolled && importReviewKeysMatch(importReviewCache.key, captureImportReviewKey(pending))) return importReviewCache;
  return computeImportReviewEntry(pending);
}

function bindDataWorkspaceEvents() {
  const byId = (id) => document.getElementById(id);
  byId("pendingImportControls").addEventListener("change", (event) => {
    const pending = dataWorkspace.pending; if (!pending) return;
    if (event.target.id === "importSheetSelect") { importDataFile(dataWorkspace.file, event.target.value); return; }
    if (event.target.id === "importReviewFilter") { dataWorkspace.reviewFilter = ["all", "excluded", "ready"].includes(event.target.value) ? event.target.value : "all"; dataWorkspace.reviewPage = 0; renderPendingImportReview(pending, { reuseReview: true }); return; }
    if (event.target.dataset.importSetting) { pending.settings[event.target.dataset.importSetting] = event.target.value; dataWorkspace.choices.clear(); dataWorkspace.reviewPage = 0; invalidateImportReview(); }
    if (event.target.dataset.resolveRow) { dataWorkspace.choices.set(Number(event.target.dataset.resolveRow) - 1, event.target.value); invalidateImportReview(); }
    renderDataWorkspace();
  });
  byId("applyImportButton").addEventListener("click", applyReviewedImport);
  byId("cancelImportButton").addEventListener("click", () => { dataWorkspace.request++; dataWorkspace.cancelRead?.(); dataWorkspace.loading = false; dataWorkspace.pending = null; dataWorkspace.file = null; dataWorkspace.reviewPage = 0; dataWorkspace.reviewFilter = "all"; invalidateImportReview(); dataWorkspace.message = "Import cancelled. Your map data is unchanged."; renderDataWorkspace(); });
  byId("downloadImportReviewButton").addEventListener("click", () => {
    const review = importReview(); if (!review) return;
    const headers = ["data_row", "identifier", "resolved_code", "status", "candidates"];
    const rows = review.records.map((item) => ({ data_row: item.index + 1, identifier: item.row[dataWorkspace.pending.settings.keyColumn], resolved_code: item.code, status: item.reason, candidates: item.candidates.map((feature) => `${feature.code}: ${feature.name}`).join("; ") }));
    const prefixed = headers.some((header) => neutralizeSpreadsheetFormula(header) !== String(header ?? ""))
      || rows.some((row) => headers.some((header) => neutralizeSpreadsheetFormula(row[header]) !== String(row[header] ?? "")));
    if (prefixed) {
      dataWorkspace.message = "Import review downloaded. Formula-like text was prefixed with an apostrophe (') so spreadsheet apps treat it as literal text.";
      const status = byId("dataWorkspaceStatus");
      if (status) status.textContent = dataWorkspace.message;
    }
    downloadBlob(new Blob([rowsToCsv(headers, rows, { spreadsheetSafe: true })], { type: "text/csv;charset=utf-8" }), "import-review.csv");
  });
  for (const [id, amount] of [["importReviewPrevious", -1], ["importReviewNext", 1]]) byId(id).addEventListener("click", () => {
    dataWorkspace.reviewPage += amount;
    if (dataWorkspace.pending) renderPendingImportReview(dataWorkspace.pending, { reuseReview: true });
    else renderDataWorkspace();
  });
  byId("dataTableSearch").addEventListener("input", (event) => { dataWorkspace.tableQuery = event.target.value; dataWorkspace.tablePage = 0; renderLinkedDataTable(); });
  byId("dataTableFilter").addEventListener("change", (event) => { dataWorkspace.tableFilter = event.target.value; dataWorkspace.tablePage = 0; renderLinkedDataTable(); });
  byId("dataTableOrder").addEventListener("change", (event) => { dataWorkspace.tableOrder = event.target.value; dataWorkspace.tablePage = 0; renderLinkedDataTable(); });
  byId("dataTableReset").addEventListener("click", () => {
    byId("dataTableSearch").value = dataWorkspace.tableQuery = "";
    byId("dataTableFilter").value = dataWorkspace.tableFilter = "all";
    dataWorkspace.tablePage = 0;
    renderLinkedDataTable();
    byId("dataTableSearch").focus();
  });
  function showTablePage(page) {
    dataWorkspace.tablePage = page;
    renderLinkedDataTable();
    byId("linkedDataTable").scrollTop = 0;
  }
  byId("dataTablePageSize").addEventListener("change", () => showTablePage(0));
  for (const [id, amount] of [["dataTablePrevious", -1], ["dataTableNext", 1]]) byId(id).addEventListener("click", () => showTablePage(dataWorkspace.tablePage + amount));
  byId("linkedDataTable").addEventListener("click", (event) => {
    const code = event.target.closest("[data-select-data-place]")?.dataset.selectDataPlace;
    if (code) { state.selectedCode = code; render(); }
  });
  byId("linkedDataTable").addEventListener("change", (event) => {
    const input = event.target, code = input.dataset.dataCode;
    if (!code) return;
    lastTableMarkup = ""; // A rejected edit must also restore the saved value.
    if (input.dataset.dataCategory) {
      if (input.value) state.placeCategories[code] = input.value; else delete state.placeCategories[code];
    } else if (input.dataset.dataColumn) {
      const row = state.importedRows.findLast((entry) => normalizeCode(entry[state.keyColumn]) === code);
      if (row) row[input.dataset.dataColumn] = input.value.slice(0, 2000);
    } else {
      if (input.value.trim() && !Number.isFinite(parseValue(input.value))) { dataWorkspace.message = "Enter a number, or leave the cell blank for missing data."; renderDataWorkspace(); return; }
      state.placeOverrides[code] = { ...state.placeOverrides[code], value: input.value };
    }
    render();
  });
  byId("applyComparisonButton").addEventListener("click", applyPeriodComparison);
  byId("clearComparisonButton").addEventListener("click", () => {
    state.comparison = { ...state.comparison, enabled: false };
    dataWorkspace.message = "Showing the original statistic column and its unit, period and manual values."; render();
  });
  byId("showMissingInTableButton")?.addEventListener("click", showMissingValuesInTable);
  byId("copyCoverageNoteButton")?.addEventListener("click", copyCoverageNote);
  const drop = byId("dataDropZone");
  drop.addEventListener("dragover", (event) => { if ([...event.dataTransfer.types].includes("Files")) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } });
  drop.addEventListener("drop", (event) => { event.preventDefault(); event.stopPropagation(); if (event.dataTransfer.files.length !== 1) { dataWorkspace.message = "Drop one CSV or XLSX file at a time."; renderDataWorkspace(); return; } importDataFile(event.dataTransfer.files[0]); });
}

async function applyReviewedImport() {
  const pending = dataWorkspace.pending, review = importReview();
  if (!pending || !review?.accepted.length) return;
  if (review.skipped.length && !document.getElementById("acknowledgeSkippedInput").checked) { dataWorkspace.message = "Confirm the skipped rows, or resolve their matching, before applying."; renderDataWorkspace(); return; }
  const categoriesOnly = pending.settings.mode === "category";
  if (categoriesOnly && !pending.settings.categoryColumn) { dataWorkspace.message = "Choose a category column."; renderDataWorkspace(); return; }
  const names = categoriesOnly ? [...new Set(review.accepted.map((item) => item.row[pending.settings.categoryColumn]).filter(Boolean))] : [];
  const additions = names.filter((name) => !state.categoryGroups.some((group) => group.name === name));
  if (names.some((name) => name.length > 160) || state.categoryGroups.length + additions.length > 32) { dataWorkspace.message = "Category names must fit 160 characters and all groups must fit the 32-category limit. Edit the data or remove unused categories first."; renderDataWorkspace(); return; }
  if (!categoriesOnly && !pending.settings.valueColumn) { dataWorkspace.message = "Choose a statistic column."; renderDataWorkspace(); return; }
  if (!categoriesOnly && !await confirmDataReplacement()) return;
  if (dataWorkspace.pending !== pending) return;
  if (categoriesOnly) {
    const colors = ["#466db2", "#d87542", "#458e78", "#a067a6", "#b09a35", "#c95567", "#608f9b"];
    for (const name of additions) { let number = 1; while (state.categoryGroups.some((group) => group.id === `group-${number}`)) number++;
      const id = `group-${number}`;
      state.categoryGroups.push({ id, name, color: colors[state.categoryGroups.length % colors.length] }); }
    for (const item of review.accepted) { const name = item.row[pending.settings.categoryColumn]; if (name) state.placeCategories[item.code] = state.categoryGroups.find((group) => group.name === name).id; }
    state.mapMode = "categories";
  } else {
    let codeColumn = "resolved_psgc_code"; while (pending.columns.includes(codeColumn)) codeColumn = `_${codeColumn}`;
    state.builtInData = ""; state.rate = "none";
    state.importedRows = review.accepted.map((item) => ({ ...item.row, [codeColumn]: item.code }));
    state.columns = [...(pending.rolled || pending).columns, codeColumn]; state.keyColumn = codeColumn; state.valueColumn = pending.settings.valueColumn;
    state.statisticLabel = pending.settings.valueColumn.slice(0, 60);
    state.labelColumn = chooseColumn(pending.columns, ["label", "annotation", "note"], ""); state.comparison = { ...state.comparison, enabled: false };
    state.placeOverrides = {}; state.selectedCode = null; state.mapMode = "statistics";
    state.projectName = dataWorkspace.file.name.replace(/\.(?:csv|xlsx)$/i, ""); state.layoutTitle = state.projectName;
    state.metricPeriod = ""; state.metricUnit = ""; state.metricSource = "";
    state.sourceNote = PROJECT_STATE_DEFAULTS.sourceNote;
    resetWorkspaceEdits();
  }
  state.importProvenance = { fileName: dataWorkspace.file.name.slice(0, 240), sheetName: (pending.sheetName || "").slice(0, 128), matchMode: pending.settings.matchMode,
    rowCount: pending.rows.length, appliedRows: review.accepted.length, skippedRows: review.skipped.length, categoryOverlay: categoriesOnly };
  dataWorkspace.message = `${review.accepted.length.toLocaleString()} rows applied; ${review.skipped.length.toLocaleString()} skipped.${categoriesOnly ? " Existing statistics are preserved. Blank categories leave assignments unchanged." : " Original columns are preserved alongside reviewed place codes."}`;
  dataWorkspace.pending = null; dataWorkspace.file = null; dataWorkspace.reviewPage = 0; dataWorkspace.reviewFilter = "all"; dataWorkspace.tablePage = 0; invalidateImportReview(); render();
}

function applyPeriodComparison() {
  const value = (id) => document.getElementById(id).value;
  const comparison = { enabled: true, baselineColumn: value("comparisonBaselineSelect"), currentColumn: value("comparisonCurrentSelect"), method: value("comparisonMethodSelect"), baselinePeriod: value("comparisonBaselinePeriod").trim(), currentPeriod: value("comparisonCurrentPeriod").trim() };
  if (!comparison.baselineColumn || !comparison.currentColumn || comparison.baselineColumn === comparison.currentColumn) { dataWorkspace.message = "Choose two different columns for the baseline and current period."; renderDataWorkspace(); return; }
  if (!comparison.baselinePeriod || !comparison.currentPeriod) { dataWorkspace.message = "Name both reference periods so the comparison is explicit."; renderDataWorkspace(); return; }
  if (!state.importedRows.some((row) => Number.isFinite(getComparisonValueDetails(row, comparison).value))) { dataWorkspace.message = "No valid comparison pairs exist. Check the columns; percentage change needs a positive baseline."; renderDataWorkspace(); return; }
  state.comparison = comparison; state.mapMode = "statistics";
  if (["density", "densityOriginal"].includes(state.palette) && !state.customColors.length) state.palette = "change";
  dataWorkspace.message = "Comparison applied. Manual statistic values are ignored while comparing; custom labels and saved edits are preserved. Review the unit and source before exporting."; render();
}

function renderPendingImportReview(pending, { reuseReview = false } = {}) {
  if (!pending || !document.getElementById("pendingImportRows")) return;
  const entry = reuseReview ? getDisplayImportReviewEntry(pending) : computeImportReviewEntry(pending);
  const review = entry.review;
  const filter = ["all", "excluded", "ready"].includes(dataWorkspace.reviewFilter) ? dataWorkspace.reviewFilter : "all";
  dataWorkspace.reviewFilter = filter;
  const filteredRecords = filter === "excluded" ? review.skipped : filter === "ready" ? review.accepted : review.records;
  const filterControl = document.getElementById("importReviewFilter");
  if (filterControl) {
    const nextFilterOptions = [["all", "All rows", review.records.length], ["excluded", "Excluded rows", review.skipped.length], ["ready", "Ready rows", review.accepted.length]]
      .map(([value, label, count]) => `<option value="${value}"${value === filter ? " selected" : ""}>${label} (${count.toLocaleString()})</option>`).join("");
    if (filterControl.innerHTML !== nextFilterOptions) filterControl.innerHTML = nextFilterOptions;
    filterControl.value = filter;
  }
  const pageCount = Math.max(1, Math.ceil(filteredRecords.length / 20)); dataWorkspace.reviewPage = clamp(dataWorkspace.reviewPage, 0, pageCount - 1);
  const reviewSignature = JSON.stringify([state.boundarySource, state.scopeId, state.level, pending.settings, [...dataWorkspace.choices], review.accepted.length, review.skipped.length]);
  if (pending.reviewSignature !== reviewSignature) document.getElementById("acknowledgeSkippedInput").checked = false;
  pending.reviewSignature = reviewSignature;
  const totalCount = review.records.length, readyCount = review.accepted.length, excludedCount = review.skipped.length;
  const rolledSummary = pending.rolled ? ` Added up from ${pending.rolled.added.toLocaleString()} smaller places. Not added: ${pending.rolled.problems.unknown} unknown, ${pending.rolled.problems.blank} without a number, ${pending.rolled.problems.repeated} repeated.` : "";
  const summaryText = `${totalCount.toLocaleString()} rows · ${readyCount.toLocaleString()} ready · ${excludedCount.toLocaleString()} excluded · ${review.recodedCount ? `${review.recodedCount.toLocaleString()} older codes updated · ` : ""}${review.ambiguousCount} need a choice · ${review.duplicateCount} duplicate rows · ${review.invalidValueCount} invalid statistics. Matches use this map level and area. Blank statistics remain missing; zero is valid.${rolledSummary}`;
  const summaryEl = document.getElementById("pendingImportSummary");
  if (summaryEl.textContent !== summaryText) summaryEl.textContent = summaryText;
  const metricsEl = document.getElementById("pendingImportMetrics");
  if (metricsEl) {
    const nextMetrics = [
      ["Total", totalCount, totalCount ? "neutral" : "zero"],
      ["Ready", readyCount, readyCount ? "ready" : "zero"],
      ["Excluded", excludedCount, excludedCount ? "excluded" : "zero"]
    ].map(([label, count, stateName]) => `<div class="import-review-stat" data-state="${stateName}"><dt>${label}</dt><dd>${count.toLocaleString()}</dd></div>`).join("");
    if (metricsEl.innerHTML !== nextMetrics) metricsEl.innerHTML = nextMetrics;
  }
  const detailsEl = document.getElementById("pendingImportDetails");
  if (detailsEl) {
    const issueParts = [
      review.recodedCount ? `${review.recodedCount.toLocaleString()} older ${review.recodedCount === 1 ? "code" : "codes"} updated` : "",
      review.ambiguousCount ? `${review.ambiguousCount.toLocaleString()} need a choice` : "",
      review.duplicateCount ? `${review.duplicateCount.toLocaleString()} duplicate ${review.duplicateCount === 1 ? "row" : "rows"}` : "",
      review.invalidValueCount ? `${review.invalidValueCount.toLocaleString()} invalid ${review.invalidValueCount === 1 ? "statistic" : "statistics"}` : ""
    ].filter(Boolean);
    const nextDetails = !totalCount ? `No rows to review.${rolledSummary}`
      : `${issueParts.length ? `${issueParts.join(" · ")}. ` : !excludedCount ? "All rows ready. " : ""}Matches use this map level and area. Blank statistics remain missing; zero is valid.${rolledSummary}`;
    if (detailsEl.textContent !== nextDetails) detailsEl.textContent = nextDetails;
  }
  document.getElementById("importCombineField").hidden = !entry.canCombine;
  document.getElementById("importCombineSelect").value = pending.settings.combine;
  const filterLabel = filter === "excluded" ? "Excluded rows" : filter === "ready" ? "Ready rows" : "All rows";
  const emptyMessage = !review.records.length ? "No rows to review." : filter === "excluded" ? "No excluded rows. All rows are ready to apply." : filter === "ready" ? "No ready rows yet. Resolve excluded rows or switch to Excluded rows or All rows." : "No rows to review.";
  const page = filteredRecords.slice(dataWorkspace.reviewPage * 20, dataWorkspace.reviewPage * 20 + 20);
  const renderReviewOption = (record, feature) => {
    const selected = record.code === feature.code ? " selected" : "";
    const label = escapeHtml(feature.name + " · " + featurePath(feature) + " · " + feature.code);
    return `<option value="${escapeAttr(feature.code)}"${selected}>${label}</option>`;
  };
  const renderReviewMatch = (record) => {
    if (record.candidates.length > 1 || record.suggested) {
      const rowNumber = record.index + 1;
      const candidateOptions = record.candidates.map((feature) => renderReviewOption(record, feature)).join("");
      return `<select aria-label="Resolve data row ${rowNumber}" data-resolve-row="${rowNumber}"><option value="">Exclude unresolved row</option>${candidateOptions}</select>`;
    }
    return escapeHtml(record.feature ? record.feature.name + " · " + record.feature.code : "No match");
  };
  const reviewBody = page.map((record) => {
    const rowNumber = record.index + 1;
    const rowState = record.code ? "ready" : "excluded";
    const inputText = escapeHtml(record.row[pending.settings.keyColumn]);
    const matchHtml = renderReviewMatch(record);
    const statusText = escapeHtml(record.reason);
    return `<tr role="row" data-row-state="${rowState}"><th scope="row" role="rowheader" data-label="Row">${rowNumber}</th><td role="cell" data-label="Input">${inputText}</td><td role="cell" data-label="Match">${matchHtml}</td><td role="cell" data-label="Status">${statusText}</td></tr>`;
  }).join("") || `<tr role="row"><td role="cell" colspan="4" class="import-review-empty">${emptyMessage}</td></tr>`;
  const captionText = `Place matching review — ${filterLabel} (${filteredRecords.length.toLocaleString()}) · page ${dataWorkspace.reviewPage + 1} of ${pageCount}`;
  document.getElementById("pendingImportRows").innerHTML = `<table class="review-table" role="table"><caption>${captionText}</caption><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Row</th><th scope="col" role="columnheader">Input</th><th scope="col" role="columnheader">Match</th><th scope="col" role="columnheader">Status</th></tr></thead><tbody role="rowgroup">${reviewBody}</tbody></table>`;
  document.getElementById("importReviewPrevious").disabled = dataWorkspace.reviewPage === 0; document.getElementById("importReviewNext").disabled = dataWorkspace.reviewPage + 1 >= pageCount;
  document.getElementById("acknowledgeSkippedField").hidden = !review.skipped.length;
  document.getElementById("applyImportButton").disabled = !review.accepted.length || dataWorkspace.loading;
}

function renderDataWorkspace(join) {
  const status = document.getElementById("dataWorkspaceStatus"); if (!status) return;
  status.textContent = dataWorkspace.message; document.getElementById("csvInput").disabled = dataWorkspace.loading;
  const pending = dataWorkspace.pending, controls = document.getElementById("pendingImportControls"); controls.hidden = !pending;
  if (pending) {
    const options = (selected, blank = false) => `${blank ? '<option value="">None</option>' : ""}${pending.columns.map((column) => `<option value="${escapeAttr(column)}"${column === selected ? " selected" : ""}>${escapeHtml(column)}</option>`).join("")}`;
    for (const [id, key, blank] of [["importKeySelect", "keyColumn"], ["importParentSelect", "parentColumn", true], ["importValueSelect", "valueColumn"], ["importCategorySelect", "categoryColumn", true]]) document.getElementById(id).innerHTML = options(pending.settings[key], blank);
    document.getElementById("importMatchModeSelect").value = pending.settings.matchMode; document.getElementById("importDataModeSelect").value = pending.settings.mode;
    document.getElementById("importDuplicateSelect").value = pending.settings.duplicates;
    const sheet = document.getElementById("importSheetSelect"); sheet.innerHTML = (pending.sheets || []).map((name) => `<option value="${escapeAttr(name)}"${name === pending.sheetName ? " selected" : ""}>${escapeHtml(name)}</option>`).join(""); sheet.parentElement.hidden = !pending.sheets;
    document.getElementById("importParentField").hidden = pending.settings.matchMode !== "name";
    document.getElementById("importValueField").hidden = pending.settings.mode === "category"; document.getElementById("importCategoryField").hidden = pending.settings.mode !== "category";
    renderPendingImportReview(pending, { reuseReview: false });
  }
  const comparison = state.comparison || {}, comparisonPanel = document.getElementById("periodComparisonControls"); comparisonPanel.hidden = !state.columns.length;
  const comparisonKey = JSON.stringify([state.columns, comparison]);
  if (comparisonPanel.dataset.signature !== comparisonKey) {
    for (const [id, selected] of [["comparisonBaselineSelect", comparison.baselineColumn], ["comparisonCurrentSelect", comparison.currentColumn]]) document.getElementById(id).innerHTML = `<option value="">Choose column</option>${state.columns.filter((column) => column !== state.keyColumn).map((column) => `<option value="${escapeAttr(column)}"${column === selected ? " selected" : ""}>${escapeHtml(column)}</option>`).join("")}`;
    document.getElementById("comparisonMethodSelect").value = comparison.method || "absolute"; document.getElementById("comparisonBaselinePeriod").value = comparison.baselinePeriod || ""; document.getElementById("comparisonCurrentPeriod").value = comparison.currentPeriod || "";
    comparisonPanel.dataset.signature = comparisonKey;
  }
  const comparisonIssues = comparison.enabled ? state.importedRows.filter((row) => !Number.isFinite(getComparisonValueDetails(row).value)).length : 0;
  document.getElementById("comparisonActiveNotice").textContent = comparison.enabled ? `${comparison.method === "percent" ? "Percentage" : "Absolute"} change: ${comparison.baselinePeriod} → ${comparison.currentPeriod}. ${comparisonIssues} source rows cannot be calculated.` : "Comparison is off. Values come from the selected statistic column.";
  document.getElementById("clearComparisonButton").disabled = !comparison.enabled;
  const provenance = state.importProvenance;
  document.getElementById("importProvenanceNotice").textContent = provenance ? `Last reviewed import: ${provenance.fileName}${provenance.sheetName ? ` / ${provenance.sheetName}` : ""}; ${provenance.appliedRows} applied, ${provenance.skippedRows} skipped; ${provenance.matchMode === "name" ? "reviewed names and parent areas" : "place codes"}.${provenance.categoryOverlay ? " Category overlay; statistics kept." : ""}` : "";
  const resolvedJoin = join || buildJoin();
  renderDataCoverage(resolvedJoin);
  renderLinkedDataTable(resolvedJoin);
}

function summarizeStatisticCoverage(features = getVisibleFeatures(), join = buildJoin()) {
  const uniqueFeatures = [...new Map((features || []).map((feature) => [feature.code, feature])).values()];
  const valueByCode = join?.valueByCode instanceof Map ? join.valueByCode : new Map();
  const sourceByCode = join?.valueSourceByCode instanceof Map ? join.valueSourceByCode : null;
  let mapped = 0;
  let zeroCount = 0;
  const sources = { builtIn: 0, imported: 0, manual: 0, unrecorded: 0 };
  for (const feature of uniqueFeatures) {
    const code = feature.code;
    const value = valueByCode.has(code) ? valueByCode.get(code) : NaN;
    if (!Number.isFinite(value)) continue;
    mapped += 1;
    if (value === 0) zeroCount += 1;
    if (!sourceByCode) {
      sources.unrecorded += 1;
      continue;
    }
    const source = sourceByCode.get(code);
    if (source === "built-in") sources.builtIn += 1;
    else if (source === "imported") sources.imported += 1;
    else if (source === "manual") sources.manual += 1;
    else sources.unrecorded += 1;
  }
  const total = uniqueFeatures.length;
  const missing = total - mapped;
  const coveragePercent = total > 0 ? (mapped / total) * 100 : null;
  const provenanceRecorded = Boolean(sourceByCode) && (mapped === 0 || sources.unrecorded === 0);
  return { total, mapped, zeroCount, missing, coveragePercent, provenanceRecorded, sources };
}

function formatCoveragePercent(percent) {
  if (!Number.isFinite(percent)) return "—";
  if (percent === 0) return "0%";
  if (percent === 100) return "100%";
  return `${percent.toFixed(1)}%`;
}

function formatCoverageProvenance(coverage) {
  if (coverage.total === 0) return "Value provenance: no places in this area.";
  if (coverage.mapped === 0) return "Value provenance: no mapped numeric values yet.";
  if (!coverage.provenanceRecorded) {
    const known = [
      coverage.sources.builtIn ? `${coverage.sources.builtIn.toLocaleString()} built-in` : "",
      coverage.sources.imported ? `${coverage.sources.imported.toLocaleString()} imported` : "",
      coverage.sources.manual ? `${coverage.sources.manual.toLocaleString()} manual` : ""
    ].filter(Boolean);
    if (known.length && coverage.sources.unrecorded) {
      return `Value provenance: ${known.join(" · ")} · ${coverage.sources.unrecorded.toLocaleString()} not recorded.`;
    }
    return "Value provenance: not recorded.";
  }
  const parts = [
    coverage.sources.builtIn ? `${coverage.sources.builtIn.toLocaleString()} built-in` : "",
    coverage.sources.imported ? `${coverage.sources.imported.toLocaleString()} imported` : "",
    coverage.sources.manual ? `${coverage.sources.manual.toLocaleString()} manual` : ""
  ].filter(Boolean);
  return `Value provenance: ${parts.join(" · ")}.`;
}

function formatCoverageNote(coverage) {
  if (!coverage || coverage.total === 0 || state.mapMode === "categories") return "";
  const scope = typeof getScope === "function" ? getScope() : { name: "Philippines" };
  const level = typeof levelLabel === "function" ? levelLabel(state.level) : state.level;
  const metric = typeof activeMetricDetails === "function"
    ? activeMetricDetails()
    : {
      statistic: state.statisticLabel,
      unit: state.metricUnit,
      period: state.metricPeriod,
      source: state.metricSource
    };
  const metricLabel = typeof statisticHeading === "function"
    ? statisticHeading()
    : `${(metric.statistic || "").trim() || "Statistic"}${metric.unit ? ` (${metric.unit})` : ""}`;
  const zeroPart = coverage.zeroCount ? `, including ${coverage.zeroCount.toLocaleString()} zero` : "";
  const coverageText = `${coverage.mapped.toLocaleString()}/${coverage.total.toLocaleString()} numeric mapped (${formatCoveragePercent(coverage.coveragePercent)}${zeroPart}), ${coverage.missing.toLocaleString()} missing.`;
  const provenanceText = formatCoverageProvenance(coverage);
  const periodText = metric.period ? `Period: ${metric.period}.` : "";
  const sourceText = metric.source ? `Source: ${metric.source}.` : "";
  const boundaryText = state.boundarySource === "fixture" ? "Sample demonstration shapes." : "Boundaries approximate.";
  return [`${scope.name} (${level}) · ${metricLabel}: ${coverageText}`, provenanceText, periodText, sourceText, boundaryText].filter(Boolean).join(" ");
}

function showMissingValuesInTable() {
  const filter = document.getElementById("dataTableFilter");
  dataWorkspace.tableFilter = "missing";
  dataWorkspace.tablePage = 0;
  if (filter) filter.value = "missing";
  renderLinkedDataTable();
  const tableView = document.getElementById("tableView");
  const details = document.getElementById("dataTableDetails");
  if (details && (!tableView || tableView.hidden)) {
    details.open = true;
    details.scrollIntoView?.({ block: "nearest" });
  }
  filter?.focus?.();
}

async function copyCoverageNote() {
  const noteEl = document.getElementById("coverageNoteText");
  const statusEl = document.getElementById("coverageNoteStatus");
  const text = String(noteEl?.value || "").trim();
  const setStatus = (message, kind = "") => {
    if (!statusEl) return;
    statusEl.textContent = message;
    if (statusEl.dataset) {
      if (kind) statusEl.dataset.state = kind;
      else delete statusEl.dataset.state;
    }
  };
  if (!text) {
    setStatus("No coverage note available to copy.", "error");
    return false;
  }
  const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : null;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    setStatus("Could not copy automatically. Select and copy the note above.", "error");
    return false;
  }
  try {
    await clipboard.writeText(text);
    setStatus("Source and coverage note copied.", "success");
    return true;
  } catch {
    setStatus("Could not copy automatically. Select and copy the note above.", "error");
    return false;
  }
}

function renderDataCoverage(join = buildJoin()) {
  const section = document.getElementById("dataCoverageSection");
  if (!section) return;
  const isCategories = state.mapMode === "categories";
  section.hidden = isCategories;
  if (isCategories) return;
  const coverage = summarizeStatisticCoverage(getVisibleFeatures(), join);
  const percentText = formatCoveragePercent(coverage.coveragePercent);
  const metricsEl = document.getElementById("dataCoverageMetrics");
  if (metricsEl) {
    const nextMetrics = [
      ["Mapped", coverage.mapped.toLocaleString(), coverage.mapped ? "mapped" : "zero"],
      ["Missing", coverage.missing.toLocaleString(), coverage.missing ? "missing" : "zero"],
      ["Coverage", percentText, coverage.total === 0 ? "zero" : coverage.missing === 0 ? "mapped" : "neutral"]
    ].map(([label, value, stateName]) => `<div class="coverage-stat" data-state="${stateName}"><dt>${label}</dt><dd>${value}</dd></div>`).join("");
    if (metricsEl.innerHTML !== nextMetrics) metricsEl.innerHTML = nextMetrics;
  }
  const barFill = document.getElementById("dataCoverageBarFill");
  if (barFill) {
    const width = Number.isFinite(coverage.coveragePercent) ? Math.max(0, Math.min(100, coverage.coveragePercent)) : 0;
    if (barFill.style) barFill.style.width = `${width}%`;
  }
  const detailsEl = document.getElementById("dataCoverageDetailsText");
  if (detailsEl) {
    const nextDetails = coverage.total === 0
      ? "No places in this area and map level."
      : `${coverage.total.toLocaleString()} ${coverage.total === 1 ? "place" : "places"} in this area${coverage.zeroCount ? ` · ${coverage.zeroCount.toLocaleString()} ${coverage.zeroCount === 1 ? "zero value" : "zero values"} counted as mapped` : " · blank cells stay missing (not zero)"}.`;
    if (detailsEl.textContent !== nextDetails) detailsEl.textContent = nextDetails;
  }
  const provenanceEl = document.getElementById("dataCoverageProvenance");
  if (provenanceEl) {
    const nextProvenance = formatCoverageProvenance(coverage);
    if (provenanceEl.textContent !== nextProvenance) provenanceEl.textContent = nextProvenance;
  }
  const missingBtn = document.getElementById("showMissingInTableButton");
  if (missingBtn) {
    missingBtn.hidden = coverage.missing === 0;
    missingBtn.disabled = coverage.missing === 0;
    if (coverage.missing > 0) missingBtn.textContent = `Show ${coverage.missing.toLocaleString()} missing in table`;
  }
  const noteText = formatCoverageNote(coverage);
  const noteEl = document.getElementById("coverageNoteText");
  if (noteEl && noteEl.value !== noteText) noteEl.value = noteText;
  const copyBtn = document.getElementById("copyCoverageNoteButton");
  if (copyBtn) copyBtn.disabled = !noteText;
  if (!noteText) {
    const statusEl = document.getElementById("coverageNoteStatus");
    if (statusEl) statusEl.textContent = "";
  }
}

const tableCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
let lastTableMarkup = "";

function renderLinkedDataTable(join = buildJoin()) {
  const container = document.getElementById("linkedDataTable"); if (!container) return;
  const query = normalizePlaceName(dataWorkspace.tableQuery), categories = state.mapMode === "categories", comparison = state.comparison?.enabled;
  const counts = { all: 0, mapped: 0, missing: 0, selected: 0 };
  const filter = dataWorkspace.tableFilter;
  const rows = [...new Map(getVisibleFeatures().map((feature) => [feature.code, feature])).values()].filter((feature) => {
    if (query && !normalizePlaceName(`${feature.name} ${feature.code} ${featurePath(feature)}`).includes(query)) return false;
    const hasValue = categories ? Boolean(state.placeCategories[feature.code]) : join.valueByCode.has(feature.code);
    const status = hasValue ? "mapped" : "missing", selected = feature.code === state.selectedCode;
    counts.all++;
    counts[status]++;
    if (selected) counts.selected++;
    return filter === "all" || filter === status || (filter === "selected" && selected);
  });
  for (const option of document.getElementById("dataTableFilter").options ?? []) {
    const label = `${option.textContent} (${counts[option.value].toLocaleString()})`;
    if (option.label !== label) option.label = label;
  }
  document.getElementById("dataTableReset").hidden = !dataWorkspace.tableQuery && filter === "all";
  const order = dataWorkspace.tableOrder;
  if (order !== "map") {
    const byName = order.startsWith("name"), direction = order.endsWith("desc") ? -1 : 1;
    rows.sort((a, b) => {
      const name = byName && tableCollator.compare(a.name, b.name);
      if (name) return direction * name;
      const code = tableCollator.compare(a.code, b.code) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
      return byName ? code : direction * code;
    });
  }
  const autoSize = document.getElementById("tableView")?.hidden === false ? 50 : 20;
  document.getElementById("dataTableAutoSize").label = `Auto (${autoSize})`;
  const selectedSize = Number(document.getElementById("dataTablePageSize").value);
  const size = [25, 50, 100].includes(selectedSize) ? selectedSize : autoSize;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  dataWorkspace.tablePage = clamp(dataWorkspace.tablePage, 0, pages - 1);
  const start = dataWorkspace.tablePage * size;
  const page = rows.slice(start, start + size);
  const empty = !counts.all ? (query ? "No places in this area match your search." : "No places in this area.")
    : filter === "selected" ? "No selected place in these results." : `No places in these results are ${filter === "mapped" ? "mapped" : "missing data"}.`;
  document.getElementById("dataTableStatus").textContent = rows.length
    ? `Showing ${(start + 1).toLocaleString()}–${(start + page.length).toLocaleString()} of ${rows.length.toLocaleString()} matching ${rows.length === 1 ? "place" : "places"} · page ${dataWorkspace.tablePage + 1} of ${pages}. Edits apply on leaving a cell. Selecting a place links to the map.`
    : empty;
  const cell = (feature) => {
    const row = join.importedRowByCode.get(feature.code), value = join.valueByCode.get(feature.code);
    if (categories) return `<td><select data-data-code="${escapeAttr(feature.code)}" data-data-category="true" aria-label="Category for ${escapeAttr(feature.name)}"><option value="">Unassigned</option>${state.categoryGroups.map((group) => `<option value="${escapeAttr(group.id)}"${state.placeCategories[feature.code] === group.id ? " selected" : ""}>${escapeHtml(group.name)}</option>`).join("")}</select></td>`;
    if (comparison) return [state.comparison.baselineColumn, state.comparison.currentColumn].map((column) => `<td>${row ? `<input type="text" inputmode="decimal" maxlength="2000" aria-label="${escapeAttr(`${feature.name}: ${column}`)}" data-data-code="${escapeAttr(feature.code)}" data-data-column="${escapeAttr(column)}" value="${escapeAttr(row[column] ?? "")}">` : "No source row"}</td>`).join("") + `<td>${Number.isFinite(value) ? escapeHtml(formatNumber(value)) : "Missing"}</td>`;
    const raw = state.placeOverrides[feature.code]?.value ?? row?.[state.valueColumn] ?? (state.builtInData ? join.rawValueByCode.get(feature.code) : "") ?? "";
    return `<td><input type="text" inputmode="decimal" maxlength="120" aria-label="Statistic for ${escapeAttr(feature.name)}" data-data-code="${escapeAttr(feature.code)}" value="${escapeAttr(raw)}"></td>`;
  };
  const markup = `<table class="review-table"><caption>Editable data for this map area</caption><thead><tr><th scope="col">Place</th><th scope="col">Code</th>${comparison && !categories ? `<th scope="col">${escapeHtml(state.comparison.baselinePeriod)}</th><th scope="col">${escapeHtml(state.comparison.currentPeriod)}</th><th scope="col">Change</th>` : `<th scope="col">${categories ? "Category" : "Statistic"}</th>`}</tr></thead><tbody>${page.map((feature) => `<tr${feature.code === state.selectedCode ? ' aria-current="true"' : ""}><th scope="row"><button type="button" class="text-button" data-select-data-place="${escapeAttr(feature.code)}">${escapeHtml(feature.name)}</button><small>${escapeHtml(featurePath(feature))}</small></th><td>${escapeHtml(feature.code)}</td>${cell(feature)}</tr>`).join("") || `<tr><td colspan="${comparison && !categories ? 5 : 3}">${escapeHtml(empty)}</td></tr>`}</tbody></table>`;
  if (markup !== lastTableMarkup) {
    container.innerHTML = markup;
    lastTableMarkup = markup;
  }
  document.getElementById("dataTablePrevious").disabled = dataWorkspace.tablePage === 0; document.getElementById("dataTableNext").disabled = dataWorkspace.tablePage + 1 >= pages;
}
