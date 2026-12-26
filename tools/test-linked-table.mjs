import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const controls = new Map();
function getElementById(id) {
  if (!controls.has(id)) controls.set(id, { addEventListener(type, listener) { this[type] = listener; } });
  return controls.get(id);
}
const filter = getElementById("dataTableFilter"), search = getElementById("dataTableSearch");
const order = getElementById("dataTableOrder");
const orderOptions = read("../index.html").match(/<select id="dataTableOrder">(.+?)<\/select>/)[1];
assert.deepEqual(Array.from(orderOptions.matchAll(/value="([^"]+)"/g), match => match[1]), ["map", "name-asc", "name-desc", "code-asc", "code-desc"]);
const sortBy = value => { order.value = value; order.change({ target: order }); };
const table = getElementById("linkedDataTable"), reset = getElementById("dataTableReset");
const options = read("../index.html").match(/<select id="dataTableFilter">(.+?)<\/select>/)[1];
filter.options = Array.from(options.matchAll(/value="(\w+)">([^<]+)/g), ([, value, textContent]) => ({ value, textContent }));
const features = Array.from({ length: 52 }, (_, i) => ({ name: "Zindle " + i, code: "Q" + i, parent: i < 3 ? "Vexford" : "Quibble" }));
features[0].name = "Zindle";
features[1].name = features[2].name = "Avyra";
features.push({ ...features[0] });
const source = structuredClone(features);
const state = { selectedCode: "Q1", placeOverrides: {}, categoryGroups: [], placeCategories: { Q2: "a", Q1: "" } };
const join = { valueByCode: new Map([["Q0", 0], ["Q2", 9], ["outside", 1]]), importedRowByCode: new Map() };
const context = vm.createContext({
  document: { getElementById }, state, getVisibleFeatures: () => features, buildJoin: () => join,
  featurePath: feature => feature.parent, clamp: (n, min, max) => Math.max(min, Math.min(max, n)),
  escapeAttr: String, escapeHtml: String, formatNumber: String
});
vm.runInContext(read("../src/data-workspace.js"), context);
context.bindDataWorkspaceEvents();
const select = value => { filter.value = value; filter.change({ target: filter }); };
const find = value => { search.value = value; search.input({ target: search }); };
const counts = () => filter.options.map(option => option.label);
const status = () => getElementById("dataTableStatus").textContent;
const codes = () => Array.from(table.innerHTML.matchAll(/data-select-data-place="(.*?)"/g), match => match[1]);

context.renderLinkedDataTable();
assert.deepEqual(counts(), ["All places (52)", "Mapped (2)", "Missing (50)", "Selected place (1)"]);
assert.equal(codes().length, 20);
getElementById("dataTableNext").click();
assert.equal(codes()[0], "Q20");
sortBy("code-desc");
assert.deepEqual(codes(), Array.from({ length: 20 }, (_, i) => "Q" + (51 - i)));
assert.match(status(), /page 1 of 3/);
getElementById("dataTableNext").click();
assert.equal(codes()[0], "Q31");
sortBy("code-asc");
assert.deepEqual(codes(), Array.from({ length: 20 }, (_, i) => "Q" + i));
find("Vexford");
sortBy("name-asc");
assert.deepEqual(codes(), ["Q1", "Q2", "Q0"]);
sortBy("name-desc");
assert.deepEqual(codes(), ["Q0", "Q1", "Q2"]);
select("mapped");
sortBy("name-asc");
assert.deepEqual(codes(), ["Q2", "Q0"]);
assert.deepEqual(counts(), ["All places (3)", "Mapped (2)", "Missing (1)", "Selected place (1)"]);
assert.equal(state.selectedCode, "Q1");
assert.deepEqual(features, source);
sortBy("map");
assert.deepEqual(codes(), ["Q0", "Q2"]);
find(" VEXford ");
for (const [value, expected] of Object.entries({ all: ["Q0", "Q1", "Q2"], mapped: ["Q0", "Q2"], missing: ["Q1"], selected: ["Q1"] })) {
  select(value);
  assert.deepEqual(codes(), expected);
  assert.deepEqual(counts(), ["All places (3)", "Mapped (2)", "Missing (1)", "Selected place (1)"]);
}
find("Q0");
assert.equal(counts()[3], "Selected place (0)");
assert.match(status(), /No selected place/);
assert.ok(getElementById("dataTableNext").disabled && getElementById("dataTablePrevious").disabled);
find("Flumpton");
assert.match(status(), /match your search/);
assert.ok(counts().every(label => label.endsWith("(0)")));
assert.equal(reset.hidden, false);
search.focus = () => { search.focused = true; };
getElementById("tableView").hidden = false;
sortBy("code-desc");
reset.click();
assert.equal(order.value, "code-desc");
assert.equal(codes()[0], "Q51");
sortBy("map");
assert.equal(codes()[0], "Q0");
assert.ok(search.focused && reset.hidden);
assert.equal(search.value, "");
assert.equal(filter.value, "all");
assert.equal(codes().length, 50);
assert.equal(state.selectedCode, "Q1");

find("Vexford");
select("mapped");
state.mapMode = "categories";
context.renderLinkedDataTable();
assert.deepEqual(codes(), ["Q2"]);
assert.equal(counts()[2], "Missing (2)");
state.mapMode = "statistics";
state.comparison = { enabled: true, baselineColumn: "a", currentColumn: "b" };
join.valueByCode.delete("Q2");
join.importedRowByCode.set("Q2", { a: "0", b: "9" });
context.renderLinkedDataTable();
assert.deepEqual(codes(), ["Q0"]);
assert.equal(counts()[1], "Mapped (1)");
state.comparison.enabled = false;
context.renderLinkedDataTable();
Object.defineProperty(table, "innerHTML", { set() { assert.fail("Unchanged refresh replaced the editable inputs"); } });
context.renderLinkedDataTable();
sortBy("name-desc");
console.log("Linked table filter and ordering checks passed.");
