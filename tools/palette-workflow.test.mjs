import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const html = await readFile("index.html", "utf8");
const stylesCss = await readFile("styles.css", "utf8");
const scriptNames = ["data", "state", "utils", "place-changes", "csv", "classification", "render-utils", "export", "ui", "project-session", "app"];
const scriptSources = await Promise.all(scriptNames.map(async (name) => [name, await readFile(`src/${name}.js`, "utf8")]));

const plain = (value) => JSON.parse(JSON.stringify(value));

function createMockElement(tag, attributes = {}) {
  const listeners = new Map();
  const node = {
    tag,
    attributes: { ...attributes },
    dataset: {},
    listeners,
    children: [],
    parentElement: null,
    value: attributes.value || "",
    checked: Object.hasOwn(attributes, "checked"),
    innerHTML: "",
    textContent: "",
    hidden: Object.hasOwn(attributes, "hidden"),
    disabled: Object.hasOwn(attributes, "disabled"),
    open: false,
    style: {},
    isConnected: true,
    setAttribute(key, value) {
      this.attributes[key] = String(value);
      if (key.startsWith("data-")) {
        this.dataset[key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = String(value);
      }
    },
    getAttribute(key) {
      return Object.hasOwn(this.attributes, key) ? this.attributes[key] : null;
    },
    removeAttribute(key) {
      delete this.attributes[key];
      if (key.startsWith("data-")) {
        delete this.dataset[key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())];
      }
    },
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    replaceChildren(...children) {
      this.children.forEach((child) => { child.parentElement = null; });
      this.children = [];
      this.innerHTML = "";
      children.forEach((child) => this.appendChild(child));
    },
    addEventListener(type, listener, options = {}) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push({ listener, once: Boolean(options.once) });
    },
    querySelectorAll(selector) {
      return matchTree(this, selector);
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    closest(selector) {
      for (let item = this; item; item = item.parentElement) {
        if (matchesSelector(item, selector)) return item;
      }
      return null;
    },
    focus() {},
    showModal() { this.open = true; },
    close(value = "") { this.returnValue = value; this.open = false; },
    getClientRects() { return [{}]; }
  };
  for (const [key, value] of Object.entries(attributes)) {
    if (key.startsWith("data-")) {
      node.dataset[key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
    }
  }
  return node;
}

function matchesSelector(node, selector) {
  if (selector.startsWith("#")) return node.attributes.id === selector.slice(1);
  if (selector.startsWith(".")) return (node.attributes.class || "").split(/\s+/).includes(selector.slice(1));
  return node.tag === selector;
}

function matchTree(root, selector) {
  const results = [];
  const visit = (node) => {
    for (const child of node.children) {
      if (matchesSelector(child, selector)) results.push(child);
      visit(child);
    }
  };
  visit(root);
  return results;
}

async function emit(node, type, extra = {}) {
  const event = { target: node, preventDefault() {}, ...extra };
  const handlers = [...(node.listeners.get(type) || [])];
  for (const entry of handlers) {
    if (entry.once) {
      node.listeners.set(type, (node.listeners.get(type) || []).filter((item) => item !== entry));
    }
    await entry.listener(event);
  }
}

function parseHtmlNodes(source) {
  const nodes = [], byId = new Map(), parents = [];
  const voidTags = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
  for (const match of source.matchAll(/<(\/?)([a-z][\w-]*)\b([^>]*)>/gi)) {
    const tag = match[2].toLowerCase();
    if (match[1]) {
      const index = parents.findLastIndex((node) => node.tag === tag);
      if (index >= 0) parents.length = index;
      continue;
    }
    const attributes = Object.fromEntries(
      [...match[3].matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)]
        .map((item) => [item[1], item[2] ?? item[3] ?? ""])
    );
    const node = createMockElement(tag, attributes);
    node.parentElement = parents.at(-1) || null;
    if (node.parentElement) node.parentElement.children.push(node);
    nodes.push(node);
    if (attributes.id) byId.set(attributes.id, node);
    if (!voidTags.has(tag) && !match[3].trim().endsWith("/")) parents.push(node);
  }
  return { nodes, byId };
}

