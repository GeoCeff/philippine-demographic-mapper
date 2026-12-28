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
{
  const malformed = ["1,2", "1,23,456", "1.234,5", "0x10", "0b11", "1 234", ",", "1e309"];
  const valid = [["0", 0], ["1,234", 1234], ["-1,234.5", -1234.5], ["12.5%", 12.5], ["1.5e3", 1500]];
  const texts = [...malformed, ...valid.map(([text]) => text)];
  const places = texts.map((_, index) => ({ code: String(501 + index), name: "Synthetic " + index, level: "city" }));
  const source = { rows: texts.map((value, index) => ({ code: String(501 + index), value })) };
  const strictReview = reviewTabularImport(source, numericSettings, places, scope);
  assert.equal(strictReview.invalidValueCount, malformed.length, "every malformed number must be counted for review");
  assert.deepEqual(strictReview.skipped.map((record) => record.row.value), malformed, "malformed numbers must be excluded with their original text");
  assert.ok(strictReview.skipped.every((record) => /non-numeric/.test(record.reason)));
  assert.deepEqual(strictReview.accepted.map((record) => parseValue(record.row.value)), valid.map(([, number]) => number), "valid formatted numbers must stay ready with the same value");
  assert.deepEqual(source.rows.map((row) => row.value), texts, "review must not rewrite source values");
  assert.ok(Number.isNaN(getComparisonValueDetails({ before: "1,2", after: "24" }, { baselineColumn: "before", currentColumn: "after", method: "absolute" }).value), "a malformed baseline must not produce a change");
  assert.equal(chooseNumericColumn([{ code: "501", odd: "0x10", total: "1,234" }], ["code", "odd", "total"], "code"), "total", "a malformed column must not be suggested as the statistic");
  const rolled = rollUpRows({ rows: [{ code: "501", value: "1,000" }, { code: "502", value: "1,2" }, { code: "503", value: "0x10" }] }, numericSettings, (code) => ({ code, target: "001" }));
  assert.equal(rolled.rows[0].value, "1000", "malformed counts must not be added to a total");
  assert.equal(rolled.problems.blank, 2);
}
const comparison ={ baselineColumn: "before", currentColumn: "after", method: "percent" };
assert.equal(getComparisonValueDetails({ before: "50", after: "75" }, comparison).value, 50);
assert.equal(getComparisonValueDetails({ before: "50", after: "0" }, comparison).value, -100, "zero current is a valid observation");
assert.ok(Number.isNaN(getComparisonValueDetails({ before: "0", after: "75" }, comparison).value));
assert.ok(Number.isNaN(getComparisonValueDetails({ before: "", after: "75" }, comparison).value));
assert.ok(Number.isNaN(getComparisonValueDetails({ before: "-1", after: "2" }, comparison).value));
assert.equal(getComparisonValueDetails({ before: "-1", after: "2" }, { ...comparison, method: "absolute" }).value, 3);
assert.ok(Number.isNaN(getComparisonValueDetails({ before: "1e308", after: "-1e308" }, { ...comparison, method: "absolute" }).value));
state.comparison = { ...comparison, enabled: true };
assert.equal(getImportedRowValue({ before: "50", after: "75" }), 50);
const perfFeatures = [
  { code: "901", name: "Santa Cruz", level: "city", provinceName: "Laguna", provinceCode: "01", regionCode: "R1", regionName: "Region One" },
  { code: "902", name: "Santa Cruz", level: "city", provinceName: "Marinduque", provinceCode: "02", regionCode: "R2", regionName: "Region Two" },
  { code: "903", name: "Laoag", level: "city", provinceName: "Ilocos Norte", provinceCode: "03", regionCode: "R1", regionName: "Region One" },
  { code: "904", name: "Bagac", level: "city", provinceName: "Bataan", provinceCode: "04", regionCode: "R1", regionName: "Region One" }
];
const perfRows = [
  { name: "Santa Crzz", parent: "Laguna", value: "10" },
  { name: "Sta. Crzz", parent: "Marinduque", value: "20" },
  { name: "City of Santa Crzz", parent: "", value: "30" },
  ...Array.from({ length: 20 }, (_, i) => ({ name: i % 2 ? "Brgy. Laoagg" : "Laoagg", parent: "", value: String(i) })),
  ...Array.from({ length: 20 }, (_, i) => ({ name: i % 2 ? "City of Zzzzzq" : "Zzzzzq", parent: "", value: String(i) })),
  { name: "Lao", parent: "", value: "99" }
];
const savedEditDistance = editDistance;
let editDistanceCalls = 0;
const editDistanceLimits = [];
editDistance = function (a, b, limit) { editDistanceCalls++; editDistanceLimits.push(limit); return savedEditDistance(a, b, limit); };
try {
  let perfReview = reviewTabularImport({ rows: perfRows }, settings, perfFeatures, scope);
  assert.equal(editDistanceCalls, 5, "memoized suggestions must run editDistance once per unique loose key");
  assert.deepEqual(editDistanceLimits, [2, 1, 1, 1, 1], "suggestions must pass the fuzzy distance cutoff");
  assert.deepEqual(perfReview.records[0].candidates.map((feature) => feature.code), ["901"], "parent filtering must apply after cached lookup");
  assert.deepEqual(perfReview.records[1].candidates.map((feature) => feature.code), ["902"], "earlier row parent filtering must not mutate cached suggestions");
  assert.deepEqual(perfReview.records[2].candidates.map((feature) => feature.code), ["901", "902"], "cached suggestions must preserve candidate ordering");
  assert.deepEqual(perfReview.records[3].candidates.map((feature) => feature.code), ["903"]);
  assert.deepEqual(perfReview.records[22].candidates.map((feature) => feature.code), ["903"]);
  assert.equal(perfReview.records[23].candidates.length, 0);
  assert.equal(perfReview.records[43].candidates.length, 0, "short loose keys below the fuzzy threshold must return no suggestions");
  assert.equal(perfReview.accepted.length, 0);
  editDistanceCalls = 0;
  editDistanceLimits.length = 0;
  perfReview = reviewTabularImport({ rows: perfRows }, { ...settings, duplicates: "last" }, perfFeatures, scope, new Map([[1, "902"], [2, "902"]]));
  assert.equal(editDistanceCalls, 5, "suggestion memoization must stay scoped to a single review call");
  assert.deepEqual(editDistanceLimits, [2, 1, 1, 1, 1], "suggestions must pass the fuzzy distance cutoff on every review call");
  assert.equal(perfReview.accepted.length, 1);
  assert.equal(perfReview.accepted[0].code, "902");
  assert.equal(perfReview.accepted[0].row.value, "30", "explicit choices and duplicate resolution must keep existing semantics");
  assert.equal(perfReview.duplicateCount, 2);
  assert.equal(perfReview.records[1].reason, "Duplicate — excluded");
  assert.equal(perfReview.records[2].reason, "Duplicate — selected row kept");
  const scopedRows = { rows: [{ name: "Santa Crzz", parent: "", value: "1" }] };
  assert.deepEqual(reviewTabularImport(scopedRows, settings, perfFeatures, { type: "province", code: "01" }).records[0].candidates.map((feature) => feature.code), ["901"]);
  assert.deepEqual(reviewTabularImport(scopedRows, settings, perfFeatures, { type: "province", code: "02" }).records[0].candidates.map((feature) => feature.code), ["902"], "suggestion memoization must remain isolated per scope");
} finally {
  editDistance = savedEditDistance;
}
{
  const refEditDistance = (a, b) => {
    let row = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  };
  const pairs = [
    ["", ""], ["", "a"], ["", "abcd"], ["a", "a"], ["a", "b"], ["ab", "ba"],
    ["abc", "abd"], ["abc", "ab"], ["ab", "abcd"], ["abcd", "bcde"],
    ["zbcdefg", "bcdefgh"], ["kitten", "sitting"], ["sunday", "saturday"],
    ["flaw", "lawn"], ["santacruz", "santacrzz"], ["santacruz", "sntacrauz"],
    ["laoag", "laoagg"], ["laoag", "bagac"], ["abcdef", "abxyef"]
  ];
  let seed = 1337;
  const nextRand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed; };
  const randWord = () => {
    const len = nextRand() % 13;
    let out = "";
    for (let k = 0; k < len; k++) out += "abcd"[nextRand() % 4];
    return out;
  };
  for (let k = 0; k < 200; k++) pairs.push([randWord(), randWord()]);
  for (const [left, right] of pairs) {
    for (const [a, b] of [[left, right], [right, left]]) {
      const exact = refEditDistance(a, b);
      assert.equal(editDistance(a, b), exact, "unbounded editDistance must stay exact for " + a + " / " + b);
      for (const limit of [-1, 0, 1, 2, 3, 5]) {
        const expected = exact <= limit ? exact : limit + 1;
        assert.equal(editDistance(a, b, limit), expected, "bounded editDistance(" + a + ", " + b + ", " + limit + ")");
      }
    }
  }
  const capFeatures = [
    ...Array.from({ length: 14 }, (_, i) => ({ code: "E" + String(i + 1).padStart(2, "0"), name: "Same Exact", level: "city", provinceName: "Prov A", provinceCode: "P1" })),
    { code: "G1a", name: "Targetonx", level: "city", provinceName: "Prov A", provinceCode: "P1" },
    { code: "G1b", name: "Targetonx", level: "city", provinceName: "Prov B", provinceCode: "P1" },
    { code: "G2a", name: "Targetony", level: "city", provinceName: "Prov A", provinceCode: "P2" },
    { code: "G2b", name: "Targetony", level: "city", provinceName: "Prov B", provinceCode: "P2" },
    { code: "G2c", name: "Targetony", level: "city", provinceName: "Prov A", provinceCode: "P1" },
    { code: "G3a", name: "Targetonz", level: "city", provinceName: "Prov B", provinceCode: "P2" },
    { code: "G3b", name: "Targetonz", level: "city", provinceName: "Prov A", provinceCode: "P1" },
    { code: "G3c", name: "Targetonz", level: "city", provinceName: "Prov A", provinceCode: "P1" },
    { code: "G4a", name: "Targetonw", level: "city", provinceName: "Prov B", provinceCode: "P2" },
    { code: "G5a", name: "Zzzzzzzzz", level: "city", provinceName: "Prov A", provinceCode: "P1" }
  ];
  const refSuggest = (text, list, activeScope) => {
    const key = looseNameKey(text);
    if (!key) return [];
    const loose = new Map();
    for (const feature of list) if (featureInScope(feature, activeScope)) {
      const name = looseNameKey(feature.name);
      if (!loose.has(name)) loose.set(name, []);
      loose.get(name).push(feature);
    }
    if (loose.has(key)) return loose.get(key).slice(0, 12);
    if (key.length < 5 || loose.size > 2500) return [];
    const limit = key.length < 8 ? 1 : 2;
    return [...loose].filter(([name]) => Math.abs(name.length - key.length) <= limit && refEditDistance(name, key) <= limit).flatMap(([, places]) => places).slice(0, 6);
  };
  const capSavedEdit = editDistance;
  let capCalls = 0;
  editDistance = function (a, b, limit) { capCalls++; return capSavedEdit(a, b, limit); };
  try {
    const exactReview = reviewTabularImport({ rows: [{ name: "Brgy. Same Exact", parent: "", value: "1" }] }, settings, capFeatures, scope);
    assert.equal(capCalls, 0, "exact loose matches must not invoke editDistance");
    assert.deepEqual(exactReview.records[0].candidates.map((f) => f.code), refSuggest("Brgy. Same Exact", capFeatures, scope).map((f) => f.code));
    assert.equal(exactReview.records[0].candidates.length, 12, "exact loose matches must stay capped at 12");
    capCalls = 0;
    const capRows = { rows: [
      { name: "Targetone", parent: "", value: "1" },
      { name: "Targetone", parent: "Prov B", value: "2" },
      { name: "Targtone", parent: "", value: "3" },
      { name: "Xxxxxxxxx", parent: "", value: "4" }
    ] };
    const capReview = reviewTabularImport(capRows, settings, capFeatures, scope);
    assert.deepEqual(capReview.records[0].candidates.map((f) => f.code), ["G1a", "G1b", "G2a", "G2b", "G2c", "G3a"], "fuzzy suggestions must preserve insertion order and stop at 6");
    assert.deepEqual(capReview.records[1].candidates.map((f) => f.code), ["G1b", "G2b", "G3a"], "parent filtering must still apply to the first 6 suggestions");
    assert.deepEqual(capReview.records[2].candidates.map((f) => f.code), refSuggest("Targtone", capFeatures, scope).map((f) => f.code));
    assert.deepEqual(capReview.records[3].candidates.map((f) => f.code), refSuggest("Xxxxxxxxx", capFeatures, scope).map((f) => f.code));
    capCalls = 0;
    const stopEarlyReview = reviewTabularImport({ rows: [{ name: "Targetone", parent: "", value: "1" }] }, settings, capFeatures, scope);
    assert.equal(capCalls, 4, "fuzzy search must stop evaluating names once 6 places are collected");
    assert.deepEqual(stopEarlyReview.records[0].candidates.map((f) => f.code), refSuggest("Targetone", capFeatures, scope).map((f) => f.code));
    const scopedCapScope = { type: "province", code: "P2" };
    const scopedCapReview = reviewTabularImport({ rows: [{ name: "Targetone", parent: "", value: "1" }] }, settings, capFeatures, scopedCapScope, new Map([[0, "G2b"]]));
    assert.deepEqual(scopedCapReview.records[0].candidates.map((f) => f.code), ["G2a", "G2b", "G3a", "G4a"]);
    assert.deepEqual(scopedCapReview.records[0].candidates.map((f) => f.code), refSuggest("Targetone", capFeatures, scopedCapScope).map((f) => f.code));
    assert.equal(scopedCapReview.accepted.length, 1);
    assert.equal(scopedCapReview.accepted[0].code, "G2b", "explicit choices within scoped fuzzy suggestions must keep existing semantics");
  } finally {
    editDistance = capSavedEdit;
  }
}
const savedNormalizePlaceName = normalizePlaceName;
const perfFeatureNames = new Set(perfFeatures.map((feature) => feature.name));
let featureNameNormalizations = 0;
normalizePlaceName = function (value) {
  if (perfFeatureNames.has(value)) featureNameNormalizations++;
  return savedNormalizePlaceName(value);
};
try {
  const codeReview = reviewTabularImport({ rows: [{ code: "901", value: "1" }, { code: "999", value: "2" }] }, { matchMode: "code", keyColumn: "code", valueColumn: "value", mode: "numeric", duplicates: "exclude" }, perfFeatures, scope);
  assert.equal(codeReview.accepted.length, 1);
  assert.equal(codeReview.accepted[0].code, "901");
  assert.equal(featureNameNormalizations, 0, "code matching must not build the byName feature index");
} finally {
  normalizePlaceName = savedNormalizePlaceName;
}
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
  assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="neutral"><dt>Total<\\/dt><dd>1<\\/dd>/);
  assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="zero"><dt>Ready<\\/dt><dd>0<\\/dd>/);
  assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="excluded"><dt>Excluded<\\/dt><dd>1<\\/dd>/);
  assert.match(document.getElementById("pendingImportDetails").textContent, /1 invalid statistic\\./);
  assert.doesNotMatch(document.getElementById("pendingImportDetails").textContent, /0 ready|1 excluded/);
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
  const savedGetLevelFeatureIndex = globalThis.getLevelFeatureIndex, savedDownloadBlob = globalThis.downloadBlob, savedReadTabularFile = globalThis.readTabularFile;
  try {
    const filterFeatures = [
      ...Array.from({ length: 21 }, (_, index) => ({ code: String(101 + index), name: "Place " + (index + 1), level: "region", regionCode: String(101 + index), regionName: "Place " + (index + 1) })),
      { code: "201", name: "Shared Place", level: "region", regionCode: "201", regionName: "Shared A" },
      { code: "202", name: "Shared Place", level: "region", regionCode: "202", regionName: "Shared B" }
    ];
    globalThis.getLevelFeatureIndex = () => ({ features: filterFeatures, byCode: new Map(filterFeatures.map((feature) => [feature.code, feature])) });
    dataWorkspace.pending = {
      columns: ["name", "value"],
      rows: [
        ...Array.from({ length: 21 }, (_, index) => ({ name: "Place " + (index + 1), value: String(index) })),
        { name: "Missing Place", value: "5" },
        { name: "Shared Place", value: "6" }
      ],
      settings: { matchMode: "name", keyColumn: "name", parentColumn: "", valueColumn: "value", categoryColumn: "", mode: "numeric", duplicates: "exclude", combine: "none" }
    };
    dataWorkspace.choices.clear(); dataWorkspace.reviewPage = 1; dataWorkspace.reviewFilter = "all";
    renderDataWorkspace();
    assert.match(document.getElementById("importReviewFilter").innerHTML, /All rows \\(23\\)/);
    assert.match(document.getElementById("importReviewFilter").innerHTML, /Excluded rows \\(2\\)/);
    assert.match(document.getElementById("importReviewFilter").innerHTML, /Ready rows \\(21\\)/);
    assert.match(document.getElementById("pendingImportRows").innerHTML, /All rows \\(23\\) · page 2 of 2/);
    assert.match(document.getElementById("pendingImportRows").innerHTML, /<table class="review-table" role="table"><caption>Place matching review — All rows \\(23\\) · page 2 of 2<\\/caption><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Row<\\/th><th scope="col" role="columnheader">Input<\\/th><th scope="col" role="columnheader">Match<\\/th><th scope="col" role="columnheader">Status<\\/th><\\/tr><\\/thead><tbody role="rowgroup">/);
    assert.match(document.getElementById("pendingImportRows").innerHTML, /<tr role="row" data-row-state="ready"><th scope="row" role="rowheader" data-label="Row">21<\\/th><td role="cell" data-label="Input">Place 21<\\/td><td role="cell" data-label="Match">Place 21 · 121<\\/td><td role="cell" data-label="Status">Matched<\\/td><\\/tr>/);
    assert.match(document.getElementById("pendingImportRows").innerHTML, /<tr role="row" data-row-state="excluded"><th scope="row" role="rowheader" data-label="Row">22<\\/th><td role="cell" data-label="Input">Missing Place<\\/td>/);
    assert.match(document.getElementById("pendingImportRows").innerHTML, /<tr role="row" data-row-state="excluded"><th scope="row" role="rowheader" data-label="Row">23<\\/th><td role="cell" data-label="Input">Shared Place<\\/td><td role="cell" data-label="Match"><select aria-label="Resolve data row 23" data-resolve-row="23"><option value="">Exclude unresolved row<\\/option>/);
    assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="neutral"><dt>Total<\\/dt><dd>23<\\/dd>/);
    assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="ready"><dt>Ready<\\/dt><dd>21<\\/dd>/);
    assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="excluded"><dt>Excluded<\\/dt><dd>2<\\/dd>/);
    assert.match(document.getElementById("pendingImportDetails").textContent, /1 need a choice\\./);
    assert.doesNotMatch(document.getElementById("pendingImportDetails").textContent, /23 rows|21 ready|2 excluded/);
    const summaryNode = document.getElementById("pendingImportSummary");
    let summaryTextValue = summaryNode.textContent, summaryWrites = 0;
    Object.defineProperty(summaryNode, "textContent", { configurable: true, get: () => summaryTextValue, set(value) { summaryWrites++; summaryTextValue = value; } });
    try {
      document.getElementById("acknowledgeSkippedInput").checked = true;
      document.getElementById("pendingImportControls").listeners.change({ target: { id: "importReviewFilter", value: "excluded", dataset: {} } });
      assert.equal(summaryWrites, 0, "filtering review rows must not re-announce unchanged import summary");
      assert.match(document.getElementById("pendingImportMetrics").innerHTML, /<dt>Total<\\/dt><dd>23<\\/dd>.*<dt>Ready<\\/dt><dd>21<\\/dd>.*<dt>Excluded<\\/dt><dd>2<\\/dd>/, "filtering review rows must preserve full-review metric counts");
      assert.equal(dataWorkspace.reviewFilter, "excluded");
      assert.equal(dataWorkspace.reviewPage, 0, "changing the review filter must reset pagination");
      assert.equal(document.getElementById("acknowledgeSkippedInput").checked, true, "filtering the review must not reset acknowledgement");
      assert.equal(document.getElementById("acknowledgeSkippedField").hidden, false);
      assert.equal(document.getElementById("applyImportButton").disabled, false, "apply availability must still reflect full-review ready rows");
      assert.match(document.getElementById("pendingImportRows").innerHTML, /Excluded rows \\(2\\) · page 1 of 1/);
      assert.match(document.getElementById("pendingImportRows").innerHTML, /Missing Place/);
      assert.match(document.getElementById("pendingImportRows").innerHTML, /Shared Place/);
      assert.doesNotMatch(document.getElementById("pendingImportRows").innerHTML, /Place 1</);
      assert.equal(document.getElementById("importReviewPrevious").disabled, true);
      assert.equal(document.getElementById("importReviewNext").disabled, true);
      let exportedBlob = null;
      globalThis.downloadBlob = (blob) => { exportedBlob = blob; };
      document.getElementById("downloadImportReviewButton").listeners.click();
      assert.equal((await exportedBlob.text()).trim().split("\\n").length, 24, "review download must export header plus all 23 rows regardless of filter");
      document.getElementById("pendingImportControls").listeners.change({ target: { dataset: { resolveRow: "23" }, value: "201" } });
      assert.equal(summaryWrites, 1, "resolving a row must announce updated import summary exactly once");
    } finally {
      Object.defineProperty(summaryNode, "textContent", { configurable: true, writable: true, value: summaryTextValue });
    }
    assert.equal(dataWorkspace.reviewFilter, "excluded", "row decisions must preserve the active review filter");
    assert.equal(document.getElementById("acknowledgeSkippedInput").checked, false, "resolving a row must keep existing acknowledgement reset semantics");
    assert.match(document.getElementById("importReviewFilter").innerHTML, /Excluded rows \\(1\\)/);
    assert.match(document.getElementById("importReviewFilter").innerHTML, /Ready rows \\(22\\)/);
    assert.match(document.getElementById("pendingImportMetrics").innerHTML, /<dt>Total<\\/dt><dd>23<\\/dd>.*<dt>Ready<\\/dt><dd>22<\\/dd>.*<dt>Excluded<\\/dt><dd>1<\\/dd>/);
    assert.match(document.getElementById("pendingImportSummary").textContent, /22 ready.*1 excluded.*0 need a choice/);
    assert.doesNotMatch(document.getElementById("pendingImportDetails").textContent, /need a choice|All rows ready/);
    assert.match(document.getElementById("pendingImportRows").innerHTML, /Missing Place/);
    assert.doesNotMatch(document.getElementById("pendingImportRows").innerHTML, /Shared Place/);
    dataWorkspace.pending.rows = [{ name: "Place 1", value: "10" }];
    dataWorkspace.choices.clear();
    renderDataWorkspace();
    assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="neutral"><dt>Total<\\/dt><dd>1<\\/dd>.*data-state="ready"><dt>Ready<\\/dt><dd>1<\\/dd>.*data-state="zero"><dt>Excluded<\\/dt><dd>0<\\/dd>/);
    assert.match(document.getElementById("pendingImportDetails").textContent, /^All rows ready\\. Matches use this map level and area\\./);
    assert.match(document.getElementById("pendingImportRows").innerHTML, /<tr role="row"><td role="cell" colspan="4" class="import-review-empty">No excluded rows\\. All rows are ready to apply\\.<\\/td><\\/tr>/);
    assert.equal(document.getElementById("acknowledgeSkippedField").hidden, true);
    dataWorkspace.pending.rows = [{ name: "Place 1", value: "1" }, { name: "Place 1", value: "2" }];
    dataWorkspace.choices.clear();
    renderDataWorkspace();
    assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="neutral"><dt>Total<\\/dt><dd>2<\\/dd>.*data-state="zero"><dt>Ready<\\/dt><dd>0<\\/dd>.*data-state="excluded"><dt>Excluded<\\/dt><dd>2<\\/dd>/);
    assert.match(document.getElementById("pendingImportDetails").textContent, /2 duplicate rows\\./);
    dataWorkspace.pending.rows = [];
    dataWorkspace.choices.clear();
    renderDataWorkspace();
    assert.match(document.getElementById("pendingImportMetrics").innerHTML, /data-state="zero"><dt>Total<\\/dt><dd>0<\\/dd>.*data-state="zero"><dt>Ready<\\/dt><dd>0<\\/dd>.*data-state="zero"><dt>Excluded<\\/dt><dd>0<\\/dd>/);
    assert.match(document.getElementById("pendingImportDetails").textContent, /^No rows to review\\.$/);
    assert.equal(document.getElementById("applyImportButton").disabled, true);
    assert.equal(document.getElementById("acknowledgeSkippedField").hidden, true);
    dataWorkspace.pending.rows = [{ name: "Missing Place", value: "10" }];
    document.getElementById("pendingImportControls").listeners.change({ target: { id: "importReviewFilter", value: "ready", dataset: {} } });
    assert.match(document.getElementById("pendingImportRows").innerHTML, /No ready rows yet\\./);
    assert.equal(document.getElementById("applyImportButton").disabled, true);
    assert.equal(document.getElementById("acknowledgeSkippedField").hidden, false);
    const openedPanels = [], savedSetActivePanel = globalThis.setActivePanel;
    globalThis.setActivePanel = (name) => { openedPanels.push(name); };
    try {
      dataWorkspace.reviewFilter = "excluded"; dataWorkspace.reviewPage = 2;
      globalThis.readTabularFile = async () => ({ columns: ["name", "value"], rows: [{ name: "Place 1", value: "1" }] });
      await importDataFile({ name: "next.csv" });
      assert.deepEqual(openedPanels, ["data"], "importing a file must route through setActivePanel('data')");
      assert.equal(dataWorkspace.reviewFilter, "all", "starting a new import must reset the review filter");
      assert.equal(dataWorkspace.reviewPage, 0, "starting a new import must reset review pagination");
      assert.equal(document.getElementById("importReviewFilter").value, "all");
    } finally { globalThis.setActivePanel = savedSetActivePanel; }
    {
      const savedReviewTabularImport = reviewTabularImport;
      const savedEditDistance = editDistance;
      const savedRenderLinkedDataTable = renderLinkedDataTable;
      const savedGetScope = globalThis.getScope;
      const savedBoundarySource = state.boundarySource;
      const savedScopeId = state.scopeId;
      const savedLevel = state.level;
      let activeScope = { type: "country" };
      let reviewCalls = 0, editCalls = 0, linkedTableCalls = 0;
      const cacheFeaturesA = [
        ...Array.from({ length: 21 }, (_, index) => ({ code: "A" + String(index + 1).padStart(2, "0"), name: "Alpha " + (index + 1), level: "region", regionCode: "R1", regionName: "Region One", provinceCode: "P1", provinceName: "Prov One" })),
        { code: "S01", name: "Shared Town", level: "region", regionCode: "R1", regionName: "Region One", provinceCode: "P1", provinceName: "Prov One" },
        { code: "S02", name: "Shared Town", level: "region", regionCode: "R2", regionName: "Region Two", provinceCode: "P2", provinceName: "Prov Two" },
        { code: "F01", name: "Laoag", level: "region", regionCode: "R1", regionName: "Region One", provinceCode: "P1", provinceName: "Prov One" }
      ];
      const cacheFeaturesB = cacheFeaturesA.slice(0, 10);
      const cacheRows = [
        ...Array.from({ length: 21 }, (_, index) => ({ name: "Alpha " + (index + 1), value: String(index) })),
        { name: "Shared Town", value: "21" },
        { name: "Laoagg", value: "22" },
        { name: "Missing Town", value: "23" }
      ];
      reviewTabularImport = function (...args) { reviewCalls++; return savedReviewTabularImport(...args); };
      editDistance = function (...args) { editCalls++; return savedEditDistance(...args); };
      renderLinkedDataTable = function (...args) { linkedTableCalls++; return savedRenderLinkedDataTable(...args); };
      globalThis.getScope = () => activeScope;
      const resetCounters = () => { reviewCalls = 0; editCalls = 0; linkedTableCalls = 0; };
      try {
        const stableIndexA = { features: cacheFeaturesA, byCode: new Map(cacheFeaturesA.map((feature) => [feature.code, feature])) }; globalThis.getLevelFeatureIndex = () => stableIndexA;
        state.boundarySource = "fixture"; state.scopeId = "PH"; state.level = "region";
        dataWorkspace.file = { name: "large.csv" };
        dataWorkspace.pending = {
          columns: ["name", "value"],
          rows: cacheRows,
          settings: { matchMode: "name", keyColumn: "name", parentColumn: "", valueColumn: "value", categoryColumn: "", mode: "numeric", duplicates: "exclude", combine: "none" }
        };
        dataWorkspace.choices.clear(); dataWorkspace.reviewFilter = "all"; dataWorkspace.reviewPage = 0;
        document.getElementById("acknowledgeSkippedInput").checked = false;
        resetCounters();
        renderDataWorkspace();
        assert.equal(reviewCalls, 1, "initial full render must compute the review once");
        assert.ok(editCalls > 0, "initial review must run fuzzy matching for near spellings");
        assert.equal(linkedTableCalls, 1, "initial full render must update the linked data table");
        assert.match(document.getElementById("pendingImportMetrics").innerHTML, /<dt>Total<\\/dt><dd>24<\\/dd>.*<dt>Ready<\\/dt><dd>21<\\/dd>.*<dt>Excluded<\\/dt><dd>3<\\/dd>/);

        document.getElementById("acknowledgeSkippedInput").checked = true;
        resetCounters();
        document.getElementById("pendingImportControls").listeners.change({ target: { id: "importReviewFilter", value: "excluded", dataset: {} } });
        assert.equal(reviewCalls, 0, "filtering review rows on unchanged state must reuse the cached review");
        assert.equal(editCalls, 0, "filtering review rows must not re-run fuzzy matching");
        assert.equal(linkedTableCalls, 0, "filtering review rows must not re-render the linked data table");
        assert.equal(document.getElementById("acknowledgeSkippedInput").checked, true, "filtering must preserve acknowledgement");
        assert.match(document.getElementById("importReviewFilter").innerHTML, /All rows \\(24\\)/);
        assert.match(document.getElementById("importReviewFilter").innerHTML, /Excluded rows \\(3\\)/);
        assert.match(document.getElementById("importReviewFilter").innerHTML, /Ready rows \\(21\\)/);
        assert.match(document.getElementById("pendingImportMetrics").innerHTML, /<dt>Total<\\/dt><dd>24<\\/dd>.*<dt>Ready<\\/dt><dd>21<\\/dd>.*<dt>Excluded<\\/dt><dd>3<\\/dd>/);
        assert.equal((document.getElementById("pendingImportRows").innerHTML.match(/data-row-state="excluded"/g) || []).length, 3);
        assert.match(document.getElementById("pendingImportRows").innerHTML, /Similar name — confirm the place or exclude/);

        resetCounters();
        document.getElementById("pendingImportControls").listeners.change({ target: { id: "importReviewFilter", value: "all", dataset: {} } });
        document.getElementById("importReviewNext").listeners.click();
        assert.equal(dataWorkspace.reviewPage, 1);
        assert.match(document.getElementById("pendingImportRows").innerHTML, /All rows \\(24\\) · page 2 of 2/);
        assert.match(document.getElementById("pendingImportRows").innerHTML, /data-row-state="ready"[^>]*><th[^>]*>21<\\/th>/);
        assert.equal((document.getElementById("pendingImportRows").innerHTML.match(/data-row-state="excluded"/g) || []).length, 3);
        document.getElementById("importReviewPrevious").listeners.click();
        assert.equal(dataWorkspace.reviewPage, 0);
        assert.match(document.getElementById("pendingImportRows").innerHTML, /All rows \\(24\\) · page 1 of 2/);
        assert.equal(reviewCalls, 0, "paging review rows on unchanged state must reuse the cached review");
        assert.equal(editCalls, 0, "paging review rows must not re-run fuzzy matching");
        assert.equal(linkedTableCalls, 0, "paging review rows must not re-render the linked data table");

        resetCounters();
        document.getElementById("pendingImportControls").listeners.change({ target: { dataset: { resolveRow: "22" }, value: "S01" } });
        assert.equal(reviewCalls, 1, "resolving a row must invalidate and recompute the review");
        assert.ok(editCalls > 0, "resolving a row must re-run matching");
        assert.equal(linkedTableCalls, 1, "resolving a row must keep full workspace render");
        assert.equal(document.getElementById("acknowledgeSkippedInput").checked, false, "resolving a row must reset acknowledgement");
        assert.match(document.getElementById("pendingImportMetrics").innerHTML, /<dt>Total<\\/dt><dd>24<\\/dd>.*<dt>Ready<\\/dt><dd>22<\\/dd>.*<dt>Excluded<\\/dt><dd>2<\\/dd>/);

        resetCounters();
        document.getElementById("pendingImportControls").listeners.change({ target: { dataset: { importSetting: "duplicates" }, value: "first" } });
        assert.equal(reviewCalls, 1, "changing an import setting must invalidate and recompute the review");
        assert.ok(editCalls > 0, "changing an import setting must re-run matching");

        // Changing an import setting clears earlier decisions; make an explicit choice again before testing scope invalidation.
        document.getElementById("pendingImportControls").listeners.change({ target: { dataset: { resolveRow: "22" }, value: "S01" } });
        // Context changes without an intervening full render must still invalidate display-only filter/page events.
        resetCounters();
        activeScope = { type: "province", code: "P2" }; state.scopeId = "PROV-P2";
        document.getElementById("pendingImportControls").listeners.change({ target: { id: "importReviewFilter", value: "excluded", dataset: {} } });
        assert.equal(reviewCalls, 1, "scope changes must invalidate cached review even on filter events");
        assert.match(document.getElementById("pendingImportMetrics").innerHTML, /<dt>Total<\\/dt><dd>24<\\/dd>.*<dt>Ready<\\/dt><dd>0<\\/dd>.*<dt>Excluded<\\/dt><dd>24<\\/dd>/, "out-of-scope explicit choice must not auto-join another place");

        resetCounters();
        state.level = "province";
        document.getElementById("importReviewNext").listeners.click();
        assert.equal(reviewCalls, 1, "level changes must invalidate cached review even on pagination events");

        resetCounters();
        state.boundarySource = "generated";
        document.getElementById("pendingImportControls").listeners.change({ target: { id: "importReviewFilter", value: "all", dataset: {} } });
        assert.equal(reviewCalls, 1, "boundary source changes must invalidate cached review");

        activeScope = { type: "country" }; state.scopeId = "PH"; state.level = "region"; state.boundarySource = "fixture";
        renderDataWorkspace();
        resetCounters();
        globalThis.getLevelFeatureIndex = () => ({ features: cacheFeaturesB, byCode: new Map(cacheFeaturesB.map((feature) => [feature.code, feature])) });
        document.getElementById("importReviewPrevious").listeners.click();
        assert.equal(reviewCalls, 1, "replaced boundary features alone must invalidate cached review");
        assert.match(document.getElementById("pendingImportMetrics").innerHTML, /<dt>Total<\\/dt><dd>24<\\/dd>.*<dt>Ready<\\/dt><dd>10<\\/dd>.*<dt>Excluded<\\/dt><dd>14<\\/dd>/);

        resetCounters();
        globalThis.readTabularFile = async () => ({ columns: ["name", "value"], rows: [{ name: "Alpha 1", value: "1" }] });
        await importDataFile({ name: "second.csv" });
        assert.equal(reviewCalls, 2, "loading a new file renders the old pending state and then recomputes the new review");
        assert.match(document.getElementById("pendingImportMetrics").innerHTML, /<dt>Total<\\/dt><dd>1<\\/dd>.*<dt>Ready<\\/dt><dd>1<\\/dd>.*<dt>Excluded<\\/dt><dd>0<\\/dd>/);
      } finally {
        reviewTabularImport = savedReviewTabularImport;
        editDistance = savedEditDistance;
        renderLinkedDataTable = savedRenderLinkedDataTable;
        globalThis.getScope = savedGetScope;
        state.boundarySource = savedBoundarySource;
        state.scopeId = savedScopeId;
        state.level = savedLevel;
      }
    }
  } finally {
    globalThis.getLevelFeatureIndex = savedGetLevelFeatureIndex;
    globalThis.downloadBlob = savedDownloadBlob;
    globalThis.readTabularFile = savedReadTabularFile;
    dataWorkspace.pending = null; dataWorkspace.file = null; dataWorkspace.choices.clear(); dataWorkspace.reviewPage = 0; dataWorkspace.reviewFilter = "all";
    document.getElementById("acknowledgeSkippedInput").checked = false;
  }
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

