import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

function node(tag) {
  const result = { tag, attributes: {}, children: [], style: {}, dataset: {}, textContent: "", selectedOptions: [], open: false,
    setAttribute(key, value) { this.attributes[key] = String(value); }, getAttribute(key) { return this.attributes[key] ?? null; }, removeAttribute(key) { delete this.attributes[key]; },
    appendChild(child) { child.remove(); child.parent = this; this.children.push(child); return child; }, remove() { if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this); this.parent = null; },
    get firstChild() { return this.children[0] || null; },
    insertBefore(child, before) { child.remove(); const index = this.children.indexOf(before); child.parent = this; this.children.splice(index < 0 ? this.children.length : index, 0, child); return child; },
    cloneNode(deep) { const copy = node(this.tag); copy.attributes = { ...this.attributes }; copy.textContent = this.textContent; if (deep) this.children.forEach((child) => copy.appendChild(child.cloneNode(true))); return copy; },
    getBoundingClientRect: () => ({ width: 900, height: 700 }), showModal() { this.open = true; }, close() { this.open = false; },
    querySelectorAll(selector) {
      const matches = (child) => selector.split(",").some((item) => { item = item.trim(); return item.startsWith(".") ? (child.attributes.class || "").split(/\s+/).includes(item.slice(1)) : item.startsWith("[") ? Object.hasOwn(child.attributes, item.slice(1, -1)) : child.tag === item; });
      const result = []; const visit = (parent) => parent.children.forEach((child) => { if (matches(child)) result.push(child); visit(child); }); visit(this); return result;
    },
    classList: { add() {}, remove() {}, toggle() {} }
  };
  return result;
}

const calls = [], revoked = [];
const context = vm.createContext({ console, Blob, TextEncoder, TextDecoder, Uint8Array, Uint32Array, DataView, AbortController, DOMException, Intl, setTimeout, clearTimeout,
  URL: { createObjectURL: () => "blob:test", revokeObjectURL: (url) => revoked.push(url) },
  Image: function () { Object.defineProperty(this, "src", { set: () => this.onload() }); },
  document: { activeElement: null, addEventListener() {}, createElementNS: (_namespace, tag) => node(tag),
    createElement: () => ({ getContext: () => ({ clearRect() { calls.push("clear"); }, fillRect() { calls.push("fill"); }, drawImage() { calls.push("draw"); } }), toBlob(callback, type) { callback(new Blob(["encoded"], { type })); } }) }
});
for (const name of ["data", "state", "utils", "csv", "classification", "render-utils", "export", "map-presentation", "map-editing", "app"]) vm.runInContext(await readFile(`src/${name}.js`, "utf8"), context, { filename: `src/${name}.js` });
const { state, el, layoutEditor } = vm.runInContext("({ state, el, layoutEditor })", context);
el.mapSvg = node("svg"); el.labelStatus = node("p"); el.exportStatus = node("p");
const plain = (value) => JSON.parse(JSON.stringify(value));
const base = plain(vm.runInContext("PROJECT_STATE_DEFAULTS", context));

const candidate = context.validateProjectState({ ...base, mapMode: "categories", categoryGroups: [{ id: "group-1", name: "Priority", color: "#123456", pattern: "dots" }], placeCategories: { "0702200000": "group-1" },
  hiddenCodes: ["0702200000", "bad", "0702200000"], isolatedCodes: [], isolationLevel: "province", legendColumns: 99, showInset: true, insetCode: "0702200000", insetPosition: { x: 2, y: -1 }, labelMode: "callout", classification: "natural" });
assert.equal(candidate.categoryGroups[0].pattern, "dots"); assert.equal(candidate.legendColumns, 4);
assert.deepEqual(plain(candidate.hiddenCodes), ["0702200000"]); assert.deepEqual(plain(candidate.isolatedCodes), []);
assert.deepEqual(plain(candidate.insetPosition), { x: 1, y: 0 }); assert.equal(candidate.labelMode, "callout"); assert.equal(candidate.classification, "natural");
assert.equal(context.validateProjectState({ ...base, comparison: { enabled: true, baselineColumn: "missing", currentColumn: "also_missing" } }), null);
assert.equal(context.validateProjectState({ ...base, importProvenance: { fileName: { toString: 3, valueOf: null } } }).importProvenance.fileName, "");