function createFixture({ clipboard } = {}) {
  const { byId } = parseHtmlNodes(html);
  const documentEvents = new Map();
  let timerId = 0;
  const timers = new Map();
  const document = {
    activeElement: null,
    documentElement: { dataset: {} },
    addEventListener(type, listener) {
      if (!documentEvents.has(type)) documentEvents.set(type, []);
      documentEvents.get(type).push(listener);
    },
    getElementById(id) {
      assert(byId.has(id), `Missing HTML element #${id}`);
      return byId.get(id);
    },
    querySelectorAll: () => [],
    querySelector: () => null,
    createElementNS: (_namespace, tag) => createMockElement(tag)
  };
  const globals = {
    console, Blob, Intl, URL, Map, Set, Number, String, Math,
    setTimeout(callback) { const id = ++timerId; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
    window: { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) },
    document,
    Image: function Image() {}
  };
  if (clipboard !== undefined) globals.navigator = { clipboard };
  const context = vm.createContext(globals);
  for (const [name, source] of scriptSources) {
    vm.runInContext(source, context, { filename: `src/${name}.js` });
  }
  const { state, el, projectSession } = vm.runInContext("({ state, el, projectSession })", context);
  context.cacheElements();
  for (const [id, node] of byId) el[id] = node;
  const features = [
    { code: "0100000000", name: "Synthetic A", level: "region" },
    { code: "0200000000", name: "Synthetic B", level: "region" },
    { code: "0300000000", name: "Synthetic C", level: "region" }
  ];
  const join = {
    valueByCode: new Map([["0100000000", 10], ["0200000000", 50], ["0300000000", 90]]),
    rawValueByCode: new Map([["0100000000", 10], ["0200000000", 50], ["0300000000", 90]]),
    importedRowByCode: new Map()
  };
  context.legendEntries = () => [];
  context.getVisibleFeatures = () => features;
  context.recoveryStore = async () => undefined;
  let renders = 0;
  context.render = () => {
    renders++;
    context.renderCustomizationControls(features, join);
  };
  el.mapSvg = byId.get("mapSvg");
  el.areaFilterInput = byId.get("areaFilterInput");
  el.sourceVersionNotice = byId.get("sourceVersionNotice");
  context.bindCustomizationControls();
  context.bindProjectSession();
  context.renderCustomizationControls(features, join);
  return {
    context, state, el, projectSession, features, join, byId,
    getRenders: () => renders,
    resetRenders: () => { renders = 0; },
    chipCodes: () => el.paletteHexStrip.children.map((chip) => chip.querySelector(".palette-hex-code").textContent)
  };
}

test("HTML and CSS contracts keep accessible structure and theme tokens only", () => {
  const { byId } = parseHtmlNodes(html);
  const ids = [...html.matchAll(/\sid=["']([^"']+)["']/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, "index.html must not contain duplicate IDs");

  const statsColors = byId.get("statisticsColors");
  for (const id of ["paletteHexStrip", "copyPaletteButton", "palettePasteInput", "palettePasteHelp", "applyPaletteButton", "paletteWorkflowStatus"]) {
    assert(byId.get(id)?.closest("#statisticsColors"), `#${id} must live inside #statisticsColors`);
  }
  assert(statsColors, "#statisticsColors must exist");
  assert(html.indexOf('id="palettePreview"') < html.indexOf('id="paletteHexStrip"'), "readable swatch strip must follow #palettePreview");
  assert.equal(byId.get("paletteHexStrip").getAttribute("role"), "list");
  assert.equal(byId.get("palettePasteInput").parentElement?.tag, "label");
  assert.equal(byId.get("palettePasteInput").getAttribute("aria-describedby"), "palettePasteHelp paletteWorkflowStatus");
  assert.equal(byId.get("copyPaletteButton").getAttribute("type"), "button");
  assert.equal(byId.get("applyPaletteButton").getAttribute("type"), "button");
  assert.equal(byId.get("paletteWorkflowStatus").getAttribute("role"), "status");
  assert.equal(byId.get("paletteWorkflowStatus").getAttribute("aria-live"), "polite");

  const paletteCss = [...stylesCss.matchAll(/\.palette-(?:workflow|hex)[^{]*\{[^}]*\}/g)].map((match) => match[0]).join("\n");
  assert(paletteCss.length > 0, "styles.css must define palette workflow styles");
  assert.doesNotMatch(paletteCss, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i, "palette workflow styles must use theme tokens, not hardcoded colors");
  assert.match(stylesCss, /\.palette-hex-strip\s*\{[^}]*\bflex-wrap:\s*wrap\b[^}]*\boverflow-y:\s*auto\b[^}]*\bmin-width:\s*0\b/);
  assert.match(stylesCss, /\.palette-workflow-status\[data-state="error"\]\s*\{[^}]*\bcolor:\s*var\(--danger\)/);
  assert.match(stylesCss, /\.palette-workflow-status\[data-state="success"\]\s*\{[^}]*\bcolor:\s*var\(--accent-strong\)/);
});

