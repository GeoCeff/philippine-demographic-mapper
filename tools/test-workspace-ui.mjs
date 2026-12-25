import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile("index.html", "utf8");
const ids = [...html.matchAll(/\sid=["']([^"']+)["']/g)].map((match) => match[1]);
assert.equal(new Set(ids).size, ids.length, "HTML controls must not duplicate IDs");
assert(html.indexOf('src="src/ui.js"') < html.indexOf('src="src/app.js"'), "workspace UI must load before app integration");

const nodes = [], byId = new Map(), media = { matches: false, addEventListener() {} };
function element(tag, attributes = {}) {
  const listeners = new Map();
  const node = {
    tag, attributes, dataset: {}, listeners, children: [], value: attributes.value || "", innerHTML: "", textContent: "",
    hidden: Object.hasOwn(attributes, "hidden"), disabled: false, open: false, isConnected: true,
    setAttribute(key, value) { this.attributes[key] = String(value); },
    getAttribute(key) { return this.attributes[key] ?? null; },
    removeAttribute(key) { delete this.attributes[key]; },
    appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
    replaceChildren(...children) {
      this.children.forEach((child) => { child.parentElement = null; });
      this.children = []; this.innerHTML = "";
      children.forEach((child) => this.appendChild(child));
    },
    addEventListener(type, listener, options = {}) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push({ listener, once: Boolean(options.once) });
    },
    querySelectorAll(selector) { return query(selector).filter((item) => { for (let parent = item.parentElement; parent; parent = parent.parentElement) if (parent === this) return true; return false; }); },
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
    closest(selector) { for (let item = this; item; item = item.parentElement) if (matches(item, selector)) return item; return null; },
    focus() { document.activeElement = this; },
    showModal() { this.open = true; },
    close(value = "") { this.returnValue = value; this.open = false; return emit(this, "close"); },
    getClientRects() { for (let item = this; item; item = item.parentElement) if (item.hidden) return []; return [{}]; }
  };
  for (const [key, value] of Object.entries(attributes)) {
    if (key.startsWith("data-")) node.dataset[key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
  }
  return node;
}
function matches(node, selector) {
  if (selector.startsWith("#")) return node.attributes.id === selector.slice(1);
  if (selector.startsWith(".")) return (node.attributes.class || "").split(/\s+/).includes(selector.slice(1));
  const attribute = /^\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]$/.exec(selector);
  if (attribute) return (Object.hasOwn(node.attributes, attribute[1]) || (attribute[1] === "inert" && node.inert)) && (attribute[2] === undefined || node.attributes[attribute[1]] === attribute[2]);
  return node.tag === selector;
}
function query(selector) {
  return nodes.filter((node) => selector.split(",").some((part) => {
    const pieces = part.trim().split(/\s+/);
    if (!matches(node, pieces.pop())) return false;
    let parent = node.parentElement;
    while (pieces.length) {
      const ancestor = pieces.pop();
      while (parent && !matches(parent, ancestor)) parent = parent.parentElement;
      if (!parent) return false;
      parent = parent.parentElement;
    }
    return true;
  }));
}
async function emit(node, type, changes = {}) {
  const event = { target: node, preventDefault() {}, ...changes };
  const results = [...(node.listeners.get(type) || [])].map((entry) => {
    if (entry.once) node.listeners.set(type, node.listeners.get(type).filter((item) => item !== entry));
    return entry.listener(event);
  });
  await Promise.all(results);
}
const parents = [], voidTags = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
for (const match of html.matchAll(/<(\/?)([a-z][\w-]*)\b([^>]*)>/gi)) {
  const tag = match[2].toLowerCase();
  if (match[1]) {
    const index = parents.findLastIndex((node) => node.tag === tag);
    if (index >= 0) parents.length = index;
    continue;
  }
  const attributes = Object.fromEntries([...match[3].matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)].map((item) => [item[1], item[2] ?? item[3] ?? ""]));
  const node = element(tag, attributes);
  node.parentElement = parents.at(-1) || null;
  nodes.push(node);
  if (attributes.id) byId.set(attributes.id, node);
  if (!voidTags.has(tag) && !match[3].trim().endsWith("/")) parents.push(node);
}
const document = {
  activeElement: null, documentElement: { dataset: {} }, listeners: new Map(),
  addEventListener(type, listener, options = {}) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push({ listener, once: Boolean(options.once) });
  },
  getElementById(id) { assert(byId.has(id), "JavaScript references a missing HTML control: " + id); return byId.get(id); },
  querySelectorAll: query, querySelector: (selector) => query(selector)[0] || null,
  createElementNS: (_namespace, tag) => element(tag)
};
const context = vm.createContext({ document, window: { matchMedia: () => media }, console, Intl, Map, Set, Number, String, Math, URL, Blob, Image: function Image() {} });
for (const file of ["data", "state", "utils", "boundary-detail", "boundary-loader", "csv", "matching", "classification", "render-utils", "export", "map-editing", "design-presets", "ui", "app"]) {
  vm.runInContext(await readFile("src/" + file + ".js", "utf8"), context, { filename: "src/" + file + ".js" });
}
const { state, el, workspaceUi } = vm.runInContext("({ state, el, workspaceUi })", context);
context.cacheElements();
context.bindEvents();
context.bindWorkspaceEvents();
let renders = 0, saves = 0;
context.render = () => { renders++; };
context.saveProject = () => { saves++; };

el.customThresholdsInput.value = "12,34";
el.selectedPlaceLabel.value = "Unfinished annotation";
el.selectedPlaceValue.value = "0";
for (const panel of ["data", "appearance", "export", "places"]) {
  context.setActivePanel(panel);
  assert.equal(workspaceUi.activePanel, panel);
  assert.equal(byId.get("panel-" + panel).hidden, false);
  assert.equal(el.customThresholdsInput.value, "12,34", "panel navigation must preserve unfinished controls");
  assert.equal(el.selectedPlaceLabel.value, "Unfinished annotation");
  assert.equal(el.selectedPlaceValue.value, "0");
}
assert.equal(renders, 0, "switching task panels must not rerender the map or overwrite input drafts");
media.matches = true;
workspaceUi.isOpen = false;
el.zoomInButton.focus();
context.setActivePanel("data");
assert.equal(el.controlsPanel.dataset.open, "true");
assert.equal(el.controlsPanel.getAttribute("aria-modal"), "true");
const modalBackground = document.querySelectorAll(".appbar, .workspace, .mobile-taskbar");
assert.equal(modalBackground.length, 3);
assert(modalBackground.every((node) => node.inert), "mobile modal must make the header, map and mobile taskbar inert");
assert(el.loadProjectButton.closest("[inert]")); assert(el.saveProjectButton.closest("[inert]")); assert(el.zoomInButton.closest("[inert]"));
assert.equal(el.controlsPanel.closest("[inert]"), null, "the open modal itself must remain interactive");
context.closeWorkspacePanel();
assert.equal(el.controlsPanel.dataset.open, "false");
assert.equal(el.controlsPanel.inert, true);
assert(modalBackground.every((node) => !node.inert), "closing mobile tools must restore background interaction");
assert.equal(document.activeElement, el.zoomInButton, "closing the mobile tools must restore initiating focus");
context.setActivePanel("appearance");
workspaceUi.returnFocus = el.selectedPlaceValue;
context.closeWorkspacePanel();
assert.equal(document.activeElement.dataset.openPanel, "appearance", "hidden editor focus must return to its mobile task button");
assert(document.activeElement.closest(".mobile-taskbar"), "focus fallback must not choose an inline control in a hidden panel");
media.matches = false;
context.setActivePanel("data");
context.showPlaceEditor();
await emit(el.backToControlsButton, "click");
assert.equal(workspaceUi.editorOpen, false);
assert(document.activeElement.closest("#panel-data"), "leaving the place editor must focus the previous task's visible controls");

state.importedRows = [{ psgc_code: "0730600000", value: "8" }];
state.placeOverrides = { "0730600000": { value: "0", label: "Applied edit" } };
workspaceUi.drafts.set("0730600000", { value: "2", label: "Unfinished edit" });
const originalRows = JSON.stringify(state.importedRows), originalOverrides = JSON.stringify(state.placeOverrides);
const canceledSample = emit(el.loadRegionSample, "click");
assert.equal(el.replaceDataDialog.open, true);
await emit(el.cancelReplaceButton, "click");
await canceledSample;
assert.equal(JSON.stringify(state.importedRows), originalRows, "canceling an actual sample-data action must preserve imported rows");
assert.equal(JSON.stringify(state.placeOverrides), originalOverrides, "canceling an actual sample-data action must preserve manual edits");
for (const [button, accepted] of [["cancelReplaceButton", false], ["confirmReplaceButton", true], ["saveBeforeReplaceButton", true]]) {
  const confirmation = context.confirmDataReplacement();
  assert.equal(el.replaceDataDialog.open, true);
  await emit(el[button], "click");
  assert.equal(await confirmation, accepted);
  assert.equal(JSON.stringify(state.importedRows), originalRows, "confirmation must preserve source rows until its caller replaces data");
  assert.equal(JSON.stringify(state.placeOverrides), originalOverrides);
  assert.equal(workspaceUi.drafts.get("0730600000").label, "Unfinished edit");
}
assert.equal(saves, 1, "save before replacement must invoke the existing project-save action");

context.workspaceFeatures = [
  { code: "0100000000", name: "Ilocos", level: "region", regionCode: "0100000000" },
  { code: "0700000000", name: "Central Visayas", level: "region", regionCode: "0700000000" },
  { code: "0702200000", name: "Cebu", level: "province", regionCode: "0700000000", provinceCode: "0702200000" },
  { code: "0730600000", name: "City of Cebu", level: "city", regionCode: "0700000000", provinceCode: "0702200000", adminType: "highly_urbanized_city",
    regionName: "Central Visayas", provinceName: "Cebu", cityName: "City of Cebu" },
  { code: "0702201000", name: "Carcar", level: "city", regionCode: "0700000000", provinceCode: "0702200000", adminType: "component_city" },
  { code: "1705109000", name: "Sablayan", level: "city", regionCode: "1700000000", provinceCode: "1705100000", adminType: "municipality" }
];
vm.runInContext("generatedAdminFeatures = workspaceFeatures; generatedScopes = buildBoundaryScopes(generatedAdminFeatures)", context);
state.boundarySource = "generated";
state.generatedBoundaryStatus = "ready";
state.level = "city";
state.scopeId = "PROV-0702200000";
el.areaFilterInput.value = "";
context.filterAreaOptions();
const optionIds = () => [...el.scopeSelect.innerHTML.matchAll(/value="([^"]+)"/g)].map((match) => match[1]);
assert(optionIds().includes("PH") && optionIds().includes("REG-0700000000") && optionIds().includes("CITY-0702201000"));
assert(!optionIds().includes("CITY-0730600000"), "independent cities must not become administrative children of their geographic province");
el.areaFilterInput.value = "City of Cebu";
context.filterAreaOptions();
assert(optionIds().includes("CITY-0730600000"), "filtering must reach a matching independent city");
assert(optionIds().includes(state.scopeId) && optionIds().includes("REG-0700000000"), "filtered options must preserve current area and parent context");
assert.equal(el.scopeSelect.value, state.scopeId);

