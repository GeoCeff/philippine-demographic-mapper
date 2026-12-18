import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const context = vm.createContext({ assert, console, Intl, Blob, URL, Map, Set });
for (const path of ["src/data.js", "src/state.js", "src/utils.js", "src/place-changes.js", "src/boundary-loader.js", "src/csv.js", "src/matching.js", "src/export.js", "src/data-workspace.js"]) vm.runInContext(await readFile(path, "utf8"), context, { filename: path });
vm.runInContext(`
const features = [
  { code: "001", name: "Santa Cruz", level: "city", provinceName: "Laguna", provinceCode: "01" },
  { code: "002", name: "Santa Cruz", level: "city", provinceName: "Marinduque", provinceCode: "02" },
  { code: "003", name: "Laoag", level: "city", provinceName: "Ilocos Norte", provinceCode: "03" }
];
const scope = { type: "country" };
const settings = { matchMode: "name", keyColumn: "name", parentColumn: "parent", duplicates: "exclude" };
const parsed = { columns: ["name", "parent", "value"], rows: [
  { name: " Santa  Cruz ", parent: "", value: "1" },
  { name: "SANTA CRUZ", parent: "Laguna", value: "2" },
  { name: "Laoagg", parent: "03", value: "3" }
] };
let review = reviewTabularImport(parsed, settings, features, scope);
assert.equal(review.accepted.length, 1);
assert.equal(review.accepted[0].code, "001", "case/whitespace normalization should retain exact names");
assert.equal(review.ambiguousCount, 2, "ambiguous and similar names must wait for a choice");
assert.equal(review.records[2].candidates[0].code, "003", "a near spelling must be offered");
assert.equal(review.records[2].feature, null, "a near spelling must never join by itself");
review = reviewTabularImport(parsed, settings, features, scope, new Map([[0, "002"]]));
assert.equal(review.accepted.length, 2, "a reviewed choice must resolve ambiguity");
review = reviewTabularImport(parsed, settings, features, scope, new Map([[0, "001"]]));
assert.equal(review.accepted.length, 0, "duplicates are all excluded by default");
review = reviewTabularImport(parsed, { ...settings, duplicates: "first" }, features, scope, new Map([[0, "001"]]));
assert.equal(review.accepted[0].row.value, "1", "first-row selection must be explicit");
review = reviewTabularImport({ rows: [{ code: "001" }, { code: "1" }] }, { matchMode: "code", keyColumn: "code", duplicates: "exclude" }, features, scope);
assert.equal(review.accepted.length, 1, "code leading zeros must be preserved");
assert.equal(review.accepted[0].code, "001");
const numericSource = { rows: [{ code: "001", value: "0" }, { code: "002", value: "" }, { code: "003", value: "Group A" }] };
const numericSettings = { matchMode: "code", keyColumn: "code", valueColumn: "value", mode: "numeric", duplicates: "exclude" };
review = reviewTabularImport(numericSource, numericSettings, features, scope);
assert.equal(review.accepted.length, 2, "numeric review must keep zero and intentional blanks");
assert.equal(review.invalidValueCount, 1);
assert.equal(review.skipped[0].row.value, "Group A");
assert.match(review.skipped[0].reason, /non-numeric/);
assert.equal(review.accepted.find((row) => row.code === "002").row.value, "", "review must not turn blank cells into zero");
assert.equal(numericSource.rows[2].value, "Group A", "review must preserve the original source columns");
review = reviewTabularImport(numericSource, { ...numericSettings, mode: "category" }, features, scope);
assert.equal(review.accepted.length, 3, "selecting category mode must refresh matching without numeric exclusions");
assert.equal(review.invalidValueCount, 0);
const comparison = { baselineColumn: "before", currentColumn: "after", method: "percent" };
assert.equal(getComparisonValueDetails({ before: "50", after: "75" }, comparison).value, 50);
assert.equal(getComparisonValueDetails({ before: "50", after: "0" }, comparison).value, -100, "zero current is a valid observation");
assert.ok(Number.isNaN(getComparisonValueDetails({ before: "0", after: "75" }, comparison).value));
assert.ok(Number.isNaN(getComparisonValueDetails({ before: "", after: "75" }, comparison).value));
assert.ok(Number.isNaN(getComparisonValueDetails({ before: "-1", after: "2" }, comparison).value));
assert.equal(getComparisonValueDetails({ before: "-1", after: "2" }, { ...comparison, method: "absolute" }).value, 3);
assert.ok(Number.isNaN(getComparisonValueDetails({ before: "1e308", after: "-1e308" }, { ...comparison, method: "absolute" }).value));
state.comparison = { ...comparison, enabled: true };
assert.equal(getImportedRowValue({ before: "50", after: "75" }), 50);
`, context);
await vm.runInContext(`
(async () => {
  function getScopes() { return SCOPES; }
  globalThis.getScopes = getScopes;
  globalThis.render = () => {};
  globalThis.resetWorkspaceEdits = () => {};
  globalThis.confirmDataReplacement = async () => true;
  const controls = new Map();
  globalThis.document = { getElementById(id) { if (!controls.has(id)) controls.set(id, { value: "", checked: false, dataset: {}, parentElement: { hidden: false }, listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; } }); return controls.get(id); } };
  Object.assign(state, { boundarySource: "fixture", level: "region", scopeId: "PH", keyColumn: "code", valueColumn: "after",
    importedRows: [{ code: "0100000000", before: "50", after: "75" }], columns: ["code", "before", "after"],
    comparison: { enabled: true, baselineColumn: "before", currentColumn: "after", method: "percent", baselinePeriod: "2020", currentPeriod: "2025" },
    metricUnit: "people", metricPeriod: "2025 census", statisticLabel: "Population",
    placeOverrides: { "0100000000": { value: "999", label: "Custom label" } } });
  assert.equal(buildJoin().valueByCode.get("0100000000"), 50, "manual statistics must not override derived comparisons");
  state.importedRows.push({ code: "0200000000", before: "0", after: "10" }, { code: "0300000000", before: "", after: "20" });
  dataWorkspace.pending = { columns: ["code", "value"], rows: [{ code: "0100000000", value: "not a statistic" }], settings: { matchMode: "code", keyColumn: "code", valueColumn: "value", mode: "numeric", duplicates: "exclude" } };
  renderDataWorkspace();
  assert.match(document.getElementById("comparisonActiveNotice").textContent, /2 source rows cannot be calculated/, "pending import rendering without a join must retain the existing comparison's real invalid count");
  assert.match(document.getElementById("pendingImportSummary").textContent, /0 ready.*1 excluded.*1 invalid statistics/);
  assert.equal(document.getElementById("applyImportButton").disabled, true, "an all-invalid numeric preview cannot be applied");
  dataWorkspace.pending = null; state.importedRows.splice(1);
  for (const [id, value] of Object.entries({ comparisonBaselineSelect: "before", comparisonCurrentSelect: "after", comparisonMethodSelect: "percent", comparisonBaselinePeriod: "2020", comparisonCurrentPeriod: "2025" })) document.getElementById(id).value = value;
  applyPeriodComparison();
  assert.equal(state.metricUnit, "people", "comparison must preserve raw statistic metadata");
  assert.equal(state.metricPeriod, "2025 census");
  assert.equal(state.statisticLabel, "Population");
  assert.equal(state.valueColumn, "after");
  assert.equal(state.placeOverrides["0100000000"].label, "Custom label", "applying comparison must preserve manual labels");
  assert.equal(state.placeOverrides["0100000000"].value, "999", "comparison must retain dormant manual values for later use");
  state.comparison.enabled = false;
  assert.equal(buildJoin().valueByCode.get("0100000000"), 999, "turning comparison off must restore retained manual statistics");
  state.comparison.enabled = true;
  bindDataWorkspaceEvents();
  document.getElementById("linkedDataTable").listeners.change({ target: { dataset: { dataCode: "0100000000", dataColumn: "after" }, value: "80" } });
  assert.equal(state.importedRows[0].after, "80", "linked comparison editing must update the original source cell");
  assert.equal(state.placeOverrides["0100000000"].label, "Custom label", "editing a source comparison cell must preserve custom labels");
  assert.equal(state.placeOverrides["0100000000"].value, "999", "editing a comparison source cell must not destroy dormant manual values");
  assert.equal(buildJoin().valueByCode.get("0100000000"), 60);
  state.importedRows.push({ code: "0100000000", before: "50", after: "150" });
  assert.equal(buildJoin().importedRowByCode.get("0100000000").after, "150", "legacy duplicates display the latest source row");
  document.getElementById("linkedDataTable").listeners.change({ target: { dataset: { dataCode: "0100000000", dataColumn: "after" }, value: "175" } });
  assert.equal(state.importedRows[0].after, "80", "editing a displayed duplicate must not modify the hidden first row");
  assert.equal(state.importedRows[1].after, "175");
  assert.equal(buildJoin().valueByCode.get("0100000000"), 250, "editing the last duplicate must update the mapped comparison");
  state.importedRows.pop();
  document.getElementById("clearComparisonButton").listeners.click();
  assert.equal(state.metricUnit, "people");
  assert.equal(state.metricPeriod, "2025 census");
  assert.equal(state.statisticLabel, "Population");
  assert.equal(buildJoin().valueByCode.get("0100000000"), 999);
  state.comparison.enabled = true;
  const rowsBefore = state.importedRows;
  dataWorkspace.file = { name: "categories.csv" };
  dataWorkspace.pending = { columns: ["code", "category"], rows: [{ code: "0100000000", category: "Priority" }],
    settings: { matchMode: "code", keyColumn: "code", categoryColumn: "category", mode: "category", duplicates: "exclude" } };
  await applyReviewedImport();
  assert.equal(state.importedRows, rowsBefore, "category overlay must preserve numeric source rows");
  assert.equal(state.comparison.enabled, true, "category overlay must preserve period settings");
  const assigned = state.categoryGroups.find((group) => group.id === state.placeCategories["0100000000"]);
  assert.equal(assigned.name, "Priority");
  const restoredOverlay = validateProjectState(JSON.parse(JSON.stringify(state)));
  assert.equal(restoredOverlay.placeCategories["0100000000"], assigned.id, "saved/recovered category overlays must retain assignments");
  assert.equal(restoredOverlay.categoryGroups.find((group) => group.id === assigned.id).name, "Priority", "new imported groups must survive real project validation");
  assert.equal(restoredOverlay.comparison.enabled, true);
  assert.equal(state.importProvenance.categoryOverlay, true);
  dataWorkspace.file = { name: "periods.csv" };
  dataWorkspace.pending = { columns: ["name", "past", "now"], rows: [{ name: "Ilocos Region", past: "10", now: "20" }],
    settings: { matchMode: "name", keyColumn: "name", parentColumn: "", valueColumn: "now", mode: "numeric", duplicates: "exclude" } };
  await applyReviewedImport();
  assert.equal(state.importedRows[0][state.keyColumn], "0100000000", "reviewed names must be saved as stable resolved codes");
  assert.equal(state.importedRows[0].name, "Ilocos Region", "source columns must survive matching");
  assert.equal(state.comparison.enabled, false);
  assert.equal(state.metricUnit, "");
  assert.equal(state.statisticLabel, "now");
  assert.equal(state.importProvenance.appliedRows, 1);
  globalThis.renderDataWorkspace = () => {};
  let resolveRead, rejectRead, cancelledWorkers = 0;
  globalThis.readTabularFile = () => new Promise((resolve, reject) => { resolveRead = resolve; rejectRead = reject; });
  dataWorkspace.pending = { columns: ["name", "value"], rows: [{ name: "Ilocos Region", value: "3" }], settings: {} };
  const delayedImport = importDataFile({ name: "delayed.xlsx" }, "Another sheet");
  dataWorkspace.cancelRead = () => { cancelledWorkers++; dataWorkspace.cancelRead = null; };
  document.getElementById("cancelImportButton").listeners.click();
  resolveRead({ columns: ["code", "value"], rows: [{ code: "0100000000", value: "99" }] });
  await delayedImport;
  assert.equal(cancelledWorkers, 1);
  assert.equal(dataWorkspace.pending, null, "a cancelled delayed worksheet parse must never restore its pending import");
  assert.equal(dataWorkspace.loading, false);
  assert.match(dataWorkspace.message, /cancelled/);
  const failedImport = importDataFile({ name: "delayed-error.xlsx" });
  document.getElementById("cancelImportButton").listeners.click();
  rejectRead(new Error("Stale worker failure"));
  await failedImport;
  assert.match(dataWorkspace.message, /cancelled/, "a stale worker failure must not replace the cancellation status");
})()
`, context);

