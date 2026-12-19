import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const context = vm.createContext({ console, Intl, structuredClone });
for (const file of ["data", "state", "utils", "place-changes", "boundary-loader", "csv", "matching", "classification", "statistics", "data-workspace", "map-3d", "map-points", "design-options", "design-draw", "design-presets", "design", "render-utils", "map-performance", "project-workspace", "interactive-export", "export"]) vm.runInContext(await readFile(`src/${file}.js`, "utf8"), context, { filename: file });
const run = (code) => vm.runInContext(code, context), state = run("state");
const statistics = JSON.parse(await readFile("assets/data/statistics.json", "utf8"));

test("bundled statistics match PSA totals and leave changed areas blank", () => {
  const at = (code, key) => statistics.values[code]?.[statistics.columns.indexOf(key)] ?? null;
  assert.equal(at("1300000000", "pop2020"), 13_484_462);
  assert.equal(Object.keys(statistics.values).filter((code) => /^\d{2}0{8}$/.test(code)).reduce((sum, code) => sum + at(code, "pop2020"), 0), 109_033_245);
  assert.equal(at("1300000000", "pov2023"), 1.8);
  for (const code of ["0900000000", "1900000000"]) assert.equal(at(code, "pov2023"), null, "the table counts Sulu in another region");
  assert.equal(at("0301420007", "pop2020"), null, "Muzon was split after the 2020 census");
});

test("saved design items are limited to safe, known values", () => {
  context.raw = [{ id: "item-1", type: "text", text: "Hi", size: 9999, color: "url(#x)" }, { id: "item-1", type: "text" }, { id: "x", type: "text" }, { id: "item-2", type: "script" },
    { id: "item-3", type: "picture", picture: "https://example.com/a.png" }, { id: "item-4", type: "picture", picture: "data:image/svg+xml;base64,AAAA" }, { id: "item-5", type: "picture", picture: "data:image/png;base64,AAAA" }];
  const cleaned = JSON.parse(JSON.stringify(run("validateDesignItems(raw)")));
  assert.deepEqual(cleaned.map(({ id, type }) => [id, type]), [["item-1", "text"], ["item-5", "picture"]]);
  assert.deepEqual([cleaned[0].text, cleaned[0].size, cleaned[0].color, cleaned[1].picture], ["Hi", 200, "#20231f", "data:image/png;base64,AAAA"]);
  const saved = run('validateProjectState({ scopeId: "PH", level: "province", view3d: "value", view3dTurn: 900, builtInData: "poverty2023", designItems: raw, layoutPositions: { "item-1": { x: 0.2, y: 0.3 }, "item-9": { x: 0, y: 0 } } })');
  assert.equal(saved.view3d, "value"); assert.equal(saved.view3dTurn, 60); assert.equal(saved.builtInData, "poverty2023");
  assert.deepEqual(Object.keys(saved.layoutPositions), ["item-1"]);
});

test("3D lifts places by value, draws only facing walls, and keeps flat maps untouched", () => {
  const square = (x, y) => [{ x, y }, { x: x + 10, y }, { x: x + 10, y: y + 10 }, { x, y: y + 10 }];
  context.places = [["1", 0], ["2", 10]].map(([code, x]) => ({ code, name: code, polygons: [square(x, 0)], polygonGroups: [[square(x, 0)]] }));
  context.join = { valueByCode: new Map([["1", 1], ["2", 100]]) };
  assert.equal(run("build3dFeatures(places, join)"), context.places);
  Object.assign(state, { view3d: "value", view3dTurn: 0 });
  const [low, high] = run("build3dFeatures(places, join)");
  const top = (feature) => Math.min(...feature.polygons[0].map((point) => point.y));
  assert(top(high) < top(low), "a larger number must stand taller");
  assert.equal(run("build3dFeatures(places, join)")[0], low, "unchanged places must be reused");
  assert.equal(run("wallPath(places[0].polygons[0], 2)"), "M10 10L0 10L0 8L10 8Z");
  assert.equal(run("wallPath([...places[0].polygons[0]].reverse(), 2)").match(/M/g).length, 1, "ring direction must not matter");
  const colors = run("neighborColors(places)"); assert.notEqual(colors.get("1"), colors.get("2"));
  state.view3d = "flat";
});

test("points read usable coordinates and report the rest", () => {
  context.csv = "\uFEFFSchool name,LAT,Long\n\"A, B\",14.5,121\nSwapped,121,14.5\nBlank,,\n";
  assert.deepEqual(JSON.parse(JSON.stringify(run("readPoints(csv)"))), { points: [{ lat: 14.5, lon: 121, name: "A, B" }], skipped: 2, dropped: 0 });
  assert.throws(() => run('readPoints("name,city\\nA,B")'), /latitude/);
  assert.throws(() => run('readPoints("lat,lon\\n121,14")'), /swapped/);
});

