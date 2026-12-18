import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const context = vm.createContext({ console, Intl, structuredClone });
for (const file of ["data", "state", "utils", "place-changes", "boundary-loader", "csv", "matching", "classification", "statistics", "map-3d", "design", "render-utils", "map-performance", "export"]) vm.runInContext(await readFile(`src/${file}.js`, "utf8"), context, { filename: file });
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
  assert.deepEqual(JSON.parse(JSON.stringify(run("validateDesignItems(raw)"))), [{ id: "item-1", type: "text", text: "Hi", size: 160, color: "#20231f" }, { id: "item-5", type: "picture", width: 160, height: 120, picture: "data:image/png;base64,AAAA" }]);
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