// Execute the same isolated-worker code and the real pinned XLSX parser against generated workbooks.
const scripts = new Map(await Promise.all(["src/csv.js", "assets/vendor/xlsx-0.20.3.min.js", "src/data-import-worker.js"].map(async (path) => [path, await readFile(path, "utf8")])));
const workerContext = vm.createContext({ console, ArrayBuffer, Uint8Array, DataView, TextDecoder, Blob, DecompressionStream, self: {} });
workerContext.importScripts = (path) => vm.runInContext(scripts.get(path === "csv.js" ? "src/csv.js" : "assets/vendor/xlsx-0.20.3.min.js"), workerContext);
vm.runInContext(scripts.get("src/data-import-worker.js"), workerContext);
let response;
workerContext.self.postMessage = (value) => { response = value; };
const parse = async (buffer, fileName, sheetName = "") => { response = null; await workerContext.self.onmessage({ data: { buffer, fileName, sheetName } }); return response; };
let result = await parse(new TextEncoder().encode("\uFEFFpsgc_code,name,value\n001,\"Quoted, Name\",0").buffer, "input.csv");
assert.equal(result.parsed.rows[0].psgc_code, "001");
assert.equal(result.parsed.rows[0].name, "Quoted, Name");
assert.equal(result.parsed.rows[0].value, "0");
result = await parse(new TextEncoder().encode("name,name\nA,B").buffer, "invalid.csv");
assert.match(result.error, /unique/);
result = await parse(new TextEncoder().encode("a\n" + "x".repeat(2001)).buffer, "oversized-cell.csv");
assert.match(result.error, /2,000/);
vm.runInContext(scripts.get("assets/vendor/xlsx-0.20.3.min.js"), workerContext);
const workbook = vm.runInContext(`
(() => {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([["psgc_code", "value", "formula"], [1, 0, 2]]);
  sheet.A2.z = "000"; sheet.C2.f = "1+1";
  XLSX.utils.book_append_sheet(book, sheet, "First");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["code", "category"], ["002", "Group A"]]), "Categories");
  return XLSX.write(book, { type: "array", bookType: "xlsx", compression: true });
})()
`, workerContext);
result = await parse(workbook, "test.xlsx");
assert.ifError(result.error);
assert.equal(result.parsed.rows[0].psgc_code, "001", "formatted numeric identifiers must retain zero padding");
assert.equal(result.parsed.rows[0].value, "0");
assert.equal(result.parsed.rows[0].formula, "2", "cached formula results may be read without evaluation");
assert.equal(result.parsed.sheets.length, 2);
result = await parse(workbook, "test.xlsx", "Categories");
assert.ifError(result.error);
assert.equal(result.parsed.rows[0].category, "Group A");
const corrupt = workbook.slice(0, workbook.byteLength - 4);
result = await parse(corrupt, "bad.xlsx");
assert.match(result.error, /unsupported|incomplete/);
const bomb = workbook.slice(0), view = new DataView(bomb);
for (let offset = 0; offset < bomb.byteLength - 46; offset++) if (view.getUint32(offset, true) === 0x02014b50) { view.setUint32(offset + 24, 100_000_001, true); break; }
result = await parse(bomb, "bomb.xlsx");
assert.match(result.error, /Expanded workbook/);
console.log("Data workspace checked exact contextual joins, reviewed duplicates, comparison edge cases, CSV boundaries and real XLSX worker parsing");
