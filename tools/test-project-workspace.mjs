import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const context = vm.createContext({ assert, console, Blob, crypto: { getRandomValues: (list) => { for (let index = 0; index < list.length; index++) list[index] = Math.floor(Math.random() * 2 ** 32); return list; } }, document: { addEventListener() {} } });
for (const file of ["data", "state", "utils", "place-changes", "csv", "matching", "classification", "export", "project-workspace"]) vm.runInContext(await readFile(`src/${file}.js`, "utf8"), context);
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
    if (!controls.has(id)) controls.set(id, { id, value: "", files: [], textContent: "", innerHTML: "", hidden: false, disabled: false, dataset: {}, handlers: {}, open: false,
      addEventListener(type, handler) { this.handlers[type] = handler; }, click() {}, showModal() { this.open = true; }, close() { this.open = false; },
      focus() { focused = id; }, querySelector() { return null; }, querySelectorAll() { return id === "localMapsList" ? cardNodes() : []; } });
    return controls.get(id);
  }
};
let focused = "";
const inputs = new Map();
// Just enough of a card for the handlers: its key, buttons and name field, read from the markup that was drawn.
function cardNodes() {
  const markup = controls.get("localMapsList").innerHTML;
  return [...markup.matchAll(/<li [^>]*data-map-key="([^"]+)"[\s\S]*?<\/li>/g)].map(([text, key]) => ({
    dataset: { mapKey: key }, text, scrollIntoView() {},
    querySelector(selector) {
      if (selector === ".local-map-name") { if (!inputs.has(key)) inputs.set(key, { value: "" }); return inputs.get(key); }
      const action = /data-map-action="([\w-]+)"/.exec(selector)[1], button = text.match(new RegExp(`<button[^>]*data-map-action="${action}"[^>]*>`))?.[0];
      return button ? { disabled: / disabled/.test(button), setAttribute() {}, focus() { focused = `${action}@${key}`; } } : null;
    }
  }));
}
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

// My maps, with made-up projects in a store that only exists here.
const inApp = (code) => vm.runInContext(code, context);
const makePayload = (changes = {}) => ({ version: 3, state: { ...JSON.parse(inApp("JSON.stringify(PROJECT_STATE_DEFAULTS)")), ...changes } });
const store = new Map();
let failing = "", downloaded = null, answer = true, opened = null, asked = 0;
context.recoveryStore = async (action, value, key = "recovery") => {
  if (failing === action) throw Object.assign(new Error("Synthetic storage failure"), { name: failing === "put" ? "QuotaExceededError" : "Error" });
  if (action === "list") return [...store].filter(([id]) => id.startsWith("map:")).map(([id, saved]) => ({ key: id, value: structuredClone(saved) }));
  if (action === "get") return structuredClone(store.get(key));
  if (action === "put") { store.set(key, JSON.parse(JSON.stringify(value))); return key; }
  store.delete(key);
};
context.downloadBlob = (blob, name) => { downloaded = { blob, name }; };
context.confirmDataReplacement = async () => { asked++; return answer; };
context.openProjectSettings = (loaded) => { opened = loaded.settings.projectName; };
context.onProjectLoaded = () => {};

const code = "0702200000";
store.set("recovery", { payload: makePayload(), updatedAt: "2026-01-01T00:00:00.000Z" });
store.set("map:1700000000000", { name: "Cebú clinics", updatedAt: "2026-03-01T00:00:00.000Z", payload: makePayload({ projectName: "Clinics", mapMode: "categories", level: "city", categoryGroups: [{ id: "group-1", name: "North", color: "#112233" }, { id: "group-2", name: "Unused", color: "#445566" }], placeCategories: { [code]: "group-1" } }) });
store.set("map:1700000000001", { name: "Map 10", updatedAt: "2026-02-01T00:00:00.000Z", payload: makePayload({ projectName: "Ten", statisticLabel: "Households", metricPeriod: "2025", columns: ["psgc_code", "value"], importedRows: [{ psgc_code: code, value: "0" }] }) });
store.set("map:1700000000002", { name: "Map 9 <b>", updatedAt: "2026-04-01T00:00:00.000Z", payload: makePayload({ projectName: "Nine", boundarySource: "fixture", scopeId: "REG-07" }) });
store.set("map:1700000000003", null);
store.set("map:1700000000004", { name: 42, payload: { version: 99 } });

