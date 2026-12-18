import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const context = vm.createContext({ console, Intl, structuredClone, setTimeout, clearTimeout });
for (const file of ["data", "state", "utils", "place-changes", "boundary-loader", "csv", "matching", "classification", "statistics", "map-3d", "map-points", "design-options", "design-draw", "design-presets", "render-utils", "export", "areas", "basemap"]) vm.runInContext(await readFile(`src/${file}.js`, "utf8"), context, { filename: file });
const run = (code) => vm.runInContext(code, context), plain = (value) => JSON.parse(JSON.stringify(value));

test("areas can be put together, saved and opened again", () => {
  run(`const REGION_LEVELS = ["region", "province", "city", "barangay"];
    const testScopes = [{ id: "PH", type: "country", code: null }, { id: "REG-0700000000", name: "Region VII (Central Visayas)", type: "region", code: "0700000000", allowedLevels: REGION_LEVELS },
      { id: "PROV-0803700000", name: "Leyte", type: "province", code: "0803700000", allowedLevels: REGION_LEVELS.slice(1) }];`);
  const scope = run(`mixScope("MIX-0700000000.0803700000", testScopes)`);
  assert.deepEqual(plain(scope.allowedLevels), ["province", "city", "barangay"], "a province cannot be drawn as regions");
  assert.equal(run(`mixScope("MIX-0700000000.0803700000", testScopes)`), scope, "the same area must stay the same object, or every redraw starts over");
  context.scope = scope;
  assert.deepEqual([["0702200000", "0700000000", ""], ["0803700000", "0800000000", ""], ["0803738000", "0800000000", "0803700000"], ["0806000000", "0800000000", ""]].map(([code, regionCode, provinceCode]) => run(`featureInScope(${JSON.stringify({ code, regionCode, provinceCode })}, scope)`)), [true, true, true, false]);
  assert.equal(run(`mixScope("MIX-9999999999.8888888888", testScopes)`), null, "unknown places fall back to the whole country");
  assert.equal(run(`validateProjectState({ scopeId: "MIX-0700000000.0803700000", level: "province" }).scopeId`), "MIX-0700000000.0803700000");
  for (const id of ["MIX-07", "MIX-0700000000", "MIX-0700000000.<b>"]) assert.equal(run(`validateProjectState({ scopeId: ${JSON.stringify(id)}, level: "province" })`), null, id);
});

test("short names keep cities apart from their provinces", () => {
  const short = (name, region = "") => run(`shortPlaceName(${JSON.stringify(name)}, "${region}")`);
  assert.deepEqual([short("City of Cebu", "0700000000"), short("Cebu", "0700000000"), short("City of Manila", "1300000000"), short("Quezon City", "1300000000")], ["Cebu City", "Cebu", "Manila", "Quezon City"]);
  assert.deepEqual([short("Region VII (Central Visayas)", "0700000000"), short("National Capital Region (NCR)", "1300000000"), short("Suba Pob.", "0700000000")], ["Central Visayas", "Metro Manila", "Suba"]);
});

test("background pictures ask for the same place the borders show", () => {
  context.corner = run("projectBoundaryCoordinate([120, 15])"); context.other = run("projectBoundaryCoordinate([121, 14])");
  const [west, south, east, north] = run("mercatorMeters([corner.x, corner.y, other.x - corner.x, other.y - corner.y])"), radius = 6378137, at = (degrees) => radius * Math.log(Math.tan(Math.PI / 4 + degrees * Math.PI / 360));
  for (const [actual, expected] of [[west, radius * 120 * Math.PI / 180], [east, radius * 121 * Math.PI / 180], [north, at(15)], [south, at(14)]]) assert(Math.abs(actual - expected) < 2, `${actual} should be ${expected}`);
  assert.equal(run(`validatePageOptions({ basemap: "https://example.com/{z}" }).basemap`), "none", "a project cannot point the editor at another server");
});

test("text turns light on dark water and dark again on light water", () => {
  run(`Object.assign(state, { backgroundColor: "#10202c", layoutTextColor: "#20231f", legendTextColor: "#20231f", legendBackgroundColor: "#ffffff", legendBackgroundOpacity: 0.92 }); keepTextReadable()`);
  assert(run(`contrastRatio(state.layoutTextColor, "#10202c")`) > 7);
  run(`state.backgroundColor = "#ffffff"; keepTextReadable()`);
  assert(run(`contrastRatio(state.layoutTextColor, "#ffffff")`) > 7);
});
