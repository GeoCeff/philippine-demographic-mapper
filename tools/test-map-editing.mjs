import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const features = [
  { code: "a", name: "Alpha", regionCode: "r1", bounds: { minX: 1, minY: 1, maxX: 3, maxY: 3 } },
  { code: "a", name: "Alpha island", regionCode: "r1", bounds: { minX: 3, minY: 1, maxX: 5, maxY: 3 } },
  { code: "b", name: "Beta", regionCode: "r2", bounds: { minX: 6, minY: 6, maxX: 8, maxY: 8 } },
  { code: "c", name: "Gamma", regionCode: "r2", bounds: { minX: 19, minY: 19, maxX: 21, maxY: 21 } }
];
const state = { boundarySource: "fixture", scopeId: "PH", level: "province", mapMode: "categories", hiddenCodes: [], isolatedCodes: null, isolationLevel: null, categoryGroups: [{ id: "group-1", name: "Priority", color: "#123456" }], placeCategories: {}, importedRows: [{ psgc_code: "a", value: "0" }], placeOverrides: { b: { value: "42" } }, highlightColor: "#ff0000", borderWidth: 0.5 };
const workspaceUi = { activeCategoryId: "group-1", categoryPaint: false }, layoutEditor = { enabled: false };
const handlers = new Map(), captures = new Set();
const el = { mapSvg: {
  querySelector() { return { focus() {} }; },
  addEventListener(type, listener, options) { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push({ listener, options }); },
  appendChild() {}, setPointerCapture(id) { captures.add(id); }, hasPointerCapture(id) { return captures.has(id); }, releasePointerCapture(id) { captures.delete(id); }
}, bulkPlaceFilter: { value: "" } };
let renders = 0, queued = 0, flushed = [];
const context = vm.createContext({ state, workspaceUi, layoutEditor, el, console, Map, Set, Math, Number, String,
  getVisibleFeatures: () => features,
  featureByCode: (code) => features.find((feature) => feature.code === code),
  featurePath: (feature) => feature.regionCode,
  categoryForPlace: (code) => state.categoryGroups.find((group) => group.id === state.placeCategories[code]),
  assignPlaceCategory(code, id) { if (id) state.placeCategories[code] = id; else delete state.placeCategories[code]; queued++; return true; },
  setCategoryPaint(enabled) { workspaceUi.categoryPaint = enabled; },
  setLayoutEditMode(enabled) { layoutEditor.enabled = enabled; },
  render() { renders++; },
  queueProjectSession() { queued++; },
  async flushProjectSession() { flushed.push(JSON.stringify({ categories: state.placeCategories, hidden: state.hiddenCodes, isolated: state.isolatedCodes })); },
  cachedFeatureGeometry: (feature) => ({ bounds: feature.bounds }),
  mapGeometryPath: (feature) => feature.code,
  mapPointFromClient: (x, y) => ({ x, y }),
  createSvgElement(tag, attrs) { return { tag, attrs, setAttribute(key, value) { attrs[key] = value; }, remove() { this.removed = true; } }; }
});
vm.runInContext(await readFile("src/map-editing.js", "utf8"), context, { filename: "src/map-editing.js" });
const editing = vm.runInContext("mapEditing", context);
context.syncMapEditingControls = () => {};
const plain = (value) => JSON.parse(JSON.stringify(value));
const statistics = JSON.stringify({ rows: state.importedRows, overrides: state.placeOverrides });

assert.equal(context.filterVisibleMapFeatures(features), features, "unfiltered rendering must preserve the cached feature-array identity");
state.hiddenCodes = ["a"];
let visible = context.filterVisibleMapFeatures(features);
assert.deepEqual(visible.map((feature) => feature.code), ["b", "c"], "hiding a code hides every repeated geometry record");
assert.equal(context.filterVisibleMapFeatures(features), visible, "unchanged filters must preserve the national spatial-index input");
state.isolatedCodes = []; state.isolationLevel = "province";
assert.equal(context.filterVisibleMapFeatures(features).length, 0, "an empty isolation explicitly hides everything");
state.isolationLevel = "barangay";
assert.equal(context.filterVisibleMapFeatures(features).length, 2, "isolation must not blank unrelated map levels");
state.hiddenCodes = []; state.isolatedCodes = null; state.isolationLevel = null;