const beforeAreaScope = state.scopeId;
context.largeAreaFeatures = context.workspaceFeatures.concat(Array.from({ length: 120 }, (_, index) => ({
  code: String(702202000 + index), name: "Test town " + index, level: "city", regionCode: "0700000000", provinceCode: "0702200000", adminType: "municipality"
})));
vm.runInContext("generatedAdminFeatures = largeAreaFeatures; generatedScopes = buildBoundaryScopes(generatedAdminFeatures)", context);
el.areaFilterInput.value = "Test town";
let areaOptionWrites = 0, areaOptionHtml = el.scopeSelect.innerHTML;
Object.defineProperty(el.scopeSelect, "innerHTML", { configurable: true, get: () => areaOptionHtml, set(value) { areaOptionWrites++; areaOptionHtml = value; } });
try {
  context.filterAreaOptions();
  assert.equal((el.scopeSelect.innerHTML.match(/Test town/g) || []).length, 80, "large area searches must bound the suggestion DOM");
  assert.match(el.areaHelp.textContent, /first 80/);
  assert(optionIds().includes(beforeAreaScope) && optionIds().includes("REG-0700000000"), "large searches must retain the current area and parent");
  for (let index = 0; index < 10; index++) context.filterAreaOptions();
  assert.equal(areaOptionWrites, 1, "unrelated redraws must not rebuild unchanged area suggestions");
  el.areaFilterInput.value = "Test town 119";
  context.filterAreaOptions();
  assert.match(el.scopeSelect.innerHTML, /Test town 119/, "the search cap must not prevent reaching later areas with a narrower query");
  vm.runInContext("generatedAdminFeatures = workspaceFeatures; generatedScopes = buildBoundaryScopes(generatedAdminFeatures)", context);
  context.filterAreaOptions();
  assert.doesNotMatch(el.scopeSelect.innerHTML, /Test town/, "reloaded geography must discard stale cached areas");
  assert.match(el.areaHelp.textContent, /No matching areas/);
} finally {
  Object.defineProperty(el.scopeSelect, "innerHTML", { configurable: true, writable: true, value: areaOptionHtml });
  vm.runInContext("generatedAdminFeatures = workspaceFeatures; generatedScopes = buildBoundaryScopes(generatedAdminFeatures)", context);
  state.scopeId = beforeAreaScope;
  el.areaFilterInput.value = "";
  context.filterAreaOptions();
}

state.importedRows = [];
state.placeOverrides = {};
state.selectedCode = "0730600000";
workspaceUi.drafts.clear();
workspaceUi.observedSelection = null;
const features = context.getAdminFeatures();
const join = { valueByCode: new Map([[state.selectedCode, 8]]), rawValueByCode: new Map([[state.selectedCode, 8]]), importedRowByCode: new Map([[state.selectedCode, { value: "8" }]]) };
context.renderSelection(join, features);
assert(el.selectionDetails.innerHTML.includes(context.placeDetailsMarkup(features.find((item) => item.code === state.selectedCode), 8, join)),
  "the selected-place editor must reuse the same details as hovering");
assert.match(el.selectionDetails.innerHTML, /Highly urbanized city/);
assert.doesNotMatch(el.selectionDetails.innerHTML, /<dt>Province<\/dt>/);
context.renderWorkspace(join, features);
el.selectedPlaceLabel.value = "Unapplied label";
el.selectedPlaceValue.value = "0";
await emit(el.selectedPlaceValue, "input");
context.setActivePanel("appearance");
context.renderSelection(join, features);
context.renderWorkspace(join, features);
assert.equal(el.selectedPlaceLabel.value, "Unapplied label", "generic rendering must retain the selected place's draft label");
assert.equal(el.selectedPlaceValue.value, "0", "generic rendering must retain an explicit zero draft");
assert.equal(workspaceUi.editorOpen, false, "a generic render must not reopen the editor after choosing another task");
for (const mode of ["equal", "quantile", "continuous", "highlight", "custom"]) {
  state.classification = mode;
  context.renderWorkspace(join, features);
  assert.equal(el.thresholdsField.hidden, mode !== "custom");
  assert.equal(el.binsField.hidden, !["equal", "quantile"].includes(mode));
}
state.classification = "equal";
const feature = features.find((item) => item.code === "0730600000");
const scale = context.buildScale(features, join.valueByCode);
state.selectedCode = null;
const originalFill = context.getFeatureFill(feature, 8, scale);
state.selectedCode = feature.code;
assert.equal(context.getFeatureFill(feature, 8, scale), originalFill, "selection must retain the statistic's classified color");
assert.equal(context.getFeatureFill(feature, NaN, scale), state.missingColor, "selection must not turn missing data into a statistic");