test("new settings survive saving, and bad ones fall back", () => {
  context.saved = { scopeId: "PH", level: "province", symbol: "both", bubbleData: "data:poverty2023", mapFont: "bebas", pointSize: 99, pointColor: "red", points: [{ lat: 10, lon: 123, name: "A", extra: 1 }, { lat: 99, lon: 0 }, null],
    designItems: [{ id: "item-1", type: "callout", place: "0702200000", rotation: 400 }, { id: "item-2", type: "map", source: "data:poverty2018", shared: true }, { id: "item-3", type: "map", source: "javascript:x", font: "bebas" }, { id: "item-4", type: "callout", place: "<x>" }] };
  const saved = JSON.parse(JSON.stringify(run("validateProjectState(saved)")));
  assert.deepEqual([saved.symbol, saved.bubbleData, saved.mapFont, saved.pointSize, saved.pointColor], ["both", "data:poverty2023", "bebas", 3, "#c2253b"]);
  assert.deepEqual(saved.points, [{ lat: 10, lon: 123, name: "A" }]);
  assert.equal(saved.designItems[0].rotation, 180); assert.equal(saved.designItems[1].source, "data:poverty2018");
  assert.equal(saved.designItems[2].source, "data:population2020"); assert.equal(saved.designItems[3].place, "");
});

test("small maps that share colors widen the main map's groups, and others do not", () => {
  context.main = { builtInData: "", rate: "none", symbol: "fill", mapMode: "statistics", keyColumn: "psgc_code", valueColumn: "b", columns: ["psgc_code", "a", "b"], importedRows: [{ psgc_code: "1", a: "500", b: "1" }, { psgc_code: "2", a: "5", b: "100" }], designItems: [{ id: "item-1", type: "map", source: "column:a", shared: true }] };
  run("var realJoin = buildJoin; buildJoin = () => ({ valueByCode: new Map(state.importedRows.map((row) => [row.psgc_code, Number(row[state.valueColumn])])) }); sourceJoins.clear()");
  const top = () => run("withState(main, () => buildScale(places, buildJoin().valueByCode).labels.at(-1))");
  assert.equal(top(), "500");
  assert.equal(run("withState(main, () => buildScale(places, joinForSource('column:a').valueByCode).labels[0])"), "5", "a small map's own scale uses only its own numbers");
  context.main.designItems[0].shared = false;
  assert.equal(top(), "100");
  assert.equal(run("withState(main, () => compareSources().join())"), "column:a");
  assert.equal(run("withState({ builtInData: 'poverty2023' }, () => compareSources().join())"), "data:poverty2018,data:poverty2021");
  assert.equal(run("withState({ builtInData: 'poverty2023' }, () => [sharesColors('data:poverty2018'), sharesColors('data:population')].join())"), "true,false");
  run("buildJoin = realJoin; sourceJoins.clear()");
});

test("snapping takes the closest line within reach", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(run("closestSnap([0.125, 0.5], [0.625, 0.25], 0.126)"))), { shift: 0.125, at: 0.25 });
  assert.equal(run("closestSnap([0.1], [0.5], 0.015)"), null);
});

test("the web page export cannot be broken out of by a place name", () => {
  run('renderedFeatures = [{ code: "1", name: "</script><script>alert(1)</script>", level: "province" }]; renderedValues = new Map([["1", 5]])');
  const html = run('withState({ layoutTitle: "</title><b>" }, () => interactiveMapHtml("<svg></svg>"))');
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert(html.includes("&lt;/title&gt;&lt;b&gt;</title>"));
  const script = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));
  assert.doesNotThrow(() => new vm.Script(script));
});

test("every item option and page option has a rule, a default and a section", () => {
  for (const [type, values] of Object.entries(JSON.parse(JSON.stringify(run("Object.fromEntries(Object.keys(ITEM_TYPES).map((type) => [type, itemDefaults(type)]))"))))) for (const [key, value] of Object.entries(values)) {
    if (["locked", "hidden", "group", "picture", "source", "place"].includes(key)) continue;
    context.option = { key, value };
    assert.deepEqual(run("[cleanOption(ITEM_OPTIONS[option.key], option.value, 'rejected'), typeof ITEM_OPTIONS[option.key].part].join()"), `${value},string`, `${type}.${key}`);
  }
  assert.equal(run("Object.keys(PAGE_OPTIONS).sort().join()"), run("Object.keys(DESIGN_SETTINGS).sort().join()"));
  assert.equal(run("JSON.stringify(validatePageOptions(DESIGN_SETTINGS))"), run("JSON.stringify(Object.fromEntries(Object.keys(PAGE_OPTIONS).map((key) => [key, DESIGN_SETTINGS[key]])))"));
  assert.equal(run("JSON.stringify(validatePageOptions({ frame: 'constructor', titleFont: '__proto__', pageImage: 'https://example.com/a.png', frameWidth: 1e9, pageColor2: 'url(#x)', graticule: 1 }))"), run("JSON.stringify(validatePageOptions({ frameWidth: 12 }))"), "unknown values fall back");
});