const dialog = controls.get("localMapsDialog"), list = controls.get("localMapsList"), count = controls.get("localMapsCount"), status = controls.get("localMapsStatus"), message = controls.get("localMapsMessage"), search = controls.get("localMapsSearch"), sort = controls.get("localMapsSort"), save = controls.get("saveLocalMapButton");
const names = () => cardNodes().map(({ text }) => text.match(/class="local-map-name"[^>]*value="([^"]*)"/)[1]);
const card = (key) => cardNodes().find((node) => node.dataset.mapKey === key)?.text || "";
const press = (action, key, detail = 1) => { const button = { disabled: false, dataset: { mapAction: action }, closest: (selector) => selector === "[data-map-key]" ? { dataset: { mapKey: key } } : button }; return list.handlers.click({ target: button, detail }); };
const type = (text) => { search.value = text; search.handlers.input(); };
const rename = (key, value) => { const input = { value, closest: (selector) => selector === "[data-map-key]" ? { dataset: { mapKey: key } } : input }; inputs.set(key, input); return list.handlers.change({ target: input }).then(() => input.value); };

await controls.get("localMapsButton").handlers.click();
assert(dialog.open); assert.equal(count.textContent, "5 saved maps", "the recovery copy is not a saved map");
assert.deepEqual(names(), ["Map 9 &lt;b&gt;", "Cebú clinics", "Map 10", "Untitled map", "Untitled map"], "newest first, unknown save times last, names escaped");
assert.match(card("map:1700000000000"), /Categories<\/span><span>Philippines \/ City \/ municipality/);
assert.match(card("map:1700000000000"), /1 category · 1 place assigned/); assert(!card("map:1700000000000").includes("#445566"), "unused groups are not presented as map colors");
assert.match(card("map:1700000000001"), /Households · 2025 · 1 imported row</);
assert.match(card("map:1700000000002"), /Central Visayas[\s\S]*Sample shapes[\s\S]*No statistics added yet/);
for (const key of ["map:1700000000003", "map:1700000000004"]) {
  assert.match(card(key), /cannot read this saved map/); assert.match(card(key), /Save time unknown/);
  assert.match(card(key), /data-map-action="open"[^>]* disabled/); assert.doesNotMatch(card(key), /data-map-action="delete"[^>]* disabled/);
}
sort.value = "oldest"; sort.handlers.change(); assert.deepEqual(names().slice(0, 3), ["Map 10", "Cebú clinics", "Map 9 &lt;b&gt;"]);
sort.value = "name"; sort.handlers.change(); assert.deepEqual(names().slice(0, 3), ["Cebú clinics", "Map 9 &lt;b&gt;", "Map 10"], "names sort by their numbers");
type("CEBU"); assert.deepEqual(names(), ["Cebú clinics"]); assert.equal(count.textContent, "1 of 5 saved maps");
type("<nothing>"); assert.equal(message.dataset.kind, "no-results"); assert.match(message.innerHTML, /&lt;nothing&gt;/); assert(list.hidden);
type("");