test("hex parser validates separators, normalization, counts, and rejects unsafe or invalid tokens", () => {
  const { context } = createFixture();
  assert.deepEqual(plain(context.parsePaletteHexInput("  #FDE0C2, #FD8D3C\n#8C2D04;\t#112233  ")), {
    ok: true,
    colors: ["#fde0c2", "#fd8d3c", "#8c2d04", "#112233"]
  });
  assert.deepEqual(plain(context.parsePaletteHexInput("#AA00BB,", { minColors: 1 })), {
    ok: true,
    colors: ["#aa00bb"]
  });
  assert.equal(context.parsePaletteHexInput("#000000 ".repeat(32)).ok, true);

  for (const invalid of [
    "",
    "   ",
    ", , ;",
    "#112233",
    "#fff",
    "#12345",
    "#1234567",
    "#12345678",
    "#gggggg",
    "fde0c2, fd8d3c",
    "#112233, red",
    "#112233, rgb(0, 0, 0)",
    "#112233, url(#x)",
    "#112233, <script>alert(1)</script>",
    Array.from({ length: 33 }, () => "#112233").join(", "),
    "#112233, ".repeat(2000)
  ]) {
    assert.equal(context.parsePaletteHexInput(invalid).ok, false, `Expected rejection for: ${invalid.slice(0, 40)}`);
  }
  assert.equal(context.formatPaletteHexText(["#ABCDEF", "bad", "#010203"]), "#abcdef, #010203");
});

test("swatch strip shows readable displayed hex colors and protects against unsafe color text", () => {
  const fixture = createFixture();
  const { context, state, el, features, join } = fixture;
  Object.assign(state, { palette: "density", classification: "equal", bins: 3, customColors: [], reverseColors: false });
  context.renderCustomizationControls(features, join);
  const forward = fixture.chipCodes();
  assert.equal(forward.length, 3);
  assert.deepEqual(forward, plain(context.buildScale(features, join.valueByCode).colors));
  assert.equal(el.palettePreview.children.length, 3);
  assert.equal(el.palettePreview.innerHTML, "");
  assert.equal(el.paletteHexStrip.children[0].getAttribute("role"), "listitem");
  assert.equal(el.paletteHexStrip.children[0].children[0].getAttribute("aria-hidden"), "true");
  assert.equal(el.copyPaletteButton.disabled, false);

  state.reverseColors = true;
  context.renderCustomizationControls(features, join);
  assert.deepEqual(fixture.chipCodes(), [...forward].reverse());

  state.classification = "highlight";
  state.highlightColor = 'red"><img src=x onerror=alert(1)>';
  context.renderCustomizationControls(features, join);
  assert.equal(el.paletteHexStrip.children.length, 0);
  assert.equal(el.paletteHexStrip.innerHTML, "");
  assert.equal(el.copyPaletteButton.disabled, true);
  assert.match(el.palettePasteHelp.textContent, /1 to 32/);

  state.classification = "custom";
  state.customThresholds = Array.from({ length: 32 }, (_, index) => index).join(",");
  context.renderCustomizationControls(features, join);
  assert.match(el.palettePasteHelp.textContent, /31 or fewer/);
});

test("copy writes displayed hex text via mock clipboard and reports clear success or failure without mutating state", async () => {
  let copiedText = "";
  const okFixture = createFixture({ clipboard: { async writeText(text) { copiedText = text; } } });
  Object.assign(okFixture.state, { palette: "density", classification: "equal", bins: 3, reverseColors: true, customColors: [] });
  okFixture.context.renderCustomizationControls(okFixture.features, okFixture.join);
  okFixture.el.palettePasteInput.value = "#112233, #445566";
  const before = JSON.stringify(okFixture.state);
  const expected = plain(okFixture.context.buildScale(okFixture.features, okFixture.join.valueByCode).colors).join(", ");

  await emit(okFixture.el.copyPaletteButton, "click");
  assert.equal(copiedText, expected);
  assert.equal(okFixture.el.paletteWorkflowStatus.dataset.state, "success");
  assert.match(okFixture.el.paletteWorkflowStatus.textContent, /Copied 3 hex colors/);
  assert.equal(okFixture.el.palettePasteInput.value, "#112233, #445566", "copy must not overwrite paste draft");
  assert.equal(JSON.stringify(okFixture.state), before);

  const deniedFixture = createFixture({ clipboard: { async writeText() { throw new Error("Permission denied"); } } });
  await emit(deniedFixture.el.copyPaletteButton, "click");
  assert.equal(deniedFixture.el.paletteWorkflowStatus.dataset.state, "error");
  assert.match(deniedFixture.el.paletteWorkflowStatus.textContent, /Could not copy to clipboard/);

  const missingFixture = createFixture({ clipboard: undefined });
  await emit(missingFixture.el.copyPaletteButton, "click");
  assert.equal(missingFixture.el.paletteWorkflowStatus.dataset.state, "error");
  assert.match(missingFixture.el.paletteWorkflowStatus.textContent, /Could not copy to clipboard/);
});