context.setBulkSelection(["a", "a", "b"]);
assert.equal(editing.selectedCodes.size, 2, "duplicate geometry records represent one selected place");
renders = 0; queued = 0; flushed = [];
await context.assignBulkCategory("group-1");
assert.deepEqual(plain(state.placeCategories), { a: "group-1", b: "group-1" });
assert.equal(renders, 1); assert.equal(queued, 1); assert.equal(flushed.length, 2, "one bulk operation has one flush before and one after its atomic mutation");
await context.editBulkVisibility("hide"); assert.deepEqual(plain(state.hiddenCodes), ["a", "b"]);
await context.editBulkVisibility("isolate"); assert.deepEqual(plain(state.isolatedCodes), ["a", "b"]);
assert.equal(context.filterVisibleMapFeatures(features).length, 0);
await context.editBulkVisibility("restore");
assert.equal(context.filterVisibleMapFeatures(features).length, 3);
await context.editBulkVisibility("all"); assert.equal(context.filterVisibleMapFeatures(features), features);
await context.assignBulkCategory(null); assert.deepEqual(plain(state.placeCategories), {});
el.bulkPlaceFilter.value = "r1"; assert.equal(context.filteredBulkPlaces().length, 1, "parent-context list filtering deduplicates repeated records");
el.bulkPlaceFilter.value = "beta"; assert.equal(context.filteredBulkPlaces()[0].code, "b");

context.setMapEditingTool("inspect"); assert.equal(context.applyMapEditingTool(features[0], { type: "click" }), false);
context.setMapEditingTool("select"); context.applyMapEditingTool(features[2], { type: "click" });
assert.equal(editing.selectedCodes.has("b"), false, "selection clicks toggle membership without editing statistics");
context.setMapEditingTool("paint"); context.applyMapEditingTool(features[0], { type: "keydown" });
assert.equal(state.placeCategories.a, "group-1");
context.setMapEditingTool("erase"); context.applyMapEditingTool(features[0], { type: "click" }); assert.equal(state.placeCategories.a, undefined);
state.placeCategories.b = "group-1";
context.setMapEditingTool("eyedropper"); context.applyMapEditingTool(features[2], { type: "click" }); assert.equal(editing.tool, "paint");
context.setMapEditingTool("eyedropper"); context.applyMapEditingTool(features[0], { type: "click" }); assert.equal(editing.tool, "inspect", "picking an unassigned place never invents a category");
state.mapMode = "statistics"; context.setMapEditingTool("paint"); assert.equal(editing.tool, "inspect"); state.mapMode = "categories";
assert.equal(JSON.stringify({ rows: state.importedRows, overrides: state.placeOverrides }), statistics);

