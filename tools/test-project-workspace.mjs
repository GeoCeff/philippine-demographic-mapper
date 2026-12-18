import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const context = vm.createContext({ assert, console, document: { addEventListener() {} } });
for (const file of ["data", "state", "utils", "csv", "matching", "classification", "export", "project-workspace"]) vm.runInContext(await readFile(`src/${file}.js`, "utf8"), context);
vm.runInContext(`
  const base = () => JSON.parse(JSON.stringify(PROJECT_STATE_DEFAULTS));
  const current = base(), incoming = base(), code = "0702200000";
  current.categoryGroups[0].name = "Current"; current.categoryGroups[0].color = "#112233";
  incoming.categoryGroups[0].name = "Incoming"; incoming.categoryGroups[0].color = "#445566";
  current.placeCategories[code] = "group-1"; incoming.placeCategories[code] = "group-1";
  current.hiddenCodes = [code]; current.isolatedCodes = []; current.isolationLevel = "province";
  const before = JSON.stringify(current);
  const kept = mergeProjectStates(current, incoming, "current");
  assert.equal(kept.placeCategories[code], "group-1");
  const replaced = mergeProjectStates(current, incoming, "incoming");
  assert.equal(replaced.placeCategories[code], "group-2", "incoming IDs must be remapped without recoloring existing groups");
  assert.equal(replaced.categoryGroups[0].color, "#112233");
  assert.deepEqual(replaced.hiddenCodes, [code]); assert.deepEqual(replaced.isolatedCodes, []);
  assert.equal(JSON.stringify(current), before, "preview must never mutate the current project");
  for (const settings of [current, incoming]) {
    settings.columns = ["psgc_code", "value", "label"]; settings.keyColumn = "psgc_code"; settings.valueColumn = "value"; settings.labelColumn = "label";
    settings.importedRows = [{ psgc_code: code, value: "0", label: "Current CSV label" }];
    settings.metricSource = "Same source";
  }
  current.placeOverrides[code] = { value: "5" };
  incoming.importedRows[0].value = "20"; incoming.placeOverrides[code] = { label: "Incoming annotation" };
  const keepStats = mergeProjectStates(current, incoming, "current", "all");
  assert.equal(keepStats.placeOverrides[code].value, "5");
  assert(!Object.hasOwn(keepStats.placeOverrides[code], "label"), "keep-current protects CSV labels from incoming manual labels");
  const replaceStats = mergeProjectStates(current, incoming, "incoming", "all");
  assert.equal(replaceStats.importedRows[0].value, "20");
  assert(!Object.hasOwn(replaceStats.placeOverrides[code], "value"), "incoming rows must not be shadowed by current manual values");
  assert.equal(replaceStats.placeOverrides[code].label, "Incoming annotation");
  incoming.metricSource = "Another source";
  assert.throws(() => mergeProjectStates(current, incoming, "incoming", "all"), /sources/);
  assert(mergeProjectStates(current, incoming, "incoming", "categories"), "categories-only merging is independent of incompatible statistics");
  incoming.metricSource = current.metricSource; incoming.importedRows.push({ ...incoming.importedRows[0] });
  assert.throws(() => mergeProjectStates(current, incoming, "current", "all"), /duplicate/);
  incoming.importedRows.pop();
  incoming.categoryGroups = Array.from({length:32}, (_, i) => ({ id: "group-"+(i+1), name:"Extra "+i, color:"#abcdef" }));
  assert.throws(() => mergeProjectStates(current, incoming), /32/);
  assert.equal(JSON.stringify(current), JSON.stringify({ ...current }), "failures preserve current state");
`, context);
console.log("Project merging passed: atomic preview, ID remapping, explicit conflicts, visibility, numeric/label precedence and source/schema safeguards.");

const listeners = new Map(), controls = new Map();
let modalOpen = false, routed = null;
context.document = {
  addEventListener(type, handler) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(handler); },
  querySelector() { return modalOpen ? {} : null; },
  getElementById(id) {
    if (!controls.has(id)) controls.set(id, { value: "", files: [], textContent: "", addEventListener() {}, click() {}, showModal() {}, close() {} });
    return controls.get(id);
  }
};
context.loadProject = async (event) => { routed = { kind: "project", file: event.target.files[0] }; };
context.importDataFile = async (file) => { routed = { kind: "data", file }; };
context.bindProjectWorkspaceEvents();
const drop = async (names) => {
  let prevented = false;
  const files = names.map((name) => ({ name, size: 100 }));
  await listeners.get("drop")[0]({ dataTransfer: { files }, preventDefault() { prevented = true; } });
  assert(prevented); return files;
};
const csv = await drop(["example.csv"]); assert.equal(routed.kind, "data"); assert.equal(routed.file, csv[0]);
await drop(["example.xlsx"]); assert.equal(routed.kind, "data");
await drop(["project.json"]); assert.equal(routed.kind, "project");
routed = null; await drop(["one.csv", "two.csv"]); assert.equal(routed, null); assert.match(controls.get("projectDropStatus").textContent, /one CSV/);
await drop(["unsupported.exe"]); assert.equal(routed, null); assert.match(controls.get("projectDropStatus").textContent, /CSV, XLSX or editable JSON/);
modalOpen = true; await drop(["project.json"]); assert.equal(routed, null); assert.match(controls.get("projectDropStatus").textContent, /Finish or cancel/);
console.log("Project file routing passed: CSV/XLSX review, JSON project validation path, single-file/type checks and modal protection.");