test("explicit Apply validates without mutating state on failure and preserves grouping, reverse direction, data, and undo on success", async () => {
  const fixture = createFixture();
  const { context, state, el, projectSession, features, join } = fixture;
  await context.initializeProjectSession();

  Object.assign(state, {
    palette: "density",
    classification: "equal",
    bins: 3,
    reverseColors: true,
    customColors: [],
    legendLabels: ["Low", "Mid", "High"],
    columns: ["psgc_code", "value"],
    keyColumn: "psgc_code",
    valueColumn: "value",
    importedRows: [{ psgc_code: "0100000000", value: "10" }],
    placeOverrides: { "0100000000": { value: "10", label: "Keep" } }
  });
  await context.flushProjectSession();
  context.renderCustomizationControls(features, join);
  fixture.resetRenders();

  const beforeSnapshot = JSON.stringify(state);
  const historyBefore = projectSession.history.length;

  el.palettePasteInput.value = "#112233, #445566, #778899";
  await emit(el.palettePasteInput, "input");
  assert.equal(JSON.stringify(state), beforeSnapshot, "typing/pasting must not modify state before Apply");
  assert.equal(fixture.getRenders(), 0);

  el.palettePasteInput.value = "#112233, not-a-color";
  await emit(el.applyPaletteButton, "click");
  assert.equal(JSON.stringify(state), beforeSnapshot, "invalid palette must not modify state");
  assert.equal(fixture.getRenders(), 0);
  assert.equal(projectSession.history.length, historyBefore, "rejected palette must not add an undo step");
  assert.equal(el.palettePasteInput.getAttribute("aria-invalid"), "true");
  assert.equal(el.paletteWorkflowStatus.dataset.state, "error");
  assert.match(el.paletteWorkflowStatus.textContent, /Invalid color/);

  el.palettePasteInput.value = Array.from({ length: 33 }, () => "#123456").join(", ");
  await emit(el.applyPaletteButton, "click");
  assert.equal(JSON.stringify(state), beforeSnapshot, "too many colors must not modify state");
  assert.match(el.paletteWorkflowStatus.textContent, /Too many colors \(33\)/);

  el.palettePasteInput.value = "#112233";
  await emit(el.applyPaletteButton, "click");
  assert.equal(JSON.stringify(state), beforeSnapshot, "single color outside highlight mode must not modify state");
  assert.match(el.paletteWorkflowStatus.textContent, /at least 2/);

  el.palettePasteInput.value = "#112233, #445566, #778899";
  await emit(el.applyPaletteButton, "click");
  assert.equal(el.palettePasteInput.getAttribute("aria-invalid"), null);
  assert.equal(el.paletteWorkflowStatus.dataset.state, "success");
  assert.match(el.paletteWorkflowStatus.textContent, /reverse direction kept/);
  assert.equal(state.palette, "density");
  assert.equal(state.bins, 3);
  assert.equal(state.classification, "equal");
  assert.equal(state.reverseColors, true);
  assert.deepEqual(plain(state.customColors), ["#778899", "#445566", "#112233"]);
  assert.deepEqual(fixture.chipCodes(), ["#112233", "#445566", "#778899"]);
  assert.deepEqual(plain(state.legendLabels), ["Low", "Mid", "High"]);
  assert.deepEqual(plain(state.importedRows), [{ psgc_code: "0100000000", value: "10" }]);
  assert.deepEqual(plain(state.placeOverrides), { "0100000000": { value: "10", label: "Keep" } });

  const saved = context.validateProjectState(context.projectPayload().state);
  assert.deepEqual(plain(saved.customColors), ["#778899", "#445566", "#112233"]);
  assert.equal(saved.reverseColors, true);

  await context.moveProjectHistory(-1);
  assert.deepEqual(plain(state.customColors), [], "Undo must restore the previous palette");
  assert.equal(state.reverseColors, true);

  await context.moveProjectHistory(1);
  assert.deepEqual(plain(state.customColors), ["#778899", "#445566", "#112233"], "Redo must reapply the pasted palette");

  state.classification = "highlight";
  el.palettePasteInput.value = "#aa3300";
  await emit(el.applyPaletteButton, "click");
  assert.deepEqual(plain(state.customColors), ["#aa3300"]);
  assert.deepEqual(fixture.chipCodes(), ["#aa3300"]);

  const prevCustom = plain(state.customColors);
  state.classification = "custom";
  state.customThresholds = Array.from({ length: 32 }, (_, index) => index).join(",");
  el.palettePasteInput.value = "#112233, #445566";
  await emit(el.applyPaletteButton, "click");
  assert.deepEqual(plain(state.customColors), prevCustom, "custom breaks >= 32 must reject without modifying state");
  assert.equal(el.palettePasteInput.getAttribute("aria-invalid"), "true");
  assert.match(el.paletteWorkflowStatus.textContent, /31 or fewer/);

  await emit(el.resetClassStylesButton, "click");
  assert.deepEqual(plain(state.customColors), []);
  assert.deepEqual(plain(state.legendLabels), []);
  assert.equal(el.paletteWorkflowStatus.dataset.state, "success");
});