// Spreadsheet-safe CSV exports prefix suspicious leading characters with an apostrophe (')
// so Excel and similar apps treat them as literal text; raw/internal serialization stays unchanged.
{
  assert.equal(context.csvEscape("=1+1"), "=1+1", "default csvEscape must keep raw serialization");
  assert.equal(context.csvEscape("+1+2"), "+1+2");
  assert.equal(context.csvEscape("-1+2"), "-1+2");
  assert.equal(context.csvEscape("@sample"), "@sample");
  assert.equal(
    context.rowsToCsv(["=col", "v"], [{ "=col": "=1+1", v: "-42" }]),
    "=col,v\n=1+1,-42",
    "default rowsToCsv must keep raw serialization"
  );

  const safe = (value) => context.csvEscape(value, { spreadsheetSafe: true });
  for (const [input, expected] of [
    ["=1+1", "'=1+1"],
    ["+1+2", "'+1+2"],
    ["-1+2", "'-1+2"],
    ["@sample", "'@sample"],
    [" =1+1", "' =1+1"],
    ["  +note", "'  +note"],
    ["\t=1+1", "'\t=1+1"],
    ["\r=1+1", "\"'\r=1+1\""],
    ["\n=1+1", "\"'\n=1+1\""],
    ["\tplain", "'\tplain"],
    ["\u0000=1+1", "'\u0000=1+1"],
    ["\u001F-1+1", "'\u001F-1+1"],
    ["\u007F@sample", "'\u007F@sample"],
    ["\uFEFF=1+1", "'\uFEFF=1+1"],
    ["\u00A0=1+1", "'\u00A0=1+1"],
    ["'=1+1", "'=1+1"],
    ["  plain text", "  plain text"],
    ['=SUM("a","b")', "\"'=SUM(\"\"a\"\",\"\"b\"\")\""],
    ["=1+1,2", "\"'=1+1,2\""],
    [0, "0"],
    [-0, "0"],
    [-42, "-42"],
    [-3.14, "-3.14"],
    [100, "100"],
    ["-42", "-42"],
    ["-3.14", "-3.14"],
    ["-.5", "-.5"],
    ["-0.0", "-0.0"],
    ["-12.", "-12."],
    ["-1,234.50", "\"-1,234.50\""],
    ["-1e-3", "-1e-3"],
    [-Infinity, "'-Infinity"],
    ["-1e309", "'-1e309"],
    [null, ""],
    [undefined, ""]
  ]) {
    assert.equal(safe(input), expected, "spreadsheetSafe csvEscape mismatch for " + JSON.stringify(input));
  }

  const safeCsv = context.rowsToCsv(
    ["=col", "amount", "note"],
    [{ "=col": "=1+1", amount: "-12.5", note: '=NOTE("a","b")' }],
    { spreadsheetSafe: true }
  );
  assert.equal(safeCsv, "'=col,amount,note\n'=1+1,-12.5,\"'=NOTE(\"\"a\"\",\"\"b\"\")\"");
  const roundTripped = context.parseCsv(safeCsv);
  assert.deepEqual(Array.from(roundTripped.columns), ["'=col", "amount", "note"]);
  assert.equal(roundTripped.rows[0]["'=col"], "'=1+1");
  assert.equal(roundTripped.rows[0].amount, "-12.5");
  assert.equal(roundTripped.rows[0].note, '=NOTE("a","b")'.replace(/^/, "'"));

  const savedGetFeatures = context.getLevelFeatureIndex;
  const savedDownloadBlob = context.downloadBlob;
  const testWorkspace = vm.runInContext("dataWorkspace", context);
  const savedPending = testWorkspace.pending;
  const savedMessage = testWorkspace.message;
  const savedStatusText = context.document.getElementById("dataWorkspaceStatus").textContent;
  try {
    const sampleFeatures = [{ code: "001", name: "Sample Place", level: "region", regionCode: "001", regionName: "Sample Place" }];
    context.getLevelFeatureIndex = () => ({ features: sampleFeatures, byCode: new Map([["001", sampleFeatures[0]]]) });
    testWorkspace.choices.clear();
    testWorkspace.pending = {
      columns: ["=col", "value"],
      rows: [
        { "=col": "=1+1", value: "-42" },
        { "=col": "\t+note", value: "0" }
      ],
      settings: { matchMode: "name", keyColumn: "=col", parentColumn: "", valueColumn: "value", categoryColumn: "", mode: "numeric", duplicates: "exclude", combine: "none" }
    };
    let reviewBlob = null;
    context.downloadBlob = (blob) => { reviewBlob = blob; };
    testWorkspace.message = "";
    context.document.getElementById("dataWorkspaceStatus").textContent = "";
    context.document.getElementById("downloadImportReviewButton").listeners.click();
    const reviewCsv = await reviewBlob.text();
    const reviewParsed = context.parseCsv(reviewCsv);
    assert.equal(reviewParsed.rows[0].identifier, "'=1+1", "import review download must neutralize formula-like identifiers");
    assert.equal(reviewParsed.rows[1].identifier, "'\t+note", "import review download must neutralize tab-prefixed formula-like text");
    assert.match(testWorkspace.message, /apostrophe/i, "UI status must note when exported suspicious text gets an apostrophe");
    assert.equal(context.document.getElementById("dataWorkspaceStatus").textContent, testWorkspace.message);
    assert.equal(testWorkspace.pending.rows[0]["=col"], "=1+1", "import review download must preserve pending raw row values");
    assert.equal(testWorkspace.pending.rows[0].value, "-42");
  } finally {
    context.getLevelFeatureIndex = savedGetFeatures;
    context.downloadBlob = savedDownloadBlob;
    testWorkspace.pending = savedPending;
    testWorkspace.choices.clear();
    testWorkspace.message = savedMessage;
    context.document.getElementById("dataWorkspaceStatus").textContent = savedStatusText;
  }
}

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
const formattedWorkbook = vm.runInContext(`
(() => {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([["grouped", "percent", "scientific"], [1234.5, 0.125, 120000]]);
  sheet.A2.z = "#,##0.00"; sheet.B2.z = "0.00%"; sheet.C2.z = "0.00E+00";
  XLSX.utils.book_append_sheet(book, sheet, "Formatted");
  return XLSX.write(book, { type: "array", bookType: "xlsx", compression: true });
})()
`, workerContext);
result = await parse(formattedWorkbook, "formatted.xlsx");
assert.ifError(result.error);
for (const [column, text, number] of [["grouped", "1,234.50", 1234.5], ["percent", "12.50%", 12.5], ["scientific", "1.20E+05", 120000]]) {
  assert.equal(result.parsed.rows[0][column], text);
  assert.equal(workerContext.parseValue(result.parsed.rows[0][column]), number, "formatted XLSX numbers must stay numeric: " + column);
}
const corrupt = workbook.slice(0, workbook.byteLength - 4);
result = await parse(corrupt, "bad.xlsx");
assert.match(result.error, /unsupported|incomplete/);
const bomb = workbook.slice(0), view = new DataView(bomb);
for (let offset = 0; offset < bomb.byteLength - 46; offset++) if (view.getUint32(offset, true) === 0x02014b50) { view.setUint32(offset + 24, 100_000_001, true); break; }
result = await parse(bomb, "bomb.xlsx");
assert.match(result.error, /Expanded workbook/);
console.log("Data workspace checked exact contextual joins, reviewed duplicates, comparison edge cases, CSV boundaries and real XLSX worker parsing");