test("rectangles and circles from the first release become shapes", () => {
  const items = JSON.parse(JSON.stringify(run('validateDesignItems([{ id: "item-1", type: "box", width: 50, height: 20, color: "#112233" }, { id: "item-2", type: "circle", locked: true, group: "g2" }, { id: "item-3", type: "icon", icon: "toString", group: "x" }])')));
  assert.deepEqual([items[0].type, items[0].shape, items[0].width, items[0].color], ["shape", "rect", 50, "#112233"]);
  assert.deepEqual([items[1].shape, items[1].locked, items[1].group], ["ellipse", true, "g2"]);
  assert.deepEqual([items[2].icon, items[2].group], ["person", ""]);
});

test("every preset only uses values that a saved file may hold", () => {
  assert.equal(run(`Object.entries(STYLE_TEMPLATES).filter(([, style]) => { const saved = validateProjectState({ scopeId: "PH", level: "province", ...JSON.parse(JSON.stringify(style)) }); return Object.keys(style).some((key) => key === "page" ? Object.keys(style.page).some((option) => saved.page[option] !== style.page[option]) : JSON.stringify(saved[key]) !== JSON.stringify(style[key])); }).map(([id]) => id).join()`), "");
  assert.equal(run("Object.keys(STYLE_TEMPLATES).sort().join()"), run("Object.keys(STYLE_NAMES).sort().join()"));
  assert.equal(run(`Object.entries(DESIGN_LAYOUTS).flatMap(([name, layout]) => [!STYLE_TEMPLATES[layout.style] && name, ...layout.items.map(([type, values], index) => { const item = { id: "item-" + (index + 1), type, ...itemDefaults(type), ...values }; return JSON.stringify(Object.entries(validateDesignItems([item])[0]).sort()) === JSON.stringify(Object.entries(item).sort()) ? false : name + "." + type; })]).filter(Boolean).join()`), "");
  // White or dark text must stay readable on every theme.
  assert.equal(run("Object.entries(COLOR_THEMES).filter(([, [, page, ink, main]]) => contrastRatio(page, ink) < 7 || contrastRatio(main, designInk(main)) < 4.4).map(([id]) => id).join()"), "");
});

test("lining up and spacing keeps sizes and uses the page for a single item", () => {
  context.boxes = [{ id: "a", x: 0.1, y: 0, width: 0.2, height: 0.1 }, { id: "b", x: 0.5, y: 0.5, width: 0.1, height: 0.1 }, { id: "c", x: 0.7, y: 0.2, width: 0.2, height: 0.1 }];
  const at = (how, boxes = "boxes") => JSON.parse(JSON.stringify(run(`alignBoxes(${boxes}, "${how}").map((box) => Math.round(box[${JSON.stringify(["top", "middle", "bottom", "down"].includes(how) ? "y" : "x")}] * 1000) / 1000)`)));
  assert.deepEqual(at("left"), [0.1, 0.1, 0.1]); assert.deepEqual(at("right"), [0.7, 0.8, 0.7]); assert.deepEqual(at("center"), [0.4, 0.45, 0.4]);
  assert.deepEqual(at("across"), [0.1, 0.45, 0.7]); assert.deepEqual(at("middle", "[boxes[1]]"), [0.45]);
});

test("text wraps within its width, splits long words and keeps every letter", () => {
  const lines = JSON.parse(JSON.stringify(run('wrapText("one two abcdefghij\\nñ₱", 5, (line) => line.length)')));
  assert.deepEqual(lines, ["one", "two", "abcde", "fghij", "ñ₱"]);
  assert.equal(run('wrapText("wide", 0, (line) => line.length).join("")'), "wide");
});

test("the barangay starter accepts common city names without guessing between duplicates", () => {
  context.starterCities = [
    { code: "0730600000", name: "City of Cebu", label: "City of Cebu, Central Visayas" },
    { code: "0100000001", name: "San José", label: "San José, Province A" },
    { code: "0200000002", name: "San Jose", label: "San Jose, Province B" }
  ];
  const codes = (query) => Array.from(run(`findStarterCities(starterCities, ${JSON.stringify(query)})`), ({ code }) => code);
  assert.deepEqual(codes("  Cebu   City "), ["0730600000"]);
  assert.deepEqual(codes("City of Cebu"), ["0730600000"]);
  assert.deepEqual(codes("San Jose"), ["0100000001", "0200000002"]);
  assert.deepEqual(codes("San Jose, Province B"), ["0200000002"]);
  assert.deepEqual(codes("0730600000"), ["0730600000"]);
  assert.deepEqual(codes(""), []);
});
