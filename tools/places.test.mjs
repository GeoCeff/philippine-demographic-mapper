import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { buildPlaces, checkPlaces, topologyFeatures } from "./build-places.mjs";

const context = vm.createContext({ console, Intl, Blob, URL, structuredClone, document: { addEventListener() {} } });
for (const file of ["data", "state", "utils", "place-changes", "topology", "boundary-detail", "boundary-loader", "csv", "matching", "classification", "render-utils", "export", "data-workspace", "project-workspace"]) {
  vm.runInContext(await readFile(new URL(`../src/${file}.js`, import.meta.url), "utf8"), context, { filename: file });
}
const run = (code) => vm.runInContext(code, context);
const plain = (value) => JSON.parse(JSON.stringify(value));

test("older codes become current ones and current codes never change", () => {
  for (const [old, current] of [["0604500000", "1804500000"], ["0630200000", "1830200000"], ["0704600000", "1804600000"], ["0706100000", "1806100000"], ["1906600000", "0906600000"], ["1906601001", "0906601001"],
    ["0908311008", "0908304019"], ["0604502001", "1804502001"], ["1804500000", "1804500000"], ["0906600000", "0906600000"], ["0702200000", "0702200000"], ["", ""], ["NAMRIA_PH1", "NAMRIA_PH1"]]) {
    assert.equal(context.currentPlaceCode(old), current, old);
  }
});

test("import review corrects old codes and lost zeros, and explains places it cannot match", () => {
  run(`generatedMissingShapes = new Map([["1903617146", "Angoyao"]]);
    features = [["1804500000", "Negros Occidental"], ["0102800000", "Ilocos Norte"], ["0600000000", "Region VI"], ["0722170000", "City of Parañaque"], ["1234567890", "Santo Niño (Pob.)"], ["1234567891", "Santa Fe"], ["1234567892", "Santa Fe"]].map(([code, name]) => ({ code, name, level: "city" }));
    review = (rows, matchMode) => reviewTabularImport({ rows: rows.map((key) => ({ key })) }, { matchMode, keyColumn: "key", duplicates: "exclude", mode: "category" }, features, { type: "country" });`);
  const byCode = run(`review(["0604500000", "102800000", "0600000000", "1380100176", "1903617146", "0401007038"], "code")`);
  assert.deepEqual(plain(byCode.records.map((record) => record.code)), ["1804500000", "0102800000", "0600000000", "", "", ""]);
  assert.equal(byCode.recodedCount, 1);
  const reasons = byCode.records.map((record) => record.reason);
  assert.match(reasons[0], /updated from 0604500000/); assert.match(reasons[1], /zero restored/); assert.match(reasons[2], /no longer includes Negros/);
  assert.match(reasons[3], /six barangays/); assert.match(reasons[4], /no official map shape/); assert.match(reasons[5], /part of Dacanlao/);
  const byName = run(`review(["Paranaque City", "Sto. Nino", "Santa Fe", "Paranaqe", "Atlantis"], "name")`);
  assert.equal(byName.accepted.length, 0, "a similar name is never applied without confirmation");
  assert.deepEqual(plain(byName.records.map((record) => record.candidates.length)), [1, 1, 2, 1, 0]);
  assert.equal(byName.ambiguousCount, 4);
});

test("smaller places add up once, and gaps are reported", () => {
  run(`generatedAdminFeatures = [{ code: "0102801000", level: "city", regionCode: "0100000000", provinceCode: "0102800000" }, { code: "0730600000", level: "city", regionCode: "0700000000", provinceCode: "0702200000", adminType: "highly_urbanized_city" }]`);
  const rolled = run(`rollUpRows({ rows: [["102801001", "1,000"], ["0102801002", "5"], ["0102801002", "5"], ["0730600001", "7"], ["0102801003", ""], ["9999999999", "4"]].map(([key, value]) => ({ key, value })) }, { keyColumn: "key", valueColumn: "value" }, smallerPlaceFinder("province"))`);
  assert.deepEqual(plain(rolled.rows), [{ key: "0102800000", value: "1005", places_added: "2" }, { key: "0730600000", value: "7", places_added: "1" }]);
  assert.deepEqual(plain(rolled.problems), { unknown: 1, blank: 1, repeated: 1 });
});

test("a 2023 project is updated as a whole and a current project is left alone", () => {
  run(`saved = { ...PROJECT_STATE_DEFAULTS, scopeId: "PROV-0604500000", level: "city", palette: "density", columns: ["code", "value"], keyColumn: "code", valueColumn: "value",
    importedRows: [{ code: "0604502000", value: "12" }, { code: "0102801000", value: "3" }, { code: "1380100176", value: "9" }], placeOverrides: { "0630200000": { value: "5", label: "Bacolod" } },
    categoryGroups: [{ id: "group-1", name: "A", color: "#112233" }], placeCategories: { "0704600000": "group-1", "0600000000": "group-1" }, hiddenCodes: ["1906600000"], insetCode: "0706100000" };
    opened = readProjectPayload({ version: 2, state: saved }, [["0604502001", { value: "1", label: "" }]]); same = readProjectPayload({ version: 3, state: saved });`);
  const { settings, drafts, updated, review } = plain(context.opened);
  assert.equal(settings.scopeId, "PROV-1804500000");
  assert.deepEqual(settings.importedRows.map((row) => row.code), ["1804502000", "0102801000", "1380100176"]);
  assert.deepEqual(settings.placeOverrides, { "1830200000": { label: "Bacolod", value: "5" } });
  assert.deepEqual(settings.placeCategories, { "1804600000": "group-1", "0600000000": "group-1" });
  assert.deepEqual([settings.hiddenCodes[0], settings.insetCode, settings.palette, drafts[0][0]], ["0906600000", "1806100000", "densityOriginal", "1804502001"]);
  assert.equal(updated, 6); assert.equal(review.length, 2);
  assert.match(run(`readProjectPayload({ version: 2, state: { ...saved, scopeId: "REG-0600000000", placeCategories: {}, importedRows: [] } }).review[0]`), /Region VI no longer includes .* shows a different area/);
  assert.equal(context.saved.placeOverrides["0630200000"].value, "5", "the original settings stay untouched");
  assert.equal(context.same.settings.scopeId, "PROV-0604500000");
  assert.equal(run(`readProjectPayload({ version: 4, state: saved })`), null, "a newer format is refused, not guessed at");
});