const original = JSON.stringify(store.get("map:1700000000000")), before = inApp("JSON.stringify(state)");
await Promise.all([press("duplicate", "map:1700000000000"), press("duplicate", "map:1700000000000")]);
assert.equal(store.size, 7, "a double click makes one copy");
await press("duplicate", "map:1700000000000");
const copies = [...store].filter(([, saved]) => /\(copy/.test(saved?.name));
assert.deepEqual(copies.map(([, saved]) => saved.name), ["Cebú clinics (copy)", "Cebú clinics (copy 2)"]);
assert.equal(JSON.stringify(store.get("map:1700000000000")), original, "duplicating never touches the original");
assert.deepEqual(copies[0][1].payload, store.get("map:1700000000000").payload);
assert.equal(focused, "duplicate@map:1700000000000"); assert.match(status.textContent, /copy 2.*did not change/);
await press("download", "map:1700000000000");
assert.equal(downloaded.name, "ceb-clinics.json"); assert.deepEqual(JSON.parse(await downloaded.blob.text()), store.get("map:1700000000000").payload);
assert.equal(inApp("JSON.stringify(state)"), before, "duplicate and download leave the open map alone"); assert.equal(asked, 0); assert.equal(opened, null);
assert.equal(inApp(`(() => { const now = Date.now; Date.now = () => 5; const keys = new Set(Array.from({ length: 500 }, newLocalMapKey)); Date.now = now; return [...keys].every((key) => key.startsWith("map:5-")) && keys.size; })()`), 500, "maps saved in the same millisecond keep separate keys");
assert.equal(inApp(`localMapCopyName("x".repeat(160), []).length`), 160);

await rename("map:1700000000001", "  Households 2025 "); assert.equal(store.get("map:1700000000001").name, "Households 2025"); assert.equal(store.get("map:1700000000001").updatedAt, "2026-02-01T00:00:00.000Z");
assert.equal(await rename("map:1700000000001", "   "), "Households 2025", "a blank name keeps the saved one");
failing = "put";
assert.equal(await rename("map:1700000000001", "Lost"), "Households 2025"); assert.match(status.textContent, /no storage space/); assert.equal(status.dataset.failed, "true");
const size = store.size; await press("duplicate", "map:1700000000001"); await save.handlers.click(); assert.equal(store.size, size); assert.match(status.textContent, /Could not save here.*Save project file/);
failing = "";

await press("confirm-delete", "map:1700000000002"); assert(store.has("map:1700000000002"), "deleting needs the first step");
press("delete", "map:1700000000002"); assert.equal(focused, "keep@map:1700000000002"); assert.match(card("map:1700000000002"), /Delete for good/);
await press("confirm-delete", "map:1700000000002", 2); assert(store.has("map:1700000000002"), "a double click cannot confirm");
press("keep", "map:1700000000002"); assert.equal(focused, "delete@map:1700000000002");
press("delete", "map:1700000000002"); await press("confirm-delete", "map:1700000000002"); assert(!store.has("map:1700000000002")); assert.match(focused, /^delete@map:170000000000[34]$/, "focus moves to the next card, which has no usable Open button here");

answer = false; await press("open", "map:1700000000000"); assert.equal(asked, 1); assert.equal(opened, null); assert(dialog.open, "cancelling returns to the library");
answer = true; await press("open", "map:1700000000000"); assert.equal(opened, "Clinics"); assert(!dialog.open);
type("no match"); await save.handlers.click(); assert.equal(search.value, "", "a new map is never hidden by an old search"); assert.match(status.textContent, /^Saved “Philippine map”/);

failing = "list"; await controls.get("localMapsButton").handlers.click();
assert.equal(message.dataset.kind, "error"); assert.match(message.innerHTML, /Synthetic storage failure[\s\S]*Try again/); assert(save.disabled); assert.equal(count.textContent, "");
failing = ""; for (const key of [...store.keys()]) if (key.startsWith("map:")) store.delete(key);
await message.handlers.click({ target: { closest: () => ({ dataset: { libraryAction: "retry" } }) } });
assert.equal(message.dataset.kind, "empty"); assert.equal(count.textContent, "0 saved maps"); assert(!save.disabled); assert(store.has("recovery"));
console.log("My maps passed: search, sorting, counts, saved metadata, damaged entries, separate copies, direct download, rename, two-step delete, guarded open and storage failures.");