const beforeReviewState = { importedRows: state.importedRows, placeOverrides: state.placeOverrides, scopeId: state.scopeId };
try {
  state.scopeId = "PH"; state.placeOverrides = {};
  state.importedRows = [
    { psgc_code: "1705109000", name: "Sablayan", value: "0" },
    { psgc_code: "0702201000", name: "Carcar", value: "not-a-number<invalid-statistic>" },
    { psgc_code: "0730600000", name: "City of Cebu", value: "   " }
  ];
  const reviewJoin = context.buildJoin();
  assert.equal(reviewJoin.issueRows.length, 2);
  context.renderReviewTable(reviewJoin);
  assert.match(el.reviewTable.innerHTML, /<th>Data row<\/th>/);
  assert.match(el.reviewTable.innerHTML, /Statistic entry/);
  assert.match(el.reviewTable.innerHTML, /not-a-number&lt;invalid-statistic&gt;/, "CSV review must show an escaped invalid raw entry");
  assert.match(el.reviewTable.innerHTML, /<td>0<\/td>/, "CSV review must distinguish zero from blank statistics");
  assert.match(el.reviewTable.innerHTML, /<td>Blank<\/td>/);
  assert.equal((el.reviewTable.innerHTML.match(/<tr class="review-row /g) || []).length, 3, "each CSV data row must appear once, including invalid and blank entries");
  assert.equal((el.reviewTable.innerHTML.match(/status-ok">Mapped<\/span>/g) || []).length, 1);
  assert.doesNotMatch(el.reviewTable.innerHTML, />Matched<\/span>/, "invalid and blank entries must not repeat as matched rows");
  assert(!el.reviewTable.innerHTML.includes("<invalid-statistic>"));
  el.geographySearchInput.value = "City of Cebu";
  context.updateGeographySuggestions();
  assert.match(el.geographyOptions.innerHTML, /Highly urbanized city.*Central Visayas/);
  assert.equal((el.geographyOptions.innerHTML.match(/City of Cebu/g) || []).length, 1, "search suggestions must not repeat a place in its parent path");
} finally { Object.assign(state, beforeReviewState); }

state.projectName = "Editable project";
state.layoutTitle = "Original export title";
el.layoutTitleInput.value = "Presentation title";
await emit(el.layoutTitleInput, "input");
assert.equal(state.layoutTitle, "Presentation title");
assert.equal(state.projectName, "Editable project", "editing an export title must not rename the editable project");
el.projectNameInput.value = "Renamed project";
await emit(el.projectNameInput, "input");
assert.equal(state.projectName, "Renamed project");
assert.equal(state.layoutTitle, "Presentation title", "project naming must not overwrite export typography");
const alerts = [], beforeInvalidProject = JSON.stringify(state);
context.alert = (message) => alerts.push(message);
await context.loadProject({ target: { files: [{ text: async () => "null" }] } });
assert.equal(alerts.length, 1);
assert(alerts[0].includes("required map settings"), "JSON null must produce a clear invalid-project message");
assert.equal(JSON.stringify(state), beforeInvalidProject, "invalid project files must preserve current work");
assert.equal(el.replaceDataDialog.open, false);

const customizationFeatures = [{ code: "A" }, { code: "B" }, { code: "C" }];
const customizationJoin = { valueByCode: new Map([["A", 0], ["B", 10], ["C", 20]]) };
Object.assign(state, { classification: "equal", bins: 3, customThresholds: "", customColors: [], reverseColors: false,
  legendLabels: [], statisticLabel: "Population" });
context.renderCustomizationControls(customizationFeatures, customizationJoin);
const baseColors = Array.from(context.buildScale(customizationFeatures, customizationJoin.valueByCode).colors);
el.reverseColorsInput.checked = true;
await emit(el.reverseColorsInput, "change");
assert.equal(state.reverseColors, true);
context.renderCustomizationControls(customizationFeatures, customizationJoin);
assert.equal(el.palettePreview.children[0].getAttribute("style"), `background-color:${baseColors.at(-1)}`, "palette preview must use the actual reversed scale");
const beforePreviewProbe = { ...state };
try {
  const unsafeColor = 'red"><img src="data:," onerror="document.documentElement.dataset.auditPoc=1">';
  Object.assign(state, context.validateProjectState({ scopeId: "PH", level: "region", classification: "highlight", highlightColor: unsafeColor }));
  context.renderCustomizationControls(customizationFeatures, customizationJoin);
  assert.equal(el.palettePreview.children.length, 1);
  assert.match(el.palettePreview.children[0].getAttribute("style"), /^background-color:#[0-9a-f]{6}$/);
  state.highlightColor = unsafeColor;
  context.renderCustomizationControls(customizationFeatures, customizationJoin);
  assert.equal(el.palettePreview.children.length, 1);
  assert.equal(el.palettePreview.children[0].tag, "span");
  assert.equal(el.palettePreview.children[0].children.length, 0, "unsafe-looking color text must never be parsed as HTML");
  assert.equal(el.palettePreview.innerHTML, "");
  assert.equal(document.documentElement.dataset.auditPoc, undefined);
} finally { Object.assign(state, beforePreviewProbe); }
context.renderCustomizationControls(customizationFeatures, customizationJoin);

const colorInput = element("input", { "data-class-color": "0" });
colorInput.value = "#123456";
colorInput.parentElement = el.legendClassControls;
await emit(el.legendClassControls, "change", { target: colorInput });
assert.equal(context.buildScale(customizationFeatures, customizationJoin.valueByCode).colors[0], "#123456",
  "editing a displayed color while reversed must change that class rather than its opposite");
assert.equal(state.reverseColors, true, "editing a color must preserve the reverse setting");

const labelInput = element("input", { "data-class-label": "1" });
labelInput.value = '  High <value> "label"  ';
labelInput.parentElement = el.legendClassControls;
await emit(el.legendClassControls, "change", { target: labelInput });
assert.equal(state.legendLabels[1], 'High <value> "label"');
context.renderCustomizationControls(customizationFeatures, customizationJoin);
assert.match(el.legendClassControls.innerHTML, /High &lt;value&gt; &quot;label&quot;/, "custom class labels must be escaped in generated controls");
assert.doesNotMatch(el.legendClassControls.innerHTML, /High <value>/);
document.activeElement = labelInput;
const focusedRows = el.legendClassControls.innerHTML;
context.renderCustomizationControls(customizationFeatures, customizationJoin);
assert.equal(el.legendClassControls.innerHTML, focusedRows, "generic rendering must not rebuild focused class inputs");
document.activeElement = null;
labelInput.value = "   ";
await emit(el.legendClassControls, "change", { target: labelInput });
assert.equal(state.legendLabels[1], "", "blank labels must request the automatic range text");

el.legendTitleInput.value = "My legend";
await emit(el.legendTitleInput, "change");
assert.equal(state.legendTitle, "My legend");
el.legendBackgroundOpacityInput.value = "0";
await emit(el.legendBackgroundOpacityInput, "change");
assert.equal(state.legendBackgroundOpacity, 0, "a fully transparent legend card must remain zero");
el.legendShowMissingInput.checked = false;
await emit(el.legendShowMissingInput, "change");
context.renderCustomizationControls(customizationFeatures, customizationJoin);
assert.equal(el.legendMissingOptions.hidden, true);

const originalHighlight = state.highlightColor;
Object.assign(state, { classification: "highlight", customColors: [], reverseColors: false });
context.renderCustomizationControls(customizationFeatures, customizationJoin);
colorInput.value = "#abcdef";
await emit(el.legendClassControls, "change", { target: colorInput });
assert.equal(context.buildScale(customizationFeatures, customizationJoin.valueByCode).colors[0], "#abcdef");
assert.equal(state.highlightColor, originalHighlight, "custom highlight colors must not overwrite the saved selection-outline color");
await emit(el.resetClassStylesButton, "click");
assert.equal(state.customColors.length, 0);
assert.equal(state.legendLabels.length, 0);
assert.equal(context.buildScale(customizationFeatures, customizationJoin.valueByCode).colors[0], originalHighlight,
  "resetting custom colors must restore the previous highlight color");

Object.assign(state, { classification: "custom", customThresholds: Array.from({ length: 32 }, (_, index) => index).join(",") });
context.renderCustomizationControls(customizationFeatures, customizationJoin);
assert.equal(el.legendClassControls.innerHTML, "", "more than 32 classes must not offer edits that cannot be preserved");
assert.match(el.classControlsStatus.textContent, /32 color groups or fewer/);
Object.assign(state, { classification: "equal", customThresholds: "" });
context.renderCustomizationControls(customizationFeatures, { valueByCode: new Map() });
assert.match(el.classControlsStatus.textContent, /after you add statistics/);
assert.match(el.legendClassControls.innerHTML, /Group 1/, "colors must remain editable before statistics are added");

const layoutState = vm.runInContext("layoutEditor", context);
const layoutGroup = element("g", { "data-layout-item": "legend", "data-layout-x": "0.2", "data-layout-y": "0.1" });
layoutGroup.parentElement = el.mapSvg;
nodes.push(layoutGroup);
const layoutMoves = [], layoutPresets = [];
context.selectLayoutItem = (id) => { layoutState.selected = id; };
context.moveLayoutItem = (id, position) => {
  layoutMoves.push({ id, ...position });
  state.layoutPositions[id] = { ...position };
  layoutGroup.dataset.layoutX = String(position.x); layoutGroup.dataset.layoutY = String(position.y);
};
context.setLayoutPreset = (id, preset) => { layoutPresets.push({ id, preset }); };
context.resetLayoutPositions = () => { state.layoutPositions = {}; };
context.setLayoutEditMode = (enabled) => { layoutState.enabled = enabled; if (enabled) context.closeWorkspacePanel(); };
layoutState.selected = "legend";
context.syncLayoutControls();
assert.equal(el.layoutXInput.value, "20");
assert.equal(el.layoutYInput.value, "10");
assert.equal(el.layoutXInput.disabled, false);
const rendersBeforePosition = renders;
el.layoutXInput.value = "50.5"; el.layoutYInput.value = "0";
await emit(el.layoutXInput, "change");
assert.deepEqual(layoutMoves.at(-1), { id: "legend", x: 0.505, y: 0 }, "percentage fields must pass normalized positions, including zero");
assert.equal(renders, rendersBeforePosition, "position controls must use the focused layout update instead of rebuilding map geometry");
el.layoutPresetSelect.value = "bottom-right";
await emit(el.applyLayoutPresetButton, "click");
assert.deepEqual(layoutPresets.at(-1), { id: "legend", preset: "bottom-right" });
await emit(el.resetLayoutButton, "click");
assert.equal(Object.keys(state.layoutPositions).length, 0);
el.layoutItemSelect.value = "title";
await emit(el.layoutItemSelect, "change");
assert.equal(layoutState.selected, "title");
assert.equal(el.layoutXInput.disabled, true, "absent text items must not offer misleading position controls");
assert.match(el.layoutPositionHelp.textContent, /Show the title/);
context.setActivePanel("appearance");
await emit(el.arrangeMapButton, "click");
assert.equal(layoutState.enabled, true);
assert.equal(workspaceUi.isOpen, false, "arrangement must delegate to the helper that returns users to the canvas");
assert.equal(el.arrangeMapButton.getAttribute("aria-pressed"), "true");
assert.equal(el.layoutEditStatus.hidden, false);
assert.match(el.layoutEditStatus.textContent, /Escape finishes/);
await emit(el.arrangeMapButton, "click");
assert.equal(layoutState.enabled, false);
assert.equal(el.arrangeMapButton.getAttribute("aria-pressed"), "false");
assert.equal(el.layoutEditStatus.hidden, true);

console.log("Workspace UI passed: DOM contracts, drafts/focus, replacement, geography, map styles, class controls, and layout controls");

const themeSource = await readFile("src/ui.js", "utf8"), themeKey = "philippine-demographic-mapper.theme";
function themeFixture({ stored = null, dark = false, unavailable = false, failWrite = false } = {}) {
  const root = { dataset: {} }, listeners = [], changes = [];
  const select = { value: "", addEventListener(type, callback) { assert.equal(type, "change"); changes.push(callback); } };
  const system = { matches: dark, addEventListener(type, callback) { assert.equal(type, "change"); listeners.push(callback); } };
  let saved = stored;
  const storage = { getItem(key) { assert.equal(key, themeKey); return saved; }, setItem(key, value) { assert.equal(key, themeKey); if (failWrite) throw new Error("Storage is full"); saved = value; } };
  const themeWindow = { matchMedia(query) { assert.equal(query, "(prefers-color-scheme: dark)"); return system; } };
  Object.defineProperty(themeWindow, "localStorage", { get() { if (unavailable) throw new Error("Storage is blocked"); return storage; } });
  const themeContext = vm.createContext({ window: themeWindow, el: {}, document: { documentElement: root,
    getElementById(id) { assert.equal(id, "themeSelect"); return select; } } });
  vm.runInContext(themeSource, themeContext, { filename: "src/ui.js" });
  themeContext.bindThemePreference();
  return { root, select, saved: () => saved,
    choose(value) { select.value = value; changes.forEach((callback) => callback()); },
    os(value) { system.matches = value; listeners.forEach((callback) => callback({ matches: value })); } };
}
const theme = themeFixture({ dark: true });
assert.equal(theme.select.value, "system"); assert.equal(theme.root.dataset.theme, "dark");
theme.os(false); assert.equal(theme.root.dataset.theme, "light", "System must react to OS color changes");
theme.choose("dark"); assert.equal(theme.saved(), "dark"); assert.equal(theme.root.dataset.theme, "dark");
theme.os(true); theme.os(false); assert.equal(theme.root.dataset.theme, "dark", "an explicit theme must ignore OS changes");
const reloadedTheme = themeFixture({ stored: theme.saved(), dark: false });
assert.equal(reloadedTheme.select.value, "dark"); assert.equal(reloadedTheme.root.dataset.theme, "dark", "the saved choice must survive reloading");
theme.choose("light"); theme.os(true); assert.equal(theme.root.dataset.theme, "light");
theme.choose("system"); assert.equal(theme.saved(), "system"); assert.equal(theme.root.dataset.theme, "dark");
theme.os(false); assert.equal(theme.root.dataset.theme, "light");
const invalidTheme = themeFixture({ stored: "unexpected", dark: true });
assert.equal(invalidTheme.select.value, "system"); assert.equal(invalidTheme.root.dataset.theme, "dark", "unknown stored values must use the system preference");
for (const failure of [{ unavailable: true }, { failWrite: true }]) {
  const blocked = themeFixture(failure);
  assert.equal(blocked.root.dataset.theme, "light");
  blocked.choose("dark"); assert.equal(blocked.root.dataset.theme, "dark", "theme switching must work even when persistence fails");
  blocked.choose("system"); blocked.os(true); assert.equal(blocked.root.dataset.theme, "dark");
}
console.log("Theme preference passed: system/light/dark, persistence, OS changes, invalid storage, and unavailable storage");

state.boundarySource = "fixture"; state.scopeId = "PH"; state.level = "province";
const categoryFeatures = context.getVisibleFeatures(), categoryCode = categoryFeatures[0].code;
const preservedStatistics = JSON.stringify({ rows: state.importedRows, overrides: state.placeOverrides });
assert.equal(workspaceUi.categoryPaint, false);
el.mapModeSelect.value = "categories"; await emit(el.mapModeSelect, "change");
context.syncCategoryControls(categoryFeatures);
assert.equal(el.categoryControls.hidden, false); assert.equal(el.statisticsColors.hidden, true);
assert.equal(el.categoryPaintInput.checked, false, "switching modes never enables painting");
el.categoryNameInput.value = "Priority <group>"; await emit(el.categoryNameInput, "change");
el.categoryColorInput.value = "#123456"; await emit(el.categoryColorInput, "change");
state.selectedCode = categoryCode;
context.syncCategoryControls(categoryFeatures);
assert.match(el.selectedCategorySelect.innerHTML, /Priority &lt;group&gt;/, "category text must be escaped in HTML controls");
await emit(el.assignCategoryButton, "click");
assert.equal(state.placeCategories[categoryCode], "group-1");
assert.equal(context.categoryForPlace(categoryCode).color, "#123456");
el.categoryPaintInput.checked = true; await emit(el.categoryPaintInput, "change");
assert.equal(workspaceUi.categoryPaint, true); assert.equal(el.stopCategoryPaintButton.hidden, false);
await emit(document, "keydown", { key: "Escape" });
assert.equal(workspaceUi.categoryPaint, false, "Escape must end painting");
el.categoryPaintInput.checked = true; await emit(el.categoryPaintInput, "change");
context.setActivePanel("places"); assert.equal(workspaceUi.categoryPaint, true, "the tool above the map must not change with the panel");
await emit(document, "keydown", { key: "Escape" });
await emit(el.addCategoryButton, "click");
assert.equal(state.categoryGroups.length, 2); assert.equal(workspaceUi.activeCategoryId, "group-2");
workspaceUi.activeCategoryId = "group-1";
await emit(el.removeCategoryButton, "click");
assert.equal(context.categoryForPlace(categoryCode), null, "deleting a group removes its assignments");
assert.equal(state.categoryGroups[0].id, "group-2", "deleting a group preserves other group identities");
context.syncCategoryControls(categoryFeatures);
el.selectedCategorySelect.value = "group-2"; await emit(el.assignCategoryButton, "click");
assert.equal(state.placeCategories[categoryCode], "group-2");
await emit(el.clearCategoryButton, "click"); assert.equal(context.categoryForPlace(categoryCode), null);
el.mapModeSelect.value = "statistics"; await emit(el.mapModeSelect, "change");
assert.equal(JSON.stringify({ rows: state.importedRows, overrides: state.placeOverrides }), preservedStatistics, "category edits and mode switches preserve all statistics");
console.log("Category UI passed: explicit painting, keyboard assignment controls, escaping, group edits/deletion, and preserved statistics");

state.importedRows = []; state.placeOverrides = {}; workspaceUi.drafts.clear();
state.placeCategories = { [categoryCode]: "group-2" };
const categoryReplacement = context.confirmDataReplacement({ project: true });
assert.equal(el.replaceDataDialog.open, true, "opening a project must guard a categories-only map");
assert.match(el.replaceDialogText.textContent, /including categories/);
await emit(el.cancelReplaceButton, "click");
assert.equal(await categoryReplacement, false); assert.equal(state.placeCategories[categoryCode], "group-2");
delete state.placeCategories[categoryCode];
const renamedReplacement = context.confirmDataReplacement({ project: true });
assert.equal(el.replaceDataDialog.open, true, "custom group definitions are work even without assigned places");
await emit(el.cancelReplaceButton, "click"); assert.equal(await renamedReplacement, false);
assert.equal(await context.confirmDataReplacement(), true, "importing statistics preserves categories and needs no category-only replacement prompt");

state.mapMode = "categories";
const bulkEditing = vm.runInContext("mapEditing", context);
context.syncMapEditingControls(categoryFeatures);
el.bulkPlaceFilter.value = categoryFeatures[0].name;
await emit(el.bulkPlaceFilter, "input");
await emit(el.selectFilteredPlacesButton, "click");
assert(bulkEditing.selectedCodes.has(categoryCode));
await emit(el.bulkAssignCategoryButton, "click"); assert.equal(state.placeCategories[categoryCode], "group-2");
await emit(el.hideSelectedButton, "click");
assert(state.hiddenCodes.includes(categoryCode)); assert.match(el.bulkPlaceList.innerHTML, /Hidden/);
await emit(el.isolateSelectedButton, "click");
assert.equal(context.filterVisibleMapFeatures(categoryFeatures).length, 0);
assert.equal(el.showAllPlacesButton.disabled, false, "Show all remains usable when every place is hidden");
await emit(el.showAllPlacesButton, "click");
assert.equal(context.filterVisibleMapFeatures(categoryFeatures), categoryFeatures);
const parentCode = categoryFeatures[0].regionCode;
el.bulkParentSelect.value = parentCode; await emit(el.selectParentChildrenButton, "click");
assert.equal(bulkEditing.selectedCodes.size, new Set(categoryFeatures.filter((feature) => feature.regionCode === parentCode).map((feature) => feature.code)).size);
await emit(el.selectAllPlacesButton, "click");
assert.equal(bulkEditing.selectedCodes.size, new Set(categoryFeatures.map((feature) => feature.code)).size);
await emit(el.clearBulkSelectionButton, "click"); assert.equal(bulkEditing.selectedCodes.size, 0);
console.log("Bulk UI passed: filtered/parent/scope selection, atomic assignment, hide/isolate and recovery from an empty map");

const beforeToolFocus = {
  mapMode: state.mapMode,
  selectedCode: state.selectedCode,
  activeCategoryId: workspaceUi.activeCategoryId,
  render: context.render,
  activeElement: document.activeElement,
  queryAll: el.mapSvg.querySelectorAll
};
try {
  context.setMapEditingTool("paint");
  el.stopCategoryPaintButton.focus();
  await emit(el.stopCategoryPaintButton, "click");
  assert.equal(workspaceUi.categoryPaint, false);
  assert.equal(bulkEditing.tool, "inspect");
  assert.equal(el.stopCategoryPaintButton.hidden, true);
  assert.equal(document.activeElement, el.mapToolSelect, "activating Stop painting must move focus to Map tool instead of leaving it on a hidden button");

  context.setMapEditingTool("select");
  assert.equal(el.stopCategoryPaintButton.hidden, false);
  el.stopCategoryPaintButton.focus();
  await emit(document, "keydown", { key: "Escape" });
  assert.equal(bulkEditing.tool, "inspect");
  assert.equal(el.stopCategoryPaintButton.hidden, true);
  assert.equal(document.activeElement, el.mapToolSelect, "Escape on the Inspect map toolbar button must restore focus to Map tool");

  const makeFeature = (code, tabindex, withRole = true) => {
    const attributes = { class: "map-feature", "data-code": code, tabindex: String(tabindex) };
    if (withRole) attributes.role = "button";
    return element("g", attributes);
  };
  let currentFeatures = [makeFeature("other", -1), makeFeature(categoryCode, 0)];
  let replacementFeatures = [];
  el.mapSvg.querySelectorAll = (selector) => selector === ".map-feature" ? currentFeatures : [];
  context.setMapEditingTool("paint");
  currentFeatures[1].focus();
  context.render = () => {
    replacementFeatures = [
      makeFeature("other", 0, true),
      makeFeature(categoryCode, -1, false),
      makeFeature(categoryCode, -1, true)
    ];
    currentFeatures = replacementFeatures;
    document.activeElement = null;
  };
  await emit(document, "keydown", { key: "Escape" });
  assert.equal(workspaceUi.categoryPaint, false);
  assert.equal(bulkEditing.tool, "inspect");
  assert.equal(document.activeElement, replacementFeatures[2], "Escape while focused on a map boundary must restore focus to the replacement focusable boundary");
  assert.equal(replacementFeatures[0].getAttribute("tabindex"), "-1", "restoring boundary focus must keep a single roving tab stop");
  assert.equal(replacementFeatures[2].getAttribute("tabindex"), "0", "the restored boundary must own tabindex=0");

  context.render = beforeToolFocus.render;
  context.setMapEditingTool("paint");
  el.categoryPaintInput.focus();
  await emit(document, "keydown", { key: "Escape" });
  assert.equal(workspaceUi.categoryPaint, false);
  assert.equal(document.activeElement, el.categoryPaintInput, "Escape from another visible control must not steal focus");

  const makeRichFeature = (code, tabindex, { withRole = true, hidden = false, ariaHidden = null } = {}) => {
    const attributes = { class: "map-feature", "data-code": code, tabindex: String(tabindex) };
    if (withRole) attributes.role = "button";
    if (ariaHidden !== null) attributes["aria-hidden"] = ariaHidden;
    const node = element("g", attributes);
    node.hidden = hidden;
    return node;
  };
  let hiddenFirstFeatures = [makeRichFeature(categoryCode, 0)];
  el.mapSvg.querySelectorAll = (selector) => selector === ".map-feature" ? hiddenFirstFeatures : [];
  context.setMapEditingTool("paint");
  hiddenFirstFeatures[0].focus();
  let replacedHiddenFirst = [];
  context.render = () => {
    replacedHiddenFirst = [
      makeRichFeature("other", 0, { withRole: true }),
      makeRichFeature(categoryCode, 0, { withRole: false }),
      makeRichFeature(categoryCode, -1, { withRole: true, hidden: true }),
      makeRichFeature(categoryCode, -1, { withRole: true, ariaHidden: "true" }),
      makeRichFeature(categoryCode, -1, { withRole: true })
    ];
    hiddenFirstFeatures = replacedHiddenFirst;
    document.activeElement = null;
  };
  await emit(document, "keydown", { key: "Escape" });
  assert.equal(document.activeElement, replacedHiddenFirst[4], "Escape must skip island, hidden and aria-hidden boundaries when restoring focus");
  assert.deepEqual(replacedHiddenFirst.map((node) => node.getAttribute("tabindex")), ["-1", "-1", "-1", "-1", "0"]);

  const prevShowAll = el.showAllMapPlacesButton;
  const prevHiddenCodes = state.hiddenCodes;
  const prevFitHidden = el.fitMapButton.hidden;
  const prevPanelInert = el.controlsPanel.inert;
  try {
    context.render = beforeToolFocus.render;
    context.setActivePanel("places");
    el.controlsPanel.inert = false;
    el.fitMapButton.hidden = false;
    const showAllBtn = prevShowAll || element("button", { id: "showAllMapPlacesButton", hidden: "" });
    el.showAllMapPlacesButton = showAllBtn;

    state.hiddenCodes = [categoryCode];
    context.syncMapEditingControls(categoryFeatures);
    assert.equal(showAllBtn.hidden, false);
    showAllBtn.focus();
    state.hiddenCodes = [];
    context.syncMapEditingControls(categoryFeatures);
    assert.equal(showAllBtn.hidden, true);
    assert.equal(document.activeElement, el.fitMapButton, "hiding focused Show all map places must move focus to a visible control");

    state.hiddenCodes = [categoryCode];
    context.syncMapEditingControls(categoryFeatures);
    showAllBtn.focus();
    el.fitMapButton.hidden = true;
    state.hiddenCodes = [];
    context.syncMapEditingControls(categoryFeatures);
    assert.equal(document.activeElement, el.mapToolSelect, "when fitMapButton is hidden, Show all map places must fall back to visible Map tool");

    el.fitMapButton.hidden = false;
    state.hiddenCodes = [categoryCode];
    context.syncMapEditingControls(categoryFeatures);
    el.categoryPaintInput.focus();
    state.hiddenCodes = [];
    context.syncMapEditingControls(categoryFeatures);
    assert.equal(document.activeElement, el.categoryPaintInput, "hiding Show all map places must not steal focus from unrelated controls");

    layoutState.enabled = true;
    const arrangeItem = element("g", { "data-layout-item": "legend", tabindex: "0" });
    arrangeItem.parentElement = el.mapSvg;
    context.setActivePanel("appearance");
    el.controlsPanel.inert = false;
    arrangeItem.focus();
    await emit(document, "keydown", { key: "Escape" });
    assert.equal(layoutState.enabled, false);
    assert.equal(document.activeElement, el.arrangeMapButton, "Escape exiting Arrange must restore focus to visible Arrange map button");

    layoutState.enabled = true;
    el.controlsPanel.inert = true;
    const prevArrangeHidden = el.arrangeMapButton.hidden;
    el.arrangeMapButton.hidden = true;
    arrangeItem.focus();
    await emit(document, "keydown", { key: "Escape" });
    assert.equal(layoutState.enabled, false);
    assert.equal(document.activeElement, el.fitMapButton, "Escape exiting Arrange with hidden Arrange button must fall back to visible Fit map button");
    el.arrangeMapButton.hidden = prevArrangeHidden;

    layoutState.enabled = true;
    el.controlsPanel.inert = false;
    el.categoryPaintInput.focus();
    await emit(document, "keydown", { key: "Escape" });
    assert.equal(layoutState.enabled, false);
    assert.equal(document.activeElement, el.categoryPaintInput, "Escape exiting Arrange from an unrelated control must not steal focus");
  } finally {
    el.showAllMapPlacesButton = prevShowAll;
    state.hiddenCodes = prevHiddenCodes;
    el.fitMapButton.hidden = prevFitHidden;
    el.controlsPanel.inert = prevPanelInert;
    layoutState.enabled = false;
  }
} finally {
  context.render = beforeToolFocus.render;
  el.mapSvg.querySelectorAll = beforeToolFocus.queryAll;
  state.mapMode = beforeToolFocus.mapMode;
  state.selectedCode = beforeToolFocus.selectedCode;
  workspaceUi.activeCategoryId = beforeToolFocus.activeCategoryId;
  context.setMapEditingTool("inspect");
  document.activeElement = beforeToolFocus.activeElement;
}
console.log("Map tool focus passed: Stop painting/Inspect map button and Escape preserve toolbar or roving map-boundary focus");

const startSection = html.match(/<section id="startChoices"[\s\S]*?<\/section>/)?.[0] || "";
const starterIds = [...startSection.matchAll(/<button id="([^"]+)"/g)].map((match) => match[1]).filter((id) => id !== "closeStartButton");
assert(starterIds.includes("startCebuButton"), "startChoices must include the Cebu starter card");
const layoutsSource = await readFile("src/layouts.js", "utf8");
const picturesMatch = layoutsSource.match(/const pictures = (\{[\s\S]*?\});/);
assert(picturesMatch, "src/layouts.js must define starter card pictures");
assert.match(layoutsSource, /lookPreview\(`start-\$\{id\}`/, "starter card previews must use unique per-card IDs");
const pictures = vm.runInContext(`(${picturesMatch[1]})`, context);
for (const id of starterIds) {
  assert(Object.hasOwn(pictures, id), `starter card ${id} must have a thumbnail illustration`);
  const [water, palette] = pictures[id];
  assert(vm.runInContext(`Object.hasOwn(WATER_STYLES, ${JSON.stringify(water)}) && Object.hasOwn(PALETTES, ${JSON.stringify(palette)})`, context), `starter card ${id} must use valid WATER_STYLES and PALETTES keys`);
}
const stylesSource = await readFile("styles.css", "utf8");
for (const [pattern, message] of [
  [/\.start-choices\s*\{[^}]*\bcolor:\s*var\(--ink\)/, ".start-choices must use --ink"],
  [/\.start-choices \.start-intro\s*\{[^}]*\bcolor:\s*var\(--muted\)/, ".start-choices intro must use --muted"],
  [/\.start-choices h3\s*\{[^}]*\bcolor:\s*var\(--ink\)/, ".start-choices heading must use --ink"],
  [/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bcolor:\s*var\(--ink\)/, ".start-choices cards must use --ink"],
  [/\.start-choices > button:not\(\.text-button\):hover\s*\{[^}]*\bcolor:\s*var\(--ink\)/, ".start-choices card hover must use --ink"],
  [/\.start-choices b\s*\{[^}]*\bcolor:\s*var\(--ink\)/, ".start-choices card titles must use --ink"],
  [/\.start-choices small\s*\{[^}]*\bcolor:\s*var\(--muted\)/, ".start-choices card descriptions must use --muted"],
  [/\.start-choices \.text-button\s*\{[^}]*\bcolor:\s*var\(--ink\)/, ".start-choices dismiss button must use --ink"]
]) {
  assert.match(stylesSource, pattern, message);
}
assert.equal(starterIds.length, 5, "startChoices must keep all five starter cards");
assert.match(startSection, /id="closeStartButton"/, "startChoices must keep the dismissal button");
for (const [pattern, message] of [
  [/\.start-choices\s*\{[^}]*\bgrid-template-columns:\s*repeat\(auto-fit,\s*minmax\(min\(250px,\s*100%\),\s*1fr\)\)/, ".start-choices grid track must clamp below 250px to avoid narrow-screen overflow"],
  [/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bmin-width:\s*0\b/, ".start-choices cards must allow shrinking inside the grid"],
  [/\.start-choices button svg\s*\{[^}]*\bwidth:\s*96px;\s*height:\s*64px;/, "desktop starter card thumbnails must retain their 96x64 size"],
  [/\.start-choices button span\s*\{[^}]*\bmin-width:\s*0\b/, ".start-choices text spans must allow shrinking inside flex cards"],
  [/\.start-choices button span\s*\{[^}]*\boverflow-wrap:\s*anywhere\b/, ".start-choices text spans must wrap long content without overflow"],
  [/:root\[data-theme="dark"\]/, "styles.css must retain the dark theme token block"]
]) {
  assert.match(stylesSource, pattern, message);
}
function mediaBlock(source, query) {
  const blocks = [];
  let offset = 0;
  while (true) {
    const start = source.indexOf(query, offset);
    if (start < 0) break;
    const open = source.indexOf("{", start);
    assert(open >= 0, `Missing opening brace for ${query}`);
    let depth = 0, end = -1;
    for (let i = open; i < source.length; i++) {
      if (source[i] === "{") depth++;
      else if (source[i] === "}" && --depth === 0) { end = i; break; }
    }
    assert(end >= 0, `Unclosed ${query} block in styles.css`);
    blocks.push(source.slice(open + 1, end));
    offset = end + 1;
  }
  assert(blocks.length > 0, `Missing ${query} block in styles.css`);
  return blocks.join("\n");
}
const mobile600 = mediaBlock(stylesSource, "@media (max-width: 600px)");
const mobile380 = mediaBlock(stylesSource, "@media (max-width: 380px)");
for (const [pattern, message] of [
  [/\.start-choices\s*\{[^}]*\boverflow-y:\s*auto\b/, "mobile startChoices must scroll vertically when cards exceed viewport height"],
  [/\.start-choices\s*\{[^}]*\boverscroll-behavior:\s*contain\b/, "mobile startChoices must contain overscroll"],
  [/\.start-choices\s*\{[^}]*\bscroll-padding-bottom:\s*60px\b/, "mobile startChoices must reserve scroll space for the sticky dismissal button"],
  [/\.start-choices\s*\{[^}]*\bgrid-template-columns:\s*repeat\(auto-fit,\s*minmax\(min\(250px,\s*100%\),\s*1fr\)\)/, "mobile startChoices must use overflow-safe grid tracks"],
  [/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bwidth:\s*100%/, "mobile starter cards must fill the card column"],
  [/\.start-choices \.text-button\s*\{[^}]*\bposition:\s*sticky\b/, "mobile dismissal button must stay reachable while scrolling"],
  [/\.start-choices \.text-button\s*\{[^}]*\bbottom:\s*0\b/, "mobile sticky dismissal button must anchor to the bottom edge"],
  [/\.start-choices \.text-button\s*\{[^}]*\bz-index:\s*1\b/, "mobile sticky dismissal button must layer above scrolling cards"],
  [/\.start-choices \.text-button\s*\{[^}]*\bbackground:\s*var\(--panel\)/, "mobile sticky dismissal button must use --panel for both themes"],
  [/\.start-choices \.text-button\s*\{[^}]*\bcolor:\s*var\(--ink\)/, "mobile sticky dismissal button must use --ink for both themes"],
  [/\.start-choices \.text-button\s*\{[^}]*\bborder-top:\s*1px solid var\(--line\)/, "mobile sticky dismissal button must separate cleanly with --line"]
]) {
  assert.match(mobile600, pattern, message);
}
const startPad600 = Number(mobile600.match(/\.start-choices\s*\{[^}]*--start-pad:\s*(\d+)px/)?.[1]);
const startMargin600 = Number(mobile600.match(/\.start-choices\s*\{[^}]*\bwidth:\s*calc\(100% - (\d+)px\)/)?.[1]);
const cardMin600 = Number(mobile600.match(/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bmin-height:\s*(\d+)px/)?.[1]);
const cardGap600 = Number(mobile600.match(/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bgap:\s*(\d+)px/)?.[1]);
const cardPadMatch600 = mobile600.match(/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bpadding:\s*(\d+)px(?:\s+(\d+)px)?/);
const cardPad600 = Number(cardPadMatch600?.[2] ?? cardPadMatch600?.[1]);
const svgMatch600 = mobile600.match(/\.start-choices button svg\s*\{[^}]*\bwidth:\s*(\d+)px;\s*height:\s*(\d+)px;/);
const dismissMin600 = Number(mobile600.match(/\.start-choices \.text-button\s*\{[^}]*\bmin-height:\s*(\d+)px/)?.[1]);
assert(cardMin600 >= 44 && dismissMin600 >= 44, "mobile starter cards and dismissal must meet 44px touch targets");
const textWidth360 = 360 - startMargin600 - startPad600 * 2 - cardPad600 * 2 - Number(svgMatch600?.[1]) - cardGap600;
assert(textWidth360 >= 180, `360px starter card text column must stay readable without cramping (got ${textWidth360}px)`);

const startPad380 = Number(mobile380.match(/\.start-choices\s*\{[^}]*--start-pad:\s*(\d+)px/)?.[1]);
const startMargin380 = Number(mobile380.match(/\.start-choices\s*\{[^}]*\bwidth:\s*calc\(100% - (\d+)px\)/)?.[1]);
const cardMin380 = Number(mobile380.match(/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bmin-height:\s*(\d+)px/)?.[1]);
const cardGap380 = Number(mobile380.match(/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bgap:\s*(\d+)px/)?.[1]);
const cardPadMatch380 = mobile380.match(/\.start-choices > button:not\(\.text-button\)\s*\{[^}]*\bpadding:\s*(\d+)px(?:\s+(\d+)px)?/);
const cardPad380 = Number(cardPadMatch380?.[2] ?? cardPadMatch380?.[1]);
const svgMatch380 = mobile380.match(/\.start-choices button svg\s*\{[^}]*\bwidth:\s*(\d+)px;\s*height:\s*(\d+)px;/);
assert(cardMin380 >= 44, "320px starter cards must meet 44px touch targets");
assert.equal(Number(svgMatch380?.[1]) / Number(svgMatch380?.[2]), 96 / 60, "320px starter thumbnail must preserve the 96x60 SVG aspect ratio");
const textWidth320 = 320 - startMargin380 - startPad380 * 2 - cardPad380 * 2 - Number(svgMatch380?.[1]) - cardGap380;
assert(textWidth320 >= 180, `320px starter card text column must stay readable without overflow (got ${textWidth320}px)`);
console.log("First-start UI passed: all starter cards (including Cebu) have valid unique thumbnails, theme-token colors, and 320px/360px mobile layout guards");

const reviewFilter = byId.get("importReviewFilter");
assert(reviewFilter && reviewFilter.tag === "select", "import review filter must be a native select control");
assert.equal(reviewFilter.parentElement?.tag, "label", "import review filter must be wrapped in a native label");
assert.equal(reviewFilter.parentElement?.getAttribute("class"), "field", "import review filter must reuse the existing field styling");
assert.equal(reviewFilter.getAttribute("data-import-setting"), null, "review filter must not mutate import settings or clear row choices");
assert(reviewFilter.closest("#pendingImportControls"), "import review filter must live inside #pendingImportControls");
assert.deepEqual(nodes.filter((node) => node.tag === "option" && node.parentElement === reviewFilter).map((option) => option.getAttribute("value")), ["all", "excluded", "ready"], "import review filter must expose all, excluded, and ready options");
assert(html.indexOf('id="pendingImportSummary"') < html.indexOf('id="importReviewFilter"') && html.indexOf('id="importReviewFilter"') < html.indexOf('id="pendingImportRows"'), "import review filter must appear between the summary and review table");
assert.match(html, /<label class="field"><span>Show review rows<\/span><select id="importReviewFilter">/, "import review filter must have a visible native label");
for (const id of ["importReviewPrevious", "importReviewNext", "acknowledgeSkippedField", "applyImportButton", "downloadImportReviewButton"]) {
  assert(byId.get(id)?.closest("#pendingImportControls"), id + " must remain inside #pendingImportControls");
}
const importMetrics = byId.get("pendingImportMetrics");
const importSummary = byId.get("pendingImportSummary");
const importDetails = byId.get("pendingImportDetails");
const importOverview = importSummary?.closest(".import-review-overview");
assert(importOverview && importOverview.closest("#pendingImportControls"), "import review overview must live inside #pendingImportControls");
assert.equal(importMetrics?.tag, "dl", "import row counts must use a semantic definition list");
assert.equal(importMetrics?.getAttribute("aria-label"), "Import row counts", "import row counts must be labelled for assistive tech");
assert.equal(importMetrics?.closest(".import-review-overview"), importOverview);
assert.equal(importSummary?.getAttribute("role"), "status", "full import summary must remain the status live region");
assert.equal(importSummary?.getAttribute("class"), "visually-hidden", "full import summary must avoid duplicating prose visually");
assert.equal(importDetails?.tag, "p", "import review details must be a paragraph");
assert.equal(importDetails?.closest(".import-review-overview"), importOverview);
assert.equal(importOverview.querySelectorAll('[role="status"]').length, 1, "import review overview must expose exactly one status live region");
assert.equal(importOverview.querySelectorAll("[aria-live]").length, 0, "import review overview must not add duplicate aria-live regions");
assert(html.indexOf('id="pendingImportMetrics"') < html.indexOf('id="pendingImportSummary"') && html.indexOf('id="pendingImportSummary"') < html.indexOf('id="pendingImportDetails"') && html.indexOf('id="pendingImportDetails"') < html.indexOf('id="importReviewFilter"') && html.indexOf('id="importReviewFilter"') < html.indexOf('id="pendingImportRows"'), "import review metrics, status summary, details, filter, and table must keep expected order");
const importReviewCss = [...stylesSource.matchAll(/\.import-review-[^{]*\{[^}]*\}/g)].map((match) => match[0]).join("\n");
assert.doesNotMatch(importReviewCss, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i, "import review summary styles must use theme tokens, not hardcoded colors");
for (const [pattern, message] of [
  [/\.import-review-summary\s*\{[^}]*\bgrid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/, ".import-review-summary must lay out Total, Ready, and Excluded in three shrinkable columns"],
  [/\.import-review-summary\s*\{[^}]*\bbackground:\s*var\(--line\)/, ".import-review-summary must use --line for dividers"],
  [/\.import-review-summary\s*\{[^}]*\bborder:\s*1px solid var\(--line\)/, ".import-review-summary must use --line for its outer border"],
  [/\.import-review-summary\s*\{[^}]*\boverflow:\s*hidden\b/, ".import-review-summary must guard against horizontal overflow"],
  [/\.import-review-stat\s*\{[^}]*\bmin-width:\s*0\b/, ".import-review-stat must allow shrinking inside the grid"],
  [/\.import-review-stat\s*\{[^}]*\bbackground:\s*var\(--panel\)/, ".import-review-stat must use --panel"],
  [/\.import-review-stat\[data-state="ready"\]\s*\{[^}]*\bborder-top-color:\s*var\(--accent\)[^}]*\bbackground:\s*var\(--accent-soft\)/, "ready stat must use --accent and --accent-soft"],
  [/\.import-review-stat\[data-state="excluded"\]\s*\{[^}]*\bborder-top-color:\s*var\(--danger\)/, "excluded stat must use --danger"],
  [/\.import-review-stat\[data-state="zero"\]\s*\{[^}]*\bcolor:\s*var\(--muted\)/, "zero stat must use --muted"],
  [/\.import-review-stat dt\s*\{[^}]*\bcolor:\s*var\(--muted\)[^}]*\boverflow-wrap:\s*anywhere\b/, "stat labels must use --muted and wrap without overflow"],
  [/\.import-review-stat dd\s*\{[^}]*\bcolor:\s*var\(--ink\)[^}]*\bfont-variant-numeric:\s*tabular-nums\b[^}]*\boverflow-wrap:\s*anywhere\b/, "stat values must use --ink, tabular numerals, and overflow wrapping"]
]) {
  assert.match(stylesSource, pattern, message);
}
const desktop901 = mediaBlock(stylesSource, "@media (min-width: 901px)");
const defaultSidebarWidth = Number(stylesSource.match(/\.editor-layout\s*\{\s*grid-template-columns:\s*(\d+)px/)?.[1]);
const studioPanelWidth = Number(desktop901.match(/:root\[data-layout="studio"\]\s*\{[\s\S]*?\.editor-layout\s*\{\s*grid-template-columns:\s*(\d+)px/)?.[1]);
const studioRailWidth = Number(desktop901.match(/:root\[data-layout="studio"\]\s*\{[\s\S]*?\.controls-panel\s*\{[^}]*\/\s*(\d+)px/)?.[1]);
const taskPadDesktop = Number(desktop901.match(/\.task-panel\s*\{[^}]*\bpadding:\s*\d+px\s+(\d+)px/)?.[1]);
const taskPadMobile = Number(mobile600.match(/\.task-panel\s*\{[^}]*\bpadding:\s*\d+px\s+(\d+)px/)?.[1]);
const statPad = Number(stylesSource.match(/\.import-review-stat\s*\{[^}]*\bpadding:\s*\d+px\s+(\d+)px/)?.[1]);
const statTextWidth = (panelWidth, borderWidth, taskPad) => (panelWidth - borderWidth - taskPad * 2 - 15 - 4) / 3 - statPad * 2;
for (const [label, width] of [
  ["320px mobile", statTextWidth(320, 2, taskPadMobile)],
  ["default desktop sidebar", statTextWidth(defaultSidebarWidth, 1, taskPadDesktop)],
  ["studio desktop sidebar", statTextWidth(studioPanelWidth - studioRailWidth, 1, taskPadDesktop)]
]) {
  assert(width >= 60, `${label} import summary column must fit labels and counts without cramping (got ${width.toFixed(1)}px)`);
}
const pendingImportRowsNode = byId.get("pendingImportRows");
assert(pendingImportRowsNode && pendingImportRowsNode.closest("#pendingImportControls"), "pendingImportRows must live inside #pendingImportControls");
assert.equal(pendingImportRowsNode.getAttribute("class"), "data-table-scroll", "pendingImportRows must keep its scroll container class");
assert.equal(pendingImportRowsNode.getAttribute("tabindex"), "0", "pendingImportRows must stay keyboard reachable");
assert.equal(pendingImportRowsNode.getAttribute("aria-label"), "Import review table", "pendingImportRows must keep its accessible label");
const pendingReviewCss = [...stylesSource.matchAll(/#pendingImportRows[^{]*\{[^}]*\}/g)].map((match) => match[0]).join("\n");
assert(pendingReviewCss.length > 0, "styles.css must define scoped #pendingImportRows rules");
assert.doesNotMatch(pendingReviewCss, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i, "pending import review styles must use theme tokens, not hardcoded colors");
for (const [pattern, message] of [
  [/#pendingImportRows\s*\{[^}]*\bposition:\s*relative\b[^}]*\bmin-width:\s*0\b[^}]*\bmax-width:\s*100%[^}]*\boverflow-x:\s*clip\b/, "#pendingImportRows must contain visually hidden headers and prevent horizontal overflow"],
  [/#pendingImportRows \.review-table\s*\{[^}]*\bdisplay:\s*block\b[^}]*\bwidth:\s*100%[^}]*\bmin-width:\s*0\b[^}]*\bmax-width:\s*100%/, "#pendingImportRows table must drop the wide min-width and fit its container"],
  [/#pendingImportRows \.review-table caption\s*\{[^}]*\bdisplay:\s*block\b[^}]*\bwidth:\s*100%[^}]*\bheight:\s*auto\b[^}]*\boverflow:\s*visible\b[^}]*\bcolor:\s*var\(--muted\)[^}]*\boverflow-wrap:\s*anywhere\b/, "#pendingImportRows caption must remain visible and wrap without overflow"],
  [/#pendingImportRows \.review-table thead\s*\{[^}]*\bposition:\s*absolute\b[^}]*\bclip:\s*rect\(0,\s*0,\s*0,\s*0\)/, "#pendingImportRows thead must stay visually hidden rather than removed from semantics"],
  [/#pendingImportRows \.review-table tbody\s*\{[^}]*\bdisplay:\s*grid\b[^}]*\bmin-width:\s*0\b/, "#pendingImportRows tbody must stack rows in a shrinkable grid"],
  [/#pendingImportRows \.review-table tbody tr\s*\{[^}]*\bdisplay:\s*grid\b[^}]*\bmin-width:\s*0\b[^}]*\bborder:\s*1px solid var\(--line\)[^}]*\bborder-left:\s*3px solid var\(--line-strong\)[^}]*\bbackground:\s*var\(--panel\)/, "#pendingImportRows rows must render as compact theme-token cards"],
  [/#pendingImportRows \.review-table tbody tr\[data-row-state="ready"\]\s*\{[^}]*\bborder-left-color:\s*var\(--accent\)/, "ready review cards must use --accent"],
  [/#pendingImportRows \.review-table tbody tr\[data-row-state="excluded"\]\s*\{[^}]*\bborder-left-color:\s*var\(--danger\)/, "excluded review cards must use --danger"],
  [/#pendingImportRows \.review-table tbody tr:has\(\.import-review-empty\)\s*\{[^}]*\bborder-left-color:\s*var\(--line\)[^}]*\bbackground:\s*var\(--paper\)/, "empty review row must use neutral --line and --paper tokens"],
  [/#pendingImportRows \.review-table tbody tr > :is\(th, td\)\s*\{[^}]*\bmin-width:\s*0\b[^}]*\boverflow-wrap:\s*anywhere\b/, "review cells must shrink and wrap long names, codes, and status text"],
  [/#pendingImportRows \.review-table tbody tr > :is\(th, td\)\[data-label\]::before\s*\{[^}]*\bcontent:\s*attr\(data-label\);[^}]*\bcolor:\s*var\(--muted\)/, "stacked review cells must display accessible data-label headings"],
  [/#pendingImportRows \.review-table select\s*\{[^}]*\bwidth:\s*100%[^}]*\bmin-width:\s*0\b[^}]*\bmax-width:\s*100%[^}]*\bwhite-space:\s*normal\b[^}]*\boverflow-wrap:\s*anywhere\b/, "resolution select must fit and wrap inside narrow review cards"]
]) {
  assert.match(stylesSource, pattern, message);
}
const pendingTheadRule = stylesSource.match(/#pendingImportRows \.review-table thead\s*\{[^}]*\}/)?.[0] || "";
assert.doesNotMatch(pendingTheadRule, /display:\s*none|visibility:\s*hidden/, "#pendingImportRows thead must stay available to assistive tech");
assert.match(stylesSource, /\.data-table-scroll \.review-table\s*\{[^}]*\bmin-width:\s*420px\b/, "generic linked data table must keep its horizontal table minimum width");
assert.match(stylesSource, /\.data-table-scroll input,\s*\.data-table-scroll select\s*\{[^}]*\bmin-width:\s*100px;\s*max-width:\s*220px;/, "generic linked data table inputs must stay untouched");
assert.match(stylesSource, /\.data-table-scroll \.review-table caption\s*\{[^}]*\bwidth:\s*0;\s*height:\s*0;\s*overflow:\s*hidden;\s*font-size:\s*0;/, "generic linked data table caption rule must stay untouched");
assert.match(stylesSource, /#reviewTable\s*\{[^}]*\boverflow-x:\s*auto\b/, "post-import #reviewTable must stay untouched");
const reviewCardRule = stylesSource.match(/#pendingImportRows \.review-table tbody tr\s*\{[^}]*\}/)?.[0] || "";
const reviewCardPadMatch = reviewCardRule.match(/\bpadding:\s*(\d+)px(?:\s+(\d+)px)?/);
const reviewCardPadX = Number(reviewCardPadMatch?.[2] ?? reviewCardPadMatch?.[1]);
const reviewCardBorderLeft = Number(reviewCardRule.match(/\bborder-left:\s*(\d+)px/)?.[1]);
const reviewCardBorderRight = Number(reviewCardRule.match(/\bborder:\s*(\d+)px/)?.[1]);
const reviewCardContentWidth = (containerWidth) => containerWidth - reviewCardBorderLeft - reviewCardBorderRight - reviewCardPadX * 2;
for (const [label, width, minWidth] of [
  ["220px outer sidebar", reviewCardContentWidth(220 - 1 - taskPadDesktop * 2 - 15), 140],
  ["220px review container", reviewCardContentWidth(220), 180],
  ["studio desktop sidebar", reviewCardContentWidth(studioPanelWidth - studioRailWidth - 1 - taskPadDesktop * 2 - 15), 200],
  ["320px mobile viewport", reviewCardContentWidth(320 - 2 - taskPadMobile * 2 - 15), 220]
]) {
  assert(width >= minWidth, `${label} import review card must leave enough readable width (got ${width}px, expected >= ${minWidth}px)`);
}
console.log("Import review UI passed: scannable theme-token summary, single status live region, overflow guards, labelled native filter control and review actions");

assert.equal(el.exportFormatSelect.getAttribute("aria-describedby"), "exportFormatHelp");
assert(el.exportFormatHelp.closest("#panel-export"), "export format help must live inside #panel-export");
assert.equal(el.batchExportButton.getAttribute("aria-describedby"), "batchFormatHelp");
assert(el.batchFormatHelp.closest("#panel-export"), "batch format help must live inside #panel-export");
assert.deepEqual(nodes.filter((node) => node.tag === "option" && node.parentElement === el.exportFormatSelect).map((option) => option.getAttribute("value")), ["png", "jpeg", "svg", "html"]);
assert.match(html, /Save as PDF[\s\S]*cannot be reopened for editing/);
assert.match(html, /File → Save project file \(\.json\)/);
const beforeExportState = { transparent: state.transparent, exportWidth: state.exportWidth, exportHeight: state.exportHeight, format: el.exportFormatSelect.value };
try {
  el.batchScopesSelect.replaceChildren(element("option", { value: "PROV-0702200000" }));
  state.transparent = false; el.exportFormatSelect.value = "png";
  await emit(el.exportFormatSelect, "change");
  assert.equal(el.downloadMapButton.textContent, "Download PNG");
  assert.match(el.exportFormatHelp.textContent, /solid.*depends on your map settings/i);
  assert.equal(el.batchExportButton.disabled, false);
  state.transparent = true;
  context.syncExportFormatControls();
  assert.match(el.exportFormatHelp.textContent, /transparent.*depends on your map settings/i);
  el.exportFormatSelect.value = "jpeg";
  await emit(el.exportFormatSelect, "change");
  assert.equal(el.downloadMapButton.textContent, "Download JPEG");
  assert.match(el.exportFormatHelp.textContent, /solid background/i);
  assert.equal(el.batchExportButton.disabled, false);
  el.exportFormatSelect.value = "svg";
  await emit(el.exportFormatSelect, "change");
  assert.equal(el.downloadMapButton.textContent, "Download SVG");
  assert.match(el.exportFormatHelp.textContent, /scale/i);
  assert.equal(el.batchExportButton.disabled, false);
  el.exportFormatSelect.value = "html";
  await emit(el.exportFormatSelect, "change");
  assert.equal(el.downloadMapButton.textContent, "Download web page");
  assert.match(el.exportFormatHelp.textContent, /offline/i);
  assert.match(el.exportFormatHelp.textContent, /one map at a time/i);
  assert.equal(el.batchExportButton.disabled, true, "HTML must disable batch area ZIP download before clicking");
  assert.match(el.batchFormatHelp.textContent, /Not available for Interactive web page/i);
  el.exportFormatSelect.value = "png";
  await emit(el.exportFormatSelect, "change");
  assert.equal(el.batchExportButton.disabled, false, "switching back from HTML must re-enable batch download when areas exist");
  el.batchScopesSelect.replaceChildren();
  context.syncExportFormatControls();
  assert.equal(el.batchExportButton.disabled, true, "batch download must stay disabled when no areas exist");
} finally {
  state.transparent = beforeExportState.transparent;
  state.exportWidth = beforeExportState.exportWidth;
  state.exportHeight = beforeExportState.exportHeight;
  el.exportFormatSelect.value = beforeExportState.format;
  el.batchScopesSelect.replaceChildren();
  context.syncExportFormatControls();
}
console.log("Export UI passed: format-specific guidance, aria-describedby, PDF vs project save distinction, and HTML batch gating");

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const beforeExportGuard = {
  exportPng: context.exportPng,
  downloadDisabled: el.downloadMapButton.disabled,
  downloadBusy: el.downloadMapButton.getAttribute("aria-busy"),
  batchDisabled: el.batchExportButton.disabled,
  format: el.exportFormatSelect.value,
  batchChildren: [...el.batchScopesSelect.children]
};
try {
  el.batchScopesSelect.replaceChildren(element("option", { value: "PROV-0702200000" }));
  el.exportFormatSelect.value = "png";
  context.syncExportFormatControls();
  assert.equal(el.downloadMapButton.disabled, false);
  assert.equal(el.batchExportButton.disabled, false);

  const pending = deferred();
  let calls = 0;
  context.exportPng = () => { calls++; return pending.promise; };
  const first = emit(el.downloadMapButton, "click");
  const second = emit(el.downloadMapButton, "click");
  assert.equal(calls, 1, "double-clicking Download must not dispatch duplicate exports");
  assert.equal(el.downloadMapButton.disabled, true, "Download button must stay disabled while export is in flight");
  assert.equal(el.downloadMapButton.getAttribute("aria-busy"), "true", "Download button must set aria-busy while export is in flight");
  assert.equal(el.batchExportButton.disabled, true, "Batch button must stay disabled while single export is in flight");

  el.exportFormatSelect.value = "svg";
  await emit(el.exportFormatSelect, "change");
  assert.equal(el.downloadMapButton.textContent, "Download SVG", "format change must still refresh button label while busy");
  assert.equal(el.downloadMapButton.disabled, true, "format change must not re-enable Download button while export is in flight");
  assert.equal(el.downloadMapButton.getAttribute("aria-busy"), "true", "format change must preserve aria-busy while export is in flight");
  assert.equal(el.batchExportButton.disabled, true, "format change must not re-enable Batch button while single export is in flight");

  pending.resolve();
  await Promise.all([first, second]);
  assert.equal(el.downloadMapButton.disabled, false, "Download button must recover after export finishes");
  assert.equal(el.downloadMapButton.getAttribute("aria-busy"), null, "Download button must clear aria-busy after export finishes");
  assert.equal(el.batchExportButton.disabled, false, "Batch button must recover after single export finishes");
} finally {
  context.exportPng = beforeExportGuard.exportPng;
  el.downloadMapButton.disabled = beforeExportGuard.downloadDisabled;
  if (beforeExportGuard.downloadBusy === null) el.downloadMapButton.removeAttribute("aria-busy");
  else el.downloadMapButton.setAttribute("aria-busy", beforeExportGuard.downloadBusy);
  el.batchExportButton.disabled = beforeExportGuard.batchDisabled;
  el.exportFormatSelect.value = beforeExportGuard.format;
  el.batchScopesSelect.replaceChildren(...beforeExportGuard.batchChildren);
  context.syncExportFormatControls();
}
console.log("Export UI guard passed: double-click prevention, busy/disabled persistence across format changes, and finally recovery");

const beforeOnboarding = {
  builtInData: state.builtInData, columns: state.columns, mapMode: state.mapMode,
  placeOverrides: state.placeOverrides, placeCategories: state.placeCategories,
  generatedBoundaryStatus: state.generatedBoundaryStatus, selectedCode: state.selectedCode,
  activePanel: workspaceUi.activePanel, startDismissed: workspaceUi.startDismissed,
  observedSelection: workspaceUi.observedSelection, editorOpen: workspaceUi.editorOpen,
  isOpen: workspaceUi.isOpen, startHidden: el.startChoices.hidden, activeElement: document.activeElement
};
const onboardingFeatures = context.getAdminFeatures();
const emptyJoin = { valueByCode: new Map(), rawValueByCode: new Map(), importedRowByCode: new Map() };
const resetOnboarding = () => {
  Object.assign(state, { builtInData: "", columns: [], mapMode: "statistics", placeOverrides: {}, placeCategories: {}, generatedBoundaryStatus: "ready", selectedCode: null });
  delete workspaceUi.startDismissed;
  workspaceUi.activePanel = "places";
  workspaceUi.observedSelection = null;
  workspaceUi.editorOpen = false;
  el.startChoices.hidden = false;
};
try {
  resetOnboarding();
  state.generatedBoundaryStatus = "loading";
  context.renderWorkspace(emptyJoin, onboardingFeatures);
  assert.equal(el.startChoices.hidden, true, "startChoices must stay hidden while boundaries load");
  assert.equal(Boolean(workspaceUi.startDismissed), false, "passive loading render must not dismiss startChoices");
  state.generatedBoundaryStatus = "ready";
  context.renderWorkspace(emptyJoin, onboardingFeatures);
  assert.equal(el.startChoices.hidden, false, "genuine initial idle startup must show startChoices");
  context.setActivePanel("places");
  context.renderWorkspace(emptyJoin, onboardingFeatures);
  assert.equal(Boolean(workspaceUi.startDismissed), false, "places panel must not dismiss startChoices on idle startup");
  assert.equal(el.startChoices.hidden, false);
  context.setActivePanel("data", { open: false });
  context.renderWorkspace(emptyJoin, onboardingFeatures);
  assert.equal(Boolean(workspaceUi.startDismissed), false, "passive non-opening panel change must not dismiss startChoices");
  assert.equal(el.startChoices.hidden, false);

  for (const panel of ["data", "appearance", "design", "export"]) {
    const tab = document.querySelector(`[data-panel="${panel}"]`);
    assert(tab, `missing task tab for ${panel}`);
    resetOnboarding();
    await emit(tab, "click");
    assert.equal(workspaceUi.activePanel, panel);
    assert.equal(workspaceUi.startDismissed, true, `clicking ${panel} tab must dismiss startChoices`);
    assert.equal(el.startChoices.hidden, true, `clicking ${panel} tab must hide startChoices immediately`);
    context.renderWorkspace(emptyJoin, onboardingFeatures);
    assert.equal(el.startChoices.hidden, true, `passive render after clicking ${panel} tab must keep startChoices hidden`);
  }

  for (const button of document.querySelectorAll("[data-open-panel]").filter((node) => ["data", "appearance", "design", "export"].includes(node.dataset.openPanel))) {
    const panel = button.dataset.openPanel;
    resetOnboarding();
    await emit(button, "click");
    assert.equal(workspaceUi.activePanel, panel);
    assert.equal(workspaceUi.startDismissed, true, `opening ${panel} from mobile taskbar must dismiss startChoices`);
    assert.equal(el.startChoices.hidden, true);
  }

  const taskTabs = [...el.taskTabs.querySelectorAll("[data-panel]")];
  const placesTab = taskTabs.find((tab) => tab.dataset.panel === "places");
  const placesIndex = taskTabs.indexOf(placesTab);
  assert(placesTab && placesIndex >= 0, "task tabs must include places");
  for (const key of ["ArrowRight", "ArrowLeft", "Home", "End"]) {
    const targetIndex = key === "Home" ? 0 : key === "End" ? taskTabs.length - 1
      : (placesIndex + (key === "ArrowRight" ? 1 : -1) + taskTabs.length) % taskTabs.length;
    const expectedPanel = taskTabs[targetIndex].dataset.panel;
    resetOnboarding();
    placesTab.focus();
    await emit(el.taskTabs, "keydown", { key });
    assert.equal(workspaceUi.activePanel, expectedPanel, `keyboard ${key} must switch to ${expectedPanel}`);
    assert.equal(document.activeElement, taskTabs[targetIndex], `keyboard ${key} must focus ${expectedPanel} tab`);
    assert.equal(Boolean(workspaceUi.startDismissed), expectedPanel !== "places", `keyboard ${key} dismissal must match target ${expectedPanel}`);
    assert.equal(el.startChoices.hidden, expectedPanel !== "places");
  }

  resetOnboarding();
  await emit(el.openExportButton, "click");
  assert.equal(workspaceUi.activePanel, "export");
  assert.equal(workspaceUi.startDismissed, true, "header Export button must dismiss startChoices");
  assert.equal(el.startChoices.hidden, true);

  resetOnboarding();
  context.inspectorActive = () => true;
  try {
    context.setActivePanel("appearance");
    assert.equal(workspaceUi.startDismissed, true, "appearance navigation must dismiss startChoices even when studio inspector is active");
    assert.equal(el.startChoices.hidden, true);
  } finally { delete context.inspectorActive; }

  resetOnboarding();
  await emit(byId.get("closeStartButton"), "click");
  assert.equal(workspaceUi.startDismissed, true);
  assert.equal(el.startChoices.hidden, true);
  assert.equal(document.activeElement, el.fitMapButton, "Just look around must keep focus on Fit map");

  resetOnboarding();
  await emit(byId.get("startImportButton"), "click");
  assert.equal(workspaceUi.startDismissed, true);
  assert.equal(el.startChoices.hidden, true);
  assert.equal(workspaceUi.activePanel, "data");
  assert(document.activeElement?.closest("#panel-data"), "import starter card must focus Data panel controls");
} finally {
  Object.assign(state, {
    builtInData: beforeOnboarding.builtInData, columns: beforeOnboarding.columns, mapMode: beforeOnboarding.mapMode,
    placeOverrides: beforeOnboarding.placeOverrides, placeCategories: beforeOnboarding.placeCategories,
    generatedBoundaryStatus: beforeOnboarding.generatedBoundaryStatus, selectedCode: beforeOnboarding.selectedCode
  });
  workspaceUi.activePanel = beforeOnboarding.activePanel;
  if (beforeOnboarding.startDismissed === undefined) delete workspaceUi.startDismissed;
  else workspaceUi.startDismissed = beforeOnboarding.startDismissed;
  workspaceUi.observedSelection = beforeOnboarding.observedSelection;
  workspaceUi.editorOpen = beforeOnboarding.editorOpen;
  workspaceUi.isOpen = beforeOnboarding.isOpen;
  el.startChoices.hidden = beforeOnboarding.startHidden;
  document.activeElement = beforeOnboarding.activeElement;
}
console.log("Onboarding dismissal passed: idle startup preserved, explicit task/keyboard/Export/inspector navigation dismisses overlay, starter actions and focus preserved");

{
  const prevGetVisibleFeatures = context.getVisibleFeatures;
  const prevGetScope = context.getScope;
  const prevDownloadBlob = context.downloadBlob;
  const prevConfirm = context.confirmDataReplacement;
  const prevRender = context.render;
  const prevStateSnapshot = {
    builtInData: state.builtInData,
    rate: state.rate,
    importedRows: state.importedRows,
    columns: state.columns,
    keyColumn: state.keyColumn,
    valueColumn: state.valueColumn,
    labelColumn: state.labelColumn,
    placeOverrides: state.placeOverrides,
    selectedCode: state.selectedCode,
    comparison: state.comparison,
    importProvenance: state.importProvenance,
    sourceNote: state.sourceNote,
    projectName: state.projectName,
    layoutTitle: state.layoutTitle
  };
  const prevAreaFilter = el.areaFilterInput.value;
  try {
    const templateFeatures = [{ code: "001", name: "=demo", level: "region" }];
    context.getVisibleFeatures = () => templateFeatures;
    context.getScope = () => ({ name: "Philippines" });
    context.confirmDataReplacement = async () => true;
    context.render = () => {};
    let templateBlob = null;
    context.downloadBlob = (blob) => { templateBlob = blob; };
    await emit(el.downloadTemplateButton, "click");
    const templateCsv = await templateBlob.text();
    assert.equal(templateCsv, "psgc_code,name,value,label\n001,'=demo,,", "downloaded template CSV must neutralize formula-like names");
    await emit(el.loadExampleValues, "click");
    assert.equal(state.importedRows[0].name, "=demo", "internal loadExampleValues serialization must preserve raw names");
  } finally {
    context.getVisibleFeatures = prevGetVisibleFeatures;
    context.getScope = prevGetScope;
    context.downloadBlob = prevDownloadBlob;
    context.confirmDataReplacement = prevConfirm;
    context.render = prevRender;
    Object.assign(state, prevStateSnapshot);
    el.areaFilterInput.value = prevAreaFilter;
  }
}

{
  assert.match(layoutsSource, /normalizeGeographySearchKey/, "renderPlaceList must reuse normalizeGeographySearchKey for consistent search results");
  assert.match(layoutsSource, /matchesGeographySearch/, "renderPlaceList must reuse matchesGeographySearch for consistent alias search");
  const placeListNodes = {
    placeListTitle: { textContent: "" },
    placeListUnit: { textContent: "" },
    placeListNote: { textContent: "" }
  };
  const placeListEl = {
    placeList: { innerHTML: "", classList: { add() {}, remove() {} } },
    geographySearchInput: { value: "" },
    placeListSection: { hidden: false }
  };
  const placeListContext = vm.createContext({
    Map, Set, Number, String, Math,
    setTimeout: () => 0,
    document: { getElementById: (id) => placeListNodes[id] },
    el: placeListEl,
    state: { mapMode: "statistics", missingColor: "#cccccc", selectedCode: null, statisticLabel: "", rate: "none", level: "city", scopeId: "PH" },
    renderedJoin: { valueByCode: new Map() },
    renderedFeatures: [
      { code: "1380500000", name: "Las Piñas", level: "city", adminType: "highly_urbanized_city", regionCode: "1300000000" },
      { code: "1381000000", name: "City of Parañaque", level: "city", adminType: "highly_urbanized_city", regionCode: "1300000000" },
      { code: "0702200000", name: "Cebu", level: "province", regionCode: "0700000000" },
      { code: "0730600000", name: "City of Cebu", level: "city", adminType: "highly_urbanized_city", regionCode: "0700000000" }
    ],
    renderedScale: null,
    normalizeGeographySearchKey: context.normalizeGeographySearchKey,
    matchesGeographySearch: context.matchesGeographySearch,
    rankedPlaces: () => [],
    activeMetricDetails: () => ({ unit: "" }),
    categoryForPlace: () => null,
    shortPlaceName: (name) => name || "",
    placeParents: () => [],
    getFeatureFill: () => "#cccccc",
    escapeAttr: context.escapeAttr,
    escapeHtml: context.escapeHtml,
    formatNumber: (value) => String(value)
  });
  vm.runInContext(layoutsSource, placeListContext, { filename: "src/layouts.js" });

  placeListEl.geographySearchInput.value = "  las\t\u00a0  pinas  ";
  placeListContext.renderPlaceList();
  assert.equal(placeListNodes.placeListTitle.textContent, "1 match");
  assert.match(placeListEl.placeList.innerHTML, /data-place="1380500000"/);
  assert.match(placeListEl.placeList.innerHTML, /Las Piñas/);

  placeListEl.geographySearchInput.value = "City of Las Piñas";
  placeListContext.renderPlaceList();
  assert.equal(placeListNodes.placeListTitle.textContent, "1 match");
  assert.match(placeListEl.placeList.innerHTML, /data-place="1380500000"/);
  assert.match(placeListEl.placeList.innerHTML, /Las Piñas/);

  placeListEl.geographySearchInput.value = "paranaque";
  placeListContext.renderPlaceList();
  assert.equal(placeListNodes.placeListTitle.textContent, "1 match");
  assert.match(placeListEl.placeList.innerHTML, /data-place="1381000000"/);
  assert.match(placeListEl.placeList.innerHTML, /City of Parañaque/);

  placeListEl.geographySearchInput.value = "  paranaque\tcity  ";
  placeListContext.renderPlaceList();
  assert.equal(placeListNodes.placeListTitle.textContent, "1 match");
  assert.match(placeListEl.placeList.innerHTML, /data-place="1381000000"/);
  assert.match(placeListEl.placeList.innerHTML, /City of Parañaque/);

  placeListEl.geographySearchInput.value = "  cebu  ";
  placeListContext.renderPlaceList();
  assert.equal(placeListNodes.placeListTitle.textContent, "2 matches");
  assert.match(placeListEl.placeList.innerHTML, /data-place="0702200000"/);
  assert.match(placeListEl.placeList.innerHTML, /data-place="0730600000"/);

  placeListEl.geographySearchInput.value = " 0730600000 ";
  placeListContext.renderPlaceList();
  assert.equal(placeListNodes.placeListTitle.textContent, "1 match");
  assert.match(placeListEl.placeList.innerHTML, /data-place="0730600000"/);

  for (const noMatch of ["\u0301", "13805\u030100000", "No such place", "Municipality of Paranaque"]) {
    placeListEl.geographySearchInput.value = noMatch;
    placeListContext.renderPlaceList();
    assert.equal(placeListNodes.placeListTitle.textContent, "0 matches", "non-matching place-list query must return zero matches: " + noMatch);
    assert.equal(placeListEl.placeList.innerHTML, "");
    assert.match(placeListNodes.placeListNote.textContent, /No place on this map/);
  }

  const originalContextNormalize = context.normalizeGeographySearchKey;
  let placeListAliasNormalizations = 0;
  context.normalizeGeographySearchKey = (value) => { placeListAliasNormalizations++; return originalContextNormalize(value); };
  try {
    const freshPlaceListFeatures = [
      { code: "1380500001", name: "Las Piñas", level: "city", adminType: "highly_urbanized_city", regionCode: "1300000000" },
      { code: "1381000001", name: "City of Parañaque", level: "city", adminType: "highly_urbanized_city", regionCode: "1300000000" },
      { code: "0702200001", name: "Cebu", level: "province", regionCode: "0700000000" },
      { code: "0730600001", name: "City of Cebu", level: "city", adminType: "highly_urbanized_city", regionCode: "0700000000" }
    ];
    placeListContext.renderedFeatures = freshPlaceListFeatures;

    placeListAliasNormalizations = 0;
    placeListEl.geographySearchInput.value = "zzznomatch";
    placeListContext.renderPlaceList();
    assert.equal(placeListNodes.placeListTitle.textContent, "0 matches");
    assert.equal(placeListAliasNormalizations, 4, "first place-list query must normalize each feature once");

    placeListAliasNormalizations = 0;
    placeListEl.geographySearchInput.value = "paranaque city";
    placeListContext.renderPlaceList();
    assert.equal(placeListNodes.placeListTitle.textContent, "1 match");
    assert.match(placeListEl.placeList.innerHTML, /data-place="1381000001"/);
    assert.equal(placeListAliasNormalizations, 0, "repeated place-list query must reuse cached feature aliases");

    freshPlaceListFeatures[1].name = "City of Makati";
    placeListAliasNormalizations = 0;
    placeListEl.geographySearchInput.value = "makati city";
    placeListContext.renderPlaceList();
    assert.equal(placeListNodes.placeListTitle.textContent, "1 match");
    assert.match(placeListEl.placeList.innerHTML, /data-place="1381000001"/);
    assert.equal(placeListAliasNormalizations, 1, "mutating one feature name must invalidate only that feature in place-list search");
  } finally {
    context.normalizeGeographySearchKey = originalContextNormalize;
  }
}
console.log("Place-list search normalization passed: accent-insensitive names, irregular whitespace, code matching, and zero-match handling");