context.bindMapSelectionGestures();
function event(type, x, y, extra = {}) {
  const input = { type, pointerId: 1, button: 0, isPrimary: true, clientX: x, clientY: y, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...extra };
  for (const { listener } of handlers.get(type) || []) listener(input);
  return input;
}
context.setMapEditingTool("rectangle");
assert.equal(event("pointerdown", 0, 0).stopped, true, "area selection must intercept native pan handlers");
assert(captures.has(1));
assert.equal(event("wheel", 0, 0).prevented, true, "zoom must not change the camera in the middle of an area gesture");
event("pointermove", 10, 10); event("pointerup", 10, 10);
assert.deepEqual([...editing.selectedCodes], ["a", "b"]);
assert.equal(captures.size, 0);
assert.equal(context.consumeMapEditingClick({ type: "click" }), true); assert.equal(context.consumeMapEditingClick({ type: "click" }), false);
event("pointerdown", 0, 0); event("pointermove", 10, 10); event("pointerup", 10, 10);
assert.equal(editing.suppressClick, true);
context.setBulkSelection([]);
assert.equal(context.consumeMapEditingClick({ type: "click" }), false, "a deliberate sidebar selection action must clear stale trailing-click suppression");
context.setMapEditingTool("lasso"); event("pointerdown", 0, 0); event("pointermove", 10, 0); event("pointermove", 0, 10); event("pointerup", 0, 10);
assert.equal(editing.suppressClick, true);
context.setMapEditingTool("inspect"); context.setMapEditingTool("eyedropper");
workspaceUi.activeCategoryId = "previous-category";
assert.equal(context.consumeMapEditingClick({ type: "click" }), false, "a deliberate tool switch must not consume the first click on the new tool");
context.applyMapEditingTool(features[2], { type: "click" });
assert.equal(workspaceUi.activeCategoryId, "group-1", "the first eyedropper click after lasso/tool switching must pick the actual category");
context.setMapEditingTool("inspect"); editing.suppressClick = true;
event("pointerdown", 7, 7);
assert.equal(context.consumeMapEditingClick({ type: "click" }), false, "a new physical press must not inherit suppression from an earlier gesture");
context.setMapEditingTool("lasso"); event("pointerdown", 0, 0); event("pointermove", 10, 0); event("pointermove", 0, 10); event("pointerup", 0, 10);
assert.deepEqual([...editing.selectedCodes], ["a"]);
event("pointerdown", 20, 20); event("pointermove", 30, 30); event("pointercancel", 30, 30);
assert.deepEqual([...editing.selectedCodes], ["a"], "cancellation must preserve the previous selection");
const outlineTarget = { children: [], querySelectorAll() { return []; }, appendChild(node) { this.children.push(node); } };
context.appendMapEditingSelection(outlineTarget, features);
assert.equal(outlineTarget.children.length, 1); assert.equal(outlineTarget.children[0].attrs["data-editor-only"], "true");
assert.equal(outlineTarget.children[0].attrs.d, "a a", "selection outlines preserve repeated geometry and stay separate from map fills");
context.mapSpatialIndex = {}; context.batchedViewport = { minX: 0, minY: 0, maxX: 10, maxY: 10 }; context.mapViewBox = [0, 0, 5, 5];
context.setBulkSelection(["a", "b", "c"]);
outlineTarget.children = []; context.appendMapEditingSelection(outlineTarget, features);
assert.equal(outlineTarget.children[0].attrs.d, "a a b", "batch outlines include the buffered area so a small pan reveals already-selected places");
editing.suppressClick = true;
context.resetMapEditing(); assert.equal(editing.tool, "inspect"); assert.equal(editing.selectedCodes.size, 0); assert.equal(editing.suppressClick, false, "reset must clear gesture click suppression");
for (const invalidation of ["new", "scope", "scope-roundtrip"]) {
  let release;
  const pendingSave = new Promise((resolve) => { release = resolve; });
  let saveCalls = 0;
  context.flushProjectSession = async () => { saveCalls++; await pendingSave; };
  state.scopeId = "PH"; state.hiddenCodes = []; context.setBulkSelection(["a"]);
  const pendingBulk = context.editBulkVisibility("hide");
  await Promise.resolve();
  if (invalidation === "new") context.resetMapEditing();
  else state.scopeId = "OTHER";
  if (invalidation === "scope-roundtrip") { context.setBulkSelection(["b"]); state.scopeId = "PH"; context.setBulkSelection(["a"]); }
  await context.editBulkVisibility("hide");
  assert.equal(saveCalls, 1, "a concurrent bulk action must not start another mutation while a recovery flush is pending");
  release(); await pendingBulk;
  assert.deepEqual(plain(state.hiddenCodes), [], `a delayed bulk edit must not mutate a different map after ${invalidation}`);
}
state.scopeId = "PH"; context.resetMapEditing();