// Service worker precaches the import worker and its direct/lazy dependencies without detailed barangay chunks.
{
  const [swSource, indexHtml, stylesCss, workerSource] = await Promise.all(
    ["sw.js", "index.html", "styles.css", "src/data-import-worker.js"].map((path) => readFile(path, "utf8"))
  );
  const workerDeps = [...workerSource.matchAll(/importScripts\("([^"]+)"\)/g)].map((match) =>
    new URL(match[1], "https://example.test/src/data-import-worker.js").pathname.slice(1)
  );
  assert.deepEqual(workerDeps, ["src/csv.js", "assets/vendor/xlsx-0.20.3.min.js"], "worker dependencies must match expected paths");

  const runSw = async ({ page, css, initialCaches = {} }) => {
    const listeners = new Map();
    const store = new Map(Object.entries(initialCaches).map(([name, entries]) => [name, new Map(Object.entries(entries))]));
    const deleted = [];
    const shellFetches = [];
    const fallbackFetches = [];
    const matchCalls = [];
    let openedCacheName = null;
    let addedRequests = [];

    function MockRequest(url, options = {}) {
      this.url = url;
      this.cache = options.cache;
      this.method = options.method || "GET";
      this.mode = options.mode;
    }

    const swContext = vm.createContext({
      URL,
      Set,
      Map,
      Promise,
      Request: MockRequest,
      location: { origin: "https://example.test" },
      self: {
        addEventListener(type, listener) { listeners.set(type, listener); }
      },
      fetch: async (input, options) => {
        if (typeof input === "string") {
          shellFetches.push({ url: input, cache: options && options.cache });
          if (input === "./") return { text: async () => page };
          if (input === "styles.css") return { text: async () => css };
          throw new Error("Unexpected shell fetch: " + input);
        }
        fallbackFetches.push(input);
        return { source: "network", url: input.url };
      },
      caches: {
        async open(name) {
          openedCacheName = name;
          if (!store.has(name)) store.set(name, new Map());
          const entries = store.get(name);
          return {
            async addAll(requests) {
              addedRequests = Array.from(requests);
              for (const request of requests) entries.set(request.url, { source: "cache", url: request.url });
            },
            async match(request, options) {
              matchCalls.push({ url: request.url, ignoreSearch: Boolean(options && options.ignoreSearch) });
              if (options && options.ignoreSearch) {
                const key = new URL(request.url).pathname.replace(/^\//, "") || "./";
                return entries.get(key);
              }
              const path = new URL(request.url, "https://example.test/").pathname.slice(1) || "./";
              return entries.get(path);
            }
          };
        },
        async keys() { return [...store.keys()]; },
        async delete(name) { deleted.push(name); return store.delete(name); }
      }
    });
    vm.runInContext(swSource, swContext, { filename: "sw.js" });

    let installPromise;
    listeners.get("install")({ waitUntil(promise) { installPromise = promise; } });
    await installPromise;

    return {
      openedCacheName,
      shellFetches,
      addedRequests,
      fallbackFetches,
      matchCalls,
      deleted,
      store,
      async activate() {
        let activatePromise;
        listeners.get("activate")({ waitUntil(promise) { activatePromise = promise; } });
        await activatePromise;
      },
      dispatchFetch(request) {
        let responded = false;
        let responsePromise;
        listeners.get("fetch")({
          request,
          respondWith(promise) { responded = true; responsePromise = promise; }
        });
        return { responded, responsePromise };
      }
    };
  };

  const fullInstall = await runSw({
    page: indexHtml,
    css: stylesCss,
    initialCaches: { "map-maker-old": { "./": { source: "old" } }, "other-cache": { keep: { source: "other" } } }
  });
  assert.equal(fullInstall.openedCacheName, "map-maker-__VERSION__", "service worker must preserve the version placeholder");
  assert.deepEqual(
    fullInstall.shellFetches,
    [{ url: "./", cache: "reload" }, { url: "styles.css", cache: "reload" }],
    "install must reload the shell HTML and CSS before discovering dependencies"
  );
  const fullUrls = fullInstall.addedRequests.map((request) => request.url);
  assert.equal(new Set(fullUrls).size, fullUrls.length, "precache list must not contain duplicate requests");
  assert.ok(fullInstall.addedRequests.every((request) => request.cache === "reload"), "precached requests must bypass HTTP cache");
  for (const required of [
    "./",
    "styles.css",
    "src/data-import-worker.js",
    ...workerDeps,
    "assets/data/statistics.json",
    "data/source_metadata.json",
    "data/generated/admin.json",
    "data/generated/barangays/index.json"
  ]) {
    assert.ok(fullUrls.includes(required), "precache must include " + required);
  }
  assert.deepEqual(
    fullUrls.filter((url) => url.startsWith("data/generated/barangays/")),
    ["data/generated/barangays/index.json"],
    "detailed barangay geometry chunks must stay excluded from precaching"
  );

  const minimalInstall = await runSw({ page: "", css: "" });
  const minimalUrls = minimalInstall.addedRequests.map((request) => request.url);
  assert.equal(new Set(minimalUrls).size, minimalUrls.length, "minimal precache list must not duplicate explicit dependencies");
  for (const required of ["src/data-import-worker.js", "src/csv.js", "assets/vendor/xlsx-0.20.3.min.js"]) {
    assert.ok(minimalUrls.includes(required), "minimal precache must explicitly include " + required);
  }
  assert.deepEqual(
    minimalUrls.filter((url) => url.startsWith("data/generated/barangays/")),
    ["data/generated/barangays/index.json"],
    "minimal precache must still exclude detailed barangay chunks"
  );

  await fullInstall.activate();
  assert.deepEqual(fullInstall.deleted, ["map-maker-old"], "activate must delete only older map-maker caches");
  assert.ok(fullInstall.store.has("map-maker-__VERSION__"));
  assert.ok(fullInstall.store.has("other-cache"));

  const xlsxFetch = fullInstall.dispatchFetch({ url: "https://example.test/assets/vendor/xlsx-0.20.3.min.js", method: "GET", mode: "same-origin" });
  assert.equal(xlsxFetch.responded, true);
  assert.deepEqual(await xlsxFetch.responsePromise, { source: "cache", url: "assets/vendor/xlsx-0.20.3.min.js" });

  const csvFetch = fullInstall.dispatchFetch({ url: "https://example.test/src/csv.js", method: "GET", mode: "same-origin" });
  assert.equal(csvFetch.responded, true);
  assert.deepEqual(await csvFetch.responsePromise, { source: "cache", url: "src/csv.js" });

  const workerFetch = fullInstall.dispatchFetch({ url: "https://example.test/src/data-import-worker.js", method: "GET", mode: "same-origin" });
  assert.equal(workerFetch.responded, true);
  assert.deepEqual(await workerFetch.responsePromise, { source: "cache", url: "src/data-import-worker.js" });
  assert.equal(fullInstall.fallbackFetches.length, 0, "precached worker and dependencies must not hit the network");

  const navFetch = fullInstall.dispatchFetch({ url: "https://example.test/?view=cebu", method: "GET", mode: "navigate" });
  assert.equal(navFetch.responded, true);
  assert.deepEqual(await navFetch.responsePromise, { source: "cache", url: "./" });

  const chunkReq = { url: "https://example.test/data/generated/barangays/0702200000.json", method: "GET", mode: "cors" };
  const chunkFetch = fullInstall.dispatchFetch(chunkReq);
  assert.equal(chunkFetch.responded, true);
  assert.deepEqual(await chunkFetch.responsePromise, { source: "network", url: chunkReq.url });
  assert.deepEqual(fullInstall.fallbackFetches, [chunkReq], "uncached detailed barangay chunk must fall back to network");

  assert.equal(fullInstall.matchCalls.at(-2).ignoreSearch, true, "navigation matches must ignore search params");
  assert.equal(fullInstall.matchCalls.at(-1).ignoreSearch, false, "asset matches must preserve search semantics");

  assert.equal(fullInstall.dispatchFetch({ url: "https://example.test/api", method: "POST", mode: "cors" }).responded, false);
  assert.equal(fullInstall.dispatchFetch({ url: "https://gibs.earthdata.nasa.gov/tile.png", method: "GET", mode: "cors" }).responded, false);

  console.log("Service worker precache regression passed: import worker and dependencies cached, detailed chunks excluded");
}

// Data coverage summary, exact value provenance, missing-table filter jump, and copyable source note.
await vm.runInContext(`
(async () => {
  const saved = {
    boundarySource: state.boundarySource,
    level: state.level,
    scopeId: state.scopeId,
    mapMode: state.mapMode,
    builtInData: state.builtInData,
    rate: state.rate,
    keyColumn: state.keyColumn,
    valueColumn: state.valueColumn,
    importedRows: state.importedRows,
    columns: state.columns,
    placeOverrides: state.placeOverrides,
    comparison: state.comparison,
    statisticLabel: state.statisticLabel,
    metricUnit: state.metricUnit,
    metricPeriod: state.metricPeriod,
    metricSource: state.metricSource,
    sourceNote: state.sourceNote
  };
  const savedGetVisibleFeatures = globalThis.getVisibleFeatures;
  const savedGetLevelFeatureIndex = globalThis.getLevelFeatureIndex;
  const savedGetFeatureIndex = globalThis.getFeatureIndex;
  const savedNavigator = globalThis.navigator;
  const savedTableFilter = dataWorkspace.tableFilter;
  const savedTablePage = dataWorkspace.tablePage;

  try {
    const syntheticFeatures = [
      { code: "0100000000", name: "Synthetic A", level: "region", regionCode: "0100000000", population: 100 },
      { code: "0200000000", name: "Synthetic B", level: "region", regionCode: "0200000000", population: 200 },
      { code: "0300000000", name: "Synthetic C", level: "region", regionCode: "0300000000", population: 300 },
      { code: "0400000000", name: "Synthetic D", level: "region", regionCode: "0400000000", population: 400 },
      { code: "0400000000", name: "Synthetic D (dup geometry)", level: "region", regionCode: "0400000000", population: 400 }
    ];
    const byCode = new Map(syntheticFeatures.map((feature) => [feature.code, feature]));
    globalThis.getVisibleFeatures = () => syntheticFeatures;
    globalThis.getLevelFeatureIndex = () => ({ features: syntheticFeatures, byCode });
    globalThis.getFeatureIndex = () => ({ features: syntheticFeatures, byCode, allByCode: byCode });

    const originalSourceNote = "User custom source note";
    Object.assign(state, {
      boundarySource: "fixture",
      level: "region",
      scopeId: "PH",
      mapMode: "statistics",
      builtInData: "",
      rate: "none",
      keyColumn: "psgc_code",
      valueColumn: "value",
      columns: ["psgc_code", "value"],
      importedRows: [
        { psgc_code: "0100000000", value: "0" },
        { psgc_code: "0200000000", value: "42.5" },
        { psgc_code: "0300000000", value: "" }
      ],
      placeOverrides: {
        "0400000000": { value: "15" },
        "0200000000": { label: "Label-only edit" }
      },
      comparison: { enabled: false, baselineColumn: "", currentColumn: "", method: "absolute", baselinePeriod: "", currentPeriod: "" },
      statisticLabel: "Synthetic metric",
      metricUnit: "cases",
      metricPeriod: "2026",
      metricSource: "Synthetic fixture",
      sourceNote: originalSourceNote
    });

    const join = buildJoin();
    assert.equal(join.valueSourceByCode.get("0100000000"), "imported", "zero imported value must keep imported provenance");
    assert.equal(join.valueSourceByCode.get("0200000000"), "imported", "label-only override must not rewrite imported provenance");
    assert.equal(join.valueSourceByCode.get("0300000000"), undefined, "blank cell must remain missing with no provenance");
    assert.equal(join.valueSourceByCode.get("0400000000"), "manual", "manual override value must record manual provenance");

    const coverage = summarizeStatisticCoverage(syntheticFeatures, join);
    assert.equal(coverage.total, 4, "duplicate geometry records must count once");
    assert.equal(coverage.mapped, 3, "zero must be counted as mapped numeric value");
    assert.equal(coverage.zeroCount, 1);
    assert.equal(coverage.missing, 1);
    assert.equal(coverage.coveragePercent, 75);
    assert.equal(coverage.provenanceRecorded, true);
    assert.deepEqual(coverage.sources, { builtIn: 0, imported: 2, manual: 1, unrecorded: 0 });

    renderDataCoverage(join);
    assert.equal(document.getElementById("dataCoverageSection").hidden, false);
    assert.match(document.getElementById("dataCoverageMetrics").innerHTML, /<dt>Mapped<\\/dt><dd>3<\\/dd>.*<dt>Missing<\\/dt><dd>1<\\/dd>.*<dt>Coverage<\\/dt><dd>75.0%<\\/dd>/);
    assert.match(document.getElementById("dataCoverageDetailsText").textContent, /1 zero value counted as mapped/);
    assert.match(document.getElementById("dataCoverageProvenance").textContent, /2 imported · 1 manual/);
    assert.equal(document.getElementById("showMissingInTableButton").hidden, false);
    assert.equal(document.getElementById("showMissingInTableButton").textContent, "Show 1 missing in table");

    const noteText = document.getElementById("coverageNoteText").value;
    assert.match(noteText, /3\\/4 numeric mapped \\(75.0%, including 1 zero\\), 1 missing\\./);
    assert.match(noteText, /2 imported · 1 manual/);
    assert.match(noteText, /Period: 2026\\./);
    assert.match(noteText, /Source: Synthetic fixture\\./);
    assert.match(noteText, /Sample demonstration shapes\\./);
    assert.equal(state.sourceNote, originalSourceNote, "generating coverage note must never mutate state.sourceNote");

    // Verify built-in provenance + manual override precedence.
    state.builtInData = "population";
    state.importedRows = [];
    state.placeOverrides = { "0100000000": { value: "0" } };
    const builtInJoin = buildJoin();
    const builtInCoverage = summarizeStatisticCoverage(syntheticFeatures, builtInJoin);
    assert.equal(builtInCoverage.mapped, 4);
    assert.equal(builtInCoverage.zeroCount, 1);
    assert.equal(builtInCoverage.missing, 0);
    assert.equal(builtInCoverage.sources.builtIn, 3);
    assert.equal(builtInCoverage.sources.manual, 1);
    renderDataCoverage(builtInJoin);
    assert.equal(document.getElementById("showMissingInTableButton").hidden, true);
    assert.match(document.getElementById("dataCoverageProvenance").textContent, /3 built-in · 1 manual/);

    // Verify unrecorded provenance is reported honestly without guessing.
    const unrecordedJoin = { valueByCode: new Map([["0100000000", 0], ["0200000000", 12]]) };
    const unrecordedCoverage = summarizeStatisticCoverage(syntheticFeatures, unrecordedJoin);
    assert.equal(unrecordedCoverage.provenanceRecorded, false);
    assert.equal(formatCoverageProvenance(unrecordedCoverage), "Value provenance: not recorded.");
    renderDataCoverage(unrecordedJoin);
    assert.match(document.getElementById("coverageNoteText").value, /Value provenance: not recorded\\./);

    // Verify jump-to-missing reuses existing table filter and opens table details.
    const details = document.getElementById("dataTableDetails");
    const filter = document.getElementById("dataTableFilter");
    const tableView = document.getElementById("tableView");
    tableView.hidden = true;
    details.open = false;
    dataWorkspace.tablePage = 3;
    dataWorkspace.tableFilter = "all";
    filter.value = "all";
    let focusedFilter = false;
    filter.focus = () => { focusedFilter = true; };
    showMissingValuesInTable();
    assert.equal(dataWorkspace.tableFilter, "missing");
    assert.equal(dataWorkspace.tablePage, 0);
    assert.equal(filter.value, "missing");
    assert.equal(details.open, true);
    assert.equal(focusedFilter, true);

    // Verify copy note handles both unavailable clipboard and successful copy.
    globalThis.navigator = {};
    assert.equal(await copyCoverageNote(), false);
    assert.match(document.getElementById("coverageNoteStatus").textContent, /Could not copy/);
    let copied = "";
    globalThis.navigator = { clipboard: { async writeText(text) { copied = text; } } };
    assert.equal(await copyCoverageNote(), true);
    assert.equal(copied, document.getElementById("coverageNoteText").value);
    assert.match(document.getElementById("coverageNoteStatus").textContent, /copied/i);

    // Categories mode hides statistic coverage section.
    state.mapMode = "categories";
    renderDataCoverage(builtInJoin);
    assert.equal(document.getElementById("dataCoverageSection").hidden, true);
  } finally {
    Object.assign(state, saved);
    globalThis.getVisibleFeatures = savedGetVisibleFeatures;
    globalThis.getLevelFeatureIndex = savedGetLevelFeatureIndex;
    globalThis.getFeatureIndex = savedGetFeatureIndex;
    globalThis.navigator = savedNavigator;
    dataWorkspace.tableFilter = savedTableFilter;
    dataWorkspace.tablePage = savedTablePage;
  }
  console.log("Data coverage passed: numeric/zero/missing counts, exact provenance, unrecorded fallback, table jump, and copyable note");
})()
`, context);