test("rates divide by census population and area, and skip places without them", () => {
  const values = (rate) => run(`(() => { generatedAdminFeatures = [{ code: "0100000000", level: "region", population: 2000, areaKm2: 4 }, { code: "0200000000", level: "region", population: null, areaKm2: null }];
    Object.assign(state, { boundarySource: "generated", level: "region", scopeId: "PH", rate: "${rate}", builtInData: "", keyColumn: "code", valueColumn: "value", importedRows: [{ code: "0100000000", value: "10" }, { code: "0200000000", value: "10" }] });
    return [...buildJoin().valueByCode]; })()`);
  assert.deepEqual(plain(values("none")), [["0100000000", 10], ["0200000000", 10]]);
  assert.deepEqual(plain(values("per1000")), [["0100000000", 5]]);
  assert.deepEqual(plain(values("perKm2")), [["0100000000", 2.5]]);
  run('state.mapMode = "categories"');
  assert.deepEqual(plain(values("perKm2")), [["0100000000", 2.5]], "Categories mode must not show a total under a rate label");
  run('state.mapMode = "statistics"');
});

test("two-sided colors keep zero in the middle, and color-blind lookalikes are found", () => {
  const colors = run(`(() => { Object.assign(state, { palette: "change", customColors: [], reverseColors: false, classification: "quantile", bins: 7, rate: "none", symbol: "fill" });
    const scale = buildScale([{ code: "a" }, { code: "b" }, { code: "c" }], new Map([["a", -2], ["b", 0], ["c", 100]])); return [scale.twoSided, scale.colorForValue(0), scale.colorForValue(-2), scale.colorForValue(100)]; })()`);
  assert.deepEqual(plain(colors), [true, "#e6e2da", "#e6e2da", "#b2182b"]);
  assert.equal(context.colorsLookAlike("#c0392b", "#6b7a1e"), true); assert.equal(context.colorsLookAlike("#0072b2", "#e69f00"), false);
});

test("shared borders expand to closed rings", () => {
  const [left, right] = topologyFeatures({ type: "Topology", transform: { scale: [1, 1], translate: [120, 10] }, arcs: [[[1, 0], [0, 1]], [[1, 1], [-1, 0], [0, -1], [1, 0]], [[1, 1], [1, 0], [0, -1], [-1, 0]]],
    objects: { places: { type: "GeometryCollection", geometries: [{ type: "Polygon", arcs: [[0, 1]], properties: { id: "l" } }, { type: "Polygon", arcs: [[2, 0]], properties: { id: "r" } }] } } });
  assert.deepEqual(plain(left.geometry.coordinates[0]), [[121, 10], [121, 11], [120, 11], [120, 10], [121, 10]]);
  assert.deepEqual(right.geometry.coordinates[0].at(0), right.geometry.coordinates[0].at(-1));
  assert.throws(() => topologyFeatures({ type: "Topology", arcs: [], objects: { a: { type: "Polygon", arcs: [[3]] } } }), /missing border/);
});

test("independent cities are separated from their province before the totals are trusted", () => {
  const psgc = (code, level, cityClass, people) => ({ _blank: "", "10-digit PSGC": code, "Geographic Level": level, "City Class": cityClass, "2024 Population": people });
  const places = buildPlaces({ changes: [], psgc: [psgc("100000000", "Reg", "", "300"), psgc("105500000", "Prov", "", "300"), psgc("105518000", "City", "ICC", "100"), psgc("105519000", "Mun", "", "200")],
    regions: [{ adm1_psgc: "100000000", adm1_en: "Region I", area_crs: "9" }], provinces: [{ adm1_psgc: "100000000", adm2_psgc: "105500000", adm2_en: "Pangasinan", geo_level: "Prov" }],
    cities: [{ adm1_psgc: "100000000", adm2_psgc: "105500000", adm3_psgc: "105518000", adm3_en: "City of Dagupan", geo_level: "City", area_crs: "4" }, { adm1_psgc: "100000000", adm2_psgc: "105500000", adm3_psgc: "105519000", adm3_en: "Infanta", geo_level: "Mun", area_crs: "5" }], barangays: [] });
  assert.equal(places.get("0105500000").population, 200); assert.equal(places.get("0105500000").area_m2, 5);
  assert.equal(places.get("0105518000").independent, true); assert.equal(places.get("0105519000").independent, undefined);
  assert.throws(() => checkPlaces(places, []), /published count/, "an incomplete list is refused");
});