Object.assign(state, candidate); state.isolatedCodes = null; state.hiddenCodes = [];
const definitions = node("defs"); context.renderCategoryPatterns(definitions, [0, 0, 100, 100]);
assert.equal(definitions.children[0].attributes.id, "category-pattern-group-1"); assert.equal(definitions.children[0].children[0].attributes.fill, "#123456");
assert.equal(context.getFeatureFill({ code: "0702200000" }, NaN, {}), "url(#category-pattern-group-1)");
state.categoryGroups.push({ id: "group-2", name: "Second", color: "#abcdef", pattern: "diagonal" });
assert.equal(context.moveCategoryGroup("group-2", -1), true); assert.equal(state.categoryGroups[0].name, "Second");
assert.equal(context.moveCategoryGroup("group-2", -1), false);

const square = [{ x: 20, y: 20 }, { x: 30, y: 20 }, { x: 30, y: 30 }, { x: 20, y: 30 }];
const feature = { code: "0702200000", name: "Cebu", level: "province", polygons: [square] };
const other = { code: "0702300000", name: "Other", level: "province", polygons: [[...square.map(({ x, y }) => ({ x: x + 30, y }))]] };
context.featureByCode = (code) => [feature, other].find((item) => item.code === code);
context.getVisibleFeatures = () => [feature, other];
state.placeCategories[other.code] = "group-2"; state.legendColumns = 2;
const join = { valueByCode: new Map([[feature.code, 0], [other.code, 10]]), importedRowByCode: new Map() };
const legendTarget = node("svg"); context.renderMapLegend({}, [feature, other], join, [0, 0, 100, 100], legendTarget);
const legend = legendTarget.children[0], swatches = legend.children.filter((child) => child.tag === "rect").slice(1);
assert.equal(swatches.length, 2); assert.notEqual(swatches[0].attributes.x, swatches[1].attributes.x);
assert(swatches.every((swatch) => /^url\(#category-pattern-/.test(swatch.attributes.fill)), "legend swatches must use the same patterns as geography");
assert(!JSON.stringify(legend, (key, value) => key === "parent" ? undefined : value).includes("NaN"));

state.mapMode = "statistics"; state.showInset = true; state.insetCode = feature.code;
context.getScope = () => ({ type: "country" });
const insetTarget = node("svg"); context.renderMapInset([0, 0, 100, 100], insetTarget, join, { colorForValue: () => "#ff0000" });
const insetPath = insetTarget.children[0].children.find((child) => child.tag === "svg").children[0];
assert.equal(insetPath.attributes.d, context.mapGeometryPath(feature)); assert.equal(insetPath.attributes.fill, "#ff0000", "inset must use the map's scale, not reclassify one place");
state.hiddenCodes = [feature.code]; const hiddenInset = node("svg"); context.renderMapInset([0, 0, 100, 100], hiddenInset, join); assert.equal(hiddenInset.children.length, 0, "hidden places must not reappear in the inset");
state.hiddenCodes = []; state.isolatedCodes = []; state.isolationLevel = state.level;
const isolatedInset = node("svg"); context.renderMapInset([0, 0, 100, 100], isolatedInset, join); assert.equal(isolatedInset.children.length, 0, "empty isolation must hide the inset too");
assert.throws(() => context.batchMapSvg([feature], join), /No visible places/, "batch exports must honor empty isolation");
state.isolatedCodes = null; state.isolationLevel = null;
context.getVisibleFeatures = () => [other];
const outsideInset = node("svg"); context.renderMapInset([0, 0, 100, 100], outsideInset, join);
assert.equal(outsideInset.children.length, 0, "an inset from a previous area or map level must not appear in another map");
context.getVisibleFeatures = () => [feature, { ...other, code: feature.code }];
const repeatedInset = node("svg"); context.renderMapInset([0, 0, 100, 100], repeatedInset, join);
assert.equal(repeatedInset.children[0].children.find((child) => child.tag === "svg").children.length, 2, "all geometry records sharing the inset code must be retained");
context.getVisibleFeatures = () => [feature, other];
const callouts = node("svg"); context.renderCalloutLabels([feature], join, [0, 0, 100, 100], callouts);
assert.equal(callouts.children[0].children[2].textContent, "0", "callouts preserve valid zero statistics");

calls.length = 0; await context.rasterMapBlob("<svg/>", { width: 800, height: 800, transparent: true, type: "image/png" });
assert.deepEqual(calls, ["clear", "draw"]);
calls.length = 0; const jpeg = await context.rasterMapBlob("<svg/>", { width: 800, height: 800, transparent: true, type: "image/jpeg" });
assert.deepEqual(calls, ["clear", "fill", "draw"]); assert.equal(jpeg.type, "image/jpeg");
await assert.rejects(context.rasterMapBlob("<svg/>", { width: 0, height: 800 }), /dimensions/);
const originalCreate = context.document.createElement;
context.document.createElement = () => ({ getContext: () => null });
await assert.rejects(context.rasterMapBlob("<svg/>", { width: 800, height: 800 }), /canvas/);
context.document.createElement = originalCreate; assert(revoked.length >= 3);

const input = new TextEncoder().encode("123456789"); assert.equal(context.zipCrc32(input), 0xcbf43926);
const archive = new Uint8Array(await context.storedZip([{ name: "sample.svg", bytes: input }]).arrayBuffer()), archiveView = new DataView(archive.buffer);
assert.equal(archiveView.getUint32(0, true), 0x04034b50); assert.equal(archiveView.getUint32(14, true), 0xcbf43926);
assert.equal(new TextDecoder().decode(archive.slice(40, 49)), "123456789");
assert.equal(archiveView.getUint32(archive.length - 22, true), 0x06054b50);
assert.throws(() => context.storedZip([{ name: "../escape.svg", bytes: input }]), /filename/);

const preview = node("svg"); preview.setAttribute("viewBox", "0 0 100 100");
state.borderColor = "#112233"; state.borderWidth = 0.7; state.transparent = true;
for (const record of [1, 4001]) {
  const selected = node("g"); selected.setAttribute("class", "map-feature is-selected"); selected.setAttribute("data-record", record); selected.setAttribute("role", "button"); selected.setAttribute("tabindex", "0");
  const path = node("path"); path.setAttribute("stroke", "#ff9900"); path.setAttribute("stroke-width", "2.1"); selected.appendChild(path); preview.appendChild(selected);
}
const outline = node("path"); outline.setAttribute("data-editor-only", "true"); preview.appendChild(outline);
let serializedTree; context.XMLSerializer = function () { this.serializeToString = (tree) => { serializedTree = tree; return "<svg/>"; }; };
el.mapSvg = preview; context.serializeMapSvg();
assert.equal(serializedTree.querySelectorAll(".is-selected, [data-editor-only]").length, 0, "SVG must omit inspect/bulk editor markers");
assert.equal(serializedTree.querySelectorAll(".map-feature").length, 2);
for (const group of serializedTree.querySelectorAll(".map-feature")) {
  assert.equal(group.children[0].getAttribute("stroke"), "#112233"); assert.equal(group.children[0].getAttribute("stroke-width"), "0.7", "individual and batched selected groups must use project borders in output");
}
assert.equal(preview.querySelectorAll(".is-selected").length, 2, "export cleanup must only modify the clone");
assert.equal(preview.children[0].children[0].getAttribute("stroke"), "#ff9900");

{
  // Downloaded SVGs are named and described from drawn text only.
  const layoutText = (id, lines) => {
    const group = node("g"); group.setAttribute("data-layout-item", id);
    for (const line of lines) { const text = node("text"); text.textContent = line; group.appendChild(text); }
    return group;
  };
  const legendGroup = layoutText("legend", []);
  const add = (tag, textContent = "", anchor) => { const child = node(tag); child.textContent = textContent; if (anchor) child.setAttribute("text-anchor", anchor); legendGroup.appendChild(child); };
  add("rect"); add("text", "Cases"); add("text", "(per 1,000)"); add("rect"); add("text", "0", "middle"); add("text", "10", "middle"); add("rect"); add("text", "No"); add("text", "statistic");
  const described = node("svg"); described.setAttribute("viewBox", "0 0 100 100");
  for (const item of [layoutText("title", ["Sample <map> &", "title"]), layoutText("subtitle", ["Synthetic subtitle"]), legendGroup, layoutText("source", ["Fixture note.", "2025 · Test source"])]) described.appendChild(item);
  state.projectName = "private-project-name"; state.importedRows = [{ secret: "raw-row-value" }];
  el.mapSvg = described; context.serializeMapSvg({ describe: true });
  const [title, description] = serializedTree.children;
  assert.equal(title.tag, "title"); assert.equal(title.textContent, "Sample <map> & title");
  assert.equal(description.tag, "desc");
  assert.equal(description.textContent, "Subtitle: Synthetic subtitle. Legend: Cases (per 1,000): 0; 10; No statistic. Source note: Fixture note. 2025 · Test source.");
  assert.equal(serializedTree.getAttribute("role"), "img"); assert.equal(serializedTree.getAttribute("aria-label"), null);
  assert.equal(serializedTree.getAttribute("aria-labelledby"), title.getAttribute("id"));
  assert.equal(serializedTree.getAttribute("aria-describedby"), description.getAttribute("id"));
  const firstId = title.getAttribute("id");
  context.serializeMapSvg({ describe: true });
  assert.notEqual(serializedTree.children[0].getAttribute("id"), firstId, "each export needs its own IDs");
  assert.equal(described.querySelectorAll("title, desc").length, 0, "the live map must not change");
  context.serializeMapSvg();
  assert.equal(serializedTree.querySelectorAll("title, desc").length, 0, "print, raster and web page output stay as before");

  el.mapSvg = node("svg"); el.mapSvg.setAttribute("viewBox", "0 0 100 100");
  context.serializeMapSvg({ describe: true });
  assert.equal(serializedTree.children[0].textContent, "Map", "a hidden title must not fall back to the project name");
  assert.equal(serializedTree.children[1].textContent, "No legend is shown.");
}
el.mapSvg = node("svg");

Object.assign(state, base); state.boundarySource = "fixture"; state.selectedCode = feature.code; state.placeOverrides = { [feature.code]: { value: "0", label: "Keep" } }; state.hiddenCodes = [other.code];
el.batchScopesSelect = node("select"); el.batchScopesSelect.selectedOptions = [{ value: "PROV-0702200000" }]; el.exportFormatSelect = { value: "svg" };
el.batchProgressDialog = node("dialog"); el.batchProgressText = node("p");
context.getScopes = () => [{ id: "PROV-0702200000", name: "Cebu", type: "province", allowedLevels: ["province"] }];
context.flushProjectSession = async () => {}; context.projectSession = { applying: false }; context.render = () => {};
context.buildJoin = () => join;
const originalBatch = context.batchMapSvg; context.batchMapSvg = (features) => { assert.deepEqual(plain(features.map((item) => item.code)), [feature.code], "ZIP export must omit hidden geometry"); return "<svg/>"; };
let downloaded; context.downloadBlob = (blob, name) => { downloaded = { blob, name }; };
vm.runInContext("mapViewBox = [1,2,3,4]", context);
const before = JSON.stringify(state);
await context.exportScopeBatch();
assert(downloaded.name.endsWith("-areas.zip")); assert.equal(JSON.stringify(state), before); assert.equal(context.projectSession.applying, false); assert.equal(el.batchProgressDialog.open, false);
assert.deepEqual(plain(vm.runInContext("mapViewBox", context)), [1, 2, 3, 4]);
context.batchMapSvg = () => { throw new Error("Synthetic encoding failure"); };
await context.exportScopeBatch(); assert.match(el.exportStatus.textContent, /Synthetic encoding failure/); assert.equal(JSON.stringify(state), before); assert.equal(context.projectSession.applying, false);
context.batchMapSvg = () => { vm.runInContext("batchExportJob.abort()", context); return "<svg/>"; };
await context.exportScopeBatch(); assert.match(el.exportStatus.textContent, /cancelled/); assert.equal(JSON.stringify(state), before); assert.equal(el.batchProgressDialog.open, false);
context.batchMapSvg = originalBatch;
const referenceNode = (attributes, children = []) => ({
  getAttribute(key) { return attributes[key] ?? null; },
  setAttribute(key, value) { attributes[key] = String(value); },
  get attributes() { return Object.entries(attributes).map(([name, value]) => ({ name, value })); },
  querySelectorAll() { return children.flatMap((child) => [child, ...child.querySelectorAll("*")]); }
});
const printPattern = referenceNode({ id: "category-pattern-group-3" });
const printClip = referenceNode({ id: "map-viewport-clip" });
const printPath = referenceNode({ fill: "url(#category-pattern-group-3)", "clip-path": "url( '#map-viewport-clip' )" });
const printUse = referenceNode({ href: "#category-pattern-group-3", style: "filter:url(https://example.test/filter.svg#external)" });
const printRoot = referenceNode({ id: "mapSvg" }, [printPattern, printClip, printPath, printUse]);
context.namespaceSvgReferences(printRoot, "print-map-");
assert.equal(printPattern.getAttribute("id"), "print-map-category-pattern-group-3");
assert.equal(printPath.getAttribute("fill"), "url(#print-map-category-pattern-group-3)");
assert.equal(printPath.getAttribute("clip-path"), "url(#print-map-map-viewport-clip)");
assert.equal(printUse.getAttribute("href"), "#print-map-category-pattern-group-3");
assert.equal(printUse.getAttribute("style"), "filter:url(https://example.test/filter.svg#external)");
el.batchScopesSelect.replaceChildren = function (...items) { this.children = items; };
el.batchTypeSelect = { value: "province" };
el.batchExportButton = { disabled: false };
el.exportFormatSelect.value = "html";
context.syncBatchScopeOptions();
assert.equal(el.batchExportButton.disabled, true, "batch export button must stay disabled for interactive HTML");
await context.exportScopeBatch();
assert.match(el.exportStatus.textContent, /PNG, JPEG or SVG.*one at a time/i, "batch export must still guard interactive HTML before running");
assert.equal(JSON.stringify(state), before);
assert.equal(el.batchProgressDialog.open, false);
el.exportFormatSelect.value = "svg";
context.syncBatchScopeOptions();
assert.equal(el.batchExportButton.disabled, false, "switching back to SVG must re-enable batch export when scopes exist");
const previousGetScopes = context.getScopes;
context.getScopes = () => [];
context.syncBatchScopeOptions();
assert.equal(el.batchExportButton.disabled, true, "batch export must stay disabled when no matching scopes exist");
context.getScopes = previousGetScopes;

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const prevExportFns = {
  exportPng: context.exportPng,
  exportJpeg: context.exportJpeg,
  exportSvg: context.exportSvg,
  exportInteractive: context.exportInteractive,
  flushProjectSession: context.flushProjectSession
};
const prevDownloadButton = el.downloadMapButton;
const prevBatchButton = el.batchExportButton;
const prevBatchChildren = [...el.batchScopesSelect.children];
const prevFormat = el.exportFormatSelect.value;
try {
  el.downloadMapButton = node("button");
  el.downloadMapButton.disabled = false;
  el.batchExportButton = { disabled: false };
  el.batchScopesSelect.replaceChildren(node("option"));
  for (const [format, fnName] of [["png", "exportPng"], ["jpeg", "exportJpeg"], ["svg", "exportSvg"], ["html", "exportInteractive"]]) {
    const pending = deferred();
    let count = 0;
    context[fnName] = () => { count++; return pending.promise; };
    el.exportFormatSelect.value = format;
    const first = context.downloadCurrentMap();
    const second = context.downloadCurrentMap();
    assert.equal(count, 1, `duplicate ${format} click must not start a second export`);
    assert.equal(el.downloadMapButton.disabled, true, `${format} export must disable download button while in flight`);
    assert.equal(el.downloadMapButton.getAttribute("aria-busy"), "true", `${format} export must mark download button aria-busy while in flight`);
    assert.equal(el.batchExportButton.disabled, true, `${format} export must disable batch export while in flight`);
    context.syncBatchScopeOptions();
    assert.equal(el.batchExportButton.disabled, true, `syncBatchScopeOptions must keep batch export disabled during ${format} export`);
    await context.exportScopeBatch();
    assert.equal(el.batchProgressDialog.open, false, `batch export must not overlap with in-flight ${format} export`);
    assert.equal(vm.runInContext("batchExportJob", context), null);
    pending.resolve();
    await Promise.all([first, second]);
    assert.equal(el.downloadMapButton.disabled, false, `${format} export must re-enable download button in finally`);
    assert.equal(el.downloadMapButton.getAttribute("aria-busy"), null, `${format} export must clear aria-busy in finally`);
    assert.equal(el.batchExportButton.disabled, format === "html", `${format} export must restore batch button state in finally`);
  }

  const failing = deferred();
  let svgCount = 0;
  context.exportSvg = () => { svgCount++; return failing.promise; };
  el.exportFormatSelect.value = "svg";
  const rejected = context.downloadCurrentMap();
  assert.equal(el.downloadMapButton.disabled, true);
  assert.equal(el.downloadMapButton.getAttribute("aria-busy"), "true");
  assert.equal(el.batchExportButton.disabled, true);
  failing.reject(new Error("Synthetic single export failure"));
  await assert.rejects(rejected, /Synthetic single export failure/);
  assert.equal(el.downloadMapButton.disabled, false, "rejected single export must recover download button");
  assert.equal(el.downloadMapButton.getAttribute("aria-busy"), null, "rejected single export must clear aria-busy");
  assert.equal(el.batchExportButton.disabled, false, "rejected single export must restore batch button");
  const retry = deferred();
  context.exportSvg = () => { svgCount++; return retry.promise; };
  const retried = context.downloadCurrentMap();
  retry.resolve();
  await retried;
  assert.equal(svgCount, 2, "single export must work again after a rejected run");

  const batchGate = deferred();
  let blockedSvgCalls = 0;
  context.exportSvg = () => { blockedSvgCalls++; return Promise.resolve(); };
  context.flushProjectSession = () => batchGate.promise;
  el.exportFormatSelect.value = "svg";
  const batchPromise = context.exportScopeBatch();
  assert.equal(el.batchProgressDialog.open, true);
  assert.equal(el.downloadMapButton.disabled, true, "batch export must disable single download button");
  assert.equal(el.downloadMapButton.getAttribute("aria-busy"), "true", "batch export must mark single download button aria-busy");
  assert.equal(el.batchExportButton.disabled, true, "batch export must disable batch button while running");
  await context.downloadCurrentMap();
  assert.equal(blockedSvgCalls, 0, "single export must not overlap with an active batch export");
  vm.runInContext("batchExportJob.abort()", context);
  batchGate.resolve();
  await batchPromise;
  assert.match(el.exportStatus.textContent, /cancelled/, "batch cancellation message must be preserved");
  assert.equal(JSON.stringify(state), before);
  assert.equal(el.batchProgressDialog.open, false);
  assert.equal(el.downloadMapButton.disabled, false, "batch cancellation must recover download button");
  assert.equal(el.downloadMapButton.getAttribute("aria-busy"), null, "batch cancellation must clear aria-busy");
  assert.equal(el.batchExportButton.disabled, false, "batch cancellation must restore batch button");
  await context.downloadCurrentMap();
  assert.equal(blockedSvgCalls, 1, "single export must resume working after batch cancellation");
} finally {
  context.exportPng = prevExportFns.exportPng;
  context.exportJpeg = prevExportFns.exportJpeg;
  context.exportSvg = prevExportFns.exportSvg;
  if (prevExportFns.exportInteractive === undefined) delete context.exportInteractive;
  else context.exportInteractive = prevExportFns.exportInteractive;
  context.flushProjectSession = prevExportFns.flushProjectSession;
  el.downloadMapButton = prevDownloadButton;
  el.batchExportButton = prevBatchButton;
  el.batchScopesSelect.replaceChildren(...prevBatchChildren);
  el.exportFormatSelect.value = prevFormat;
}

{
  // Match-issues CSV exports must neutralize formula-like headers/cells with an apostrophe (')
  // while keeping negative numbers unprefixed, CSV quoting intact, and raw imported state unchanged.
  const prevState = {
    projectName: state.projectName,
    level: state.level,
    columns: state.columns,
    importedRows: state.importedRows
  };
  const prevBuildJoin = context.buildJoin;
  const prevGetScope = context.getScope;
  const prevDownloadBlob = context.downloadBlob;
  try {
    state.projectName = "Issue Export Check";
    state.level = "region";
    state.columns = ["=hdr", "note", "amount", "ctrl", "quoted"];
    state.importedRows = [{
      "=hdr": "=1+1",
      note: "+1+2",
      amount: "-12.5",
      ctrl: "\t=1+1",
      quoted: '=NOTE("a","b")'
    }];
    const rawSnapshot = JSON.stringify({ columns: state.columns, importedRows: state.importedRows });
    context.buildJoin = () => ({
      issueRows: [{
        type: "unmatched",
        status: "Unmatched",
        severity: "error",
        rowNumber: 1,
        code: "",
        inputName: "=1+1",
        valueText: "-12.5",
        matchedName: "",
        detail: "\u00A0-1+2",
        row: state.importedRows[0]
      }]
    });
    context.getScope = () => ({ name: "Philippines" });
    let issueDownload = null;
    context.downloadBlob = (blob, name) => { issueDownload = { blob, name }; };
    context.exportImportIssues();
    assert.equal(issueDownload.name, "issue-export-check-match-issues.csv");
    const csvText = await issueDownload.blob.text();
    const parsed = context.parseCsv(csvText);
    assert(parsed.columns.includes("'=hdr"), "match-issues download must prefix formula-like user headers");
    assert.equal(parsed.rows[0]._input_name, "'=1+1");
    assert.equal(parsed.rows[0]._value, "-12.5", "match-issues download must preserve negative numeric strings");
    assert.equal(parsed.rows[0]._detail, "'\u00A0-1+2", "match-issues download must neutralize leading non-breaking space before formula sign");
    assert.equal(parsed.rows[0]["'=hdr"], "'=1+1");
    assert.equal(parsed.rows[0].note, "'+1+2");
    assert.equal(parsed.rows[0].amount, "-12.5");
    assert.equal(parsed.rows[0].ctrl, "'\t=1+1");
    assert.equal(parsed.rows[0].quoted, "'=NOTE(\"a\",\"b\")");
    assert.equal(JSON.stringify({ columns: state.columns, importedRows: state.importedRows }), rawSnapshot, "match-issues export must not mutate imported state");
  } finally {
    Object.assign(state, prevState);
    context.buildJoin = prevBuildJoin;
    context.getScope = prevGetScope;
    context.downloadBlob = prevDownloadBlob;
  }
}

console.log("Presentation passed: patterns, legend columns/order, actual-geometry inset, zero callouts, safe projects, PNG/JPEG, valid ZIP records and batch success/error/cancel restoration");