const prevQueryAll = el.mapSvg.querySelectorAll;
const prevFitMapButton = el.fitMapButton;
const prevMapToolSelect = el.mapToolSelect;
const prevRender = context.render;
try {
  const makeFeatureNode = (code, tabindex, { role = "button", hidden = false, hiddenAttr = false, ariaHidden = null } = {}) => {
    const attrs = { "data-code": code, tabindex: String(tabindex) };
    if (role) attrs.role = role;
    if (hiddenAttr) attrs.hidden = "";
    if (ariaHidden !== null) attrs["aria-hidden"] = ariaHidden;
    const node = {
      attrs, hidden, disabled: false, isConnected: true, focused: false,
      getAttribute(key) { return Object.hasOwn(this.attrs, key) ? this.attrs[key] : null; },
      setAttribute(key, value) { this.attrs[key] = String(value); },
      closest() { return null; },
      getClientRects() { return this.hidden || Object.hasOwn(this.attrs, "hidden") ? [] : [{}]; },
      focus() { this.focused = true; }
    };
    return node;
  };
  let renderedNodes = [];
  el.mapSvg.querySelectorAll = (selector) => selector === ".map-feature" ? renderedNodes : [];
  el.fitMapButton = { hidden: false, disabled: false, isConnected: true, focused: false, getAttribute: () => null, closest: () => null, getClientRects: () => [{}], focus() { this.focused = true; } };
  el.mapToolSelect = undefined;

  context.setMapEditingTool("paint");
  renderedNodes = [
    makeFeatureNode("a", 0, { role: null }),
    makeFeatureNode("a", 0, { hidden: true }),
    makeFeatureNode("a", -1, { ariaHidden: "true" }),
    makeFeatureNode("b", 0, { role: "button" }),
    makeFeatureNode("a", -1, { role: "button" })
  ];
  context.render = () => {};
  context.applyMapEditingTool(features[0], { type: "keydown" });
  assert.equal(renderedNodes[4].focused, true, "keyboard editing must refocus the visible non-island boundary");
  assert.deepEqual(renderedNodes.map((n) => n.getAttribute("tabindex")), ["-1", "-1", "-1", "-1", "0"], "exactly one roving tabindex=0 must remain after keyboard editing");
  assert.equal(renderedNodes[0].focused, false);
  assert.equal(renderedNodes[1].focused, false);
  assert.equal(renderedNodes[2].focused, false);

  renderedNodes = [
    makeFeatureNode("a", 0, { role: null }),
    makeFeatureNode("a", -1, { hiddenAttr: true }),
    makeFeatureNode("b", -1, { role: "button" })
  ];
  context.applyMapEditingTool(features[0], { type: "keydown" });
  assert.equal(renderedNodes[2].focused, true, "when edited code only has hidden/island nodes, focus must move to a visible boundary");
  assert.deepEqual(renderedNodes.map((n) => n.getAttribute("tabindex")), ["-1", "-1", "0"]);

  renderedNodes = [
    makeFeatureNode("a", 0, { role: null }),
    makeFeatureNode("a", -1, { hidden: true })
  ];
  el.fitMapButton.focused = false;
  context.applyMapEditingTool(features[0], { type: "keydown" });
  assert.equal(el.fitMapButton.focused, true, "when no boundary is focusable, keyboard editing must fall back to a visible map control");
  assert.deepEqual(renderedNodes.map((n) => n.getAttribute("tabindex")), ["-1", "-1"]);
} finally {
  el.mapSvg.querySelectorAll = prevQueryAll;
  el.fitMapButton = prevFitMapButton;
  el.mapToolSelect = prevMapToolSelect;
  context.render = prevRender;
  context.resetMapEditing();
}
console.log("Map editing passed: atomic bulk changes, level-aware visibility/recovery, scoped lists, explicit tools, rectangle/lasso, pan safety, editor-only outlines and keyboard boundary focus");
