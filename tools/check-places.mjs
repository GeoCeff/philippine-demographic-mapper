// Read-only check of the complete built map package: files, shapes, parents and population.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { OFFICIAL, SOURCE, sha256, topologyFeatures } from "./build-places.mjs";
import { validateCollection } from "./write-output-set.mjs";

const out = process.argv[2] || "data/generated";
const index = JSON.parse(await readFile(join(out, "barangays/index.json"), "utf8"));
assert.equal(index.snapshot, SOURCE.snapshot, "Old map files. Run npm run places:build.");

async function load(entry) {
  const bytes = await readFile(join(out, entry.path));
  assert.equal(bytes.length, entry.bytes, `${entry.path}: size`);
  assert.equal(sha256(bytes), entry.sha256, `${entry.path}: checksum`);
  const features = topologyFeatures(JSON.parse(entry.path.endsWith(".gz") ? gunzipSync(bytes) : bytes));
  validateCollection({ type: "FeatureCollection", features }, entry.features, entry.path);
  for (const { geometry, properties } of features) for (const polygon of geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) for (const [lon, lat] of polygon[0]) {
    assert(lon > 114 && lon < 127 && lat > 4 && lat < 22, `${properties.name} is drawn outside the Philippines`);
  }
  return features.map((feature) => feature.properties);
}
// Array.from: the topology code runs in its own context, and strict comparison tells its arrays apart.
const codes = (places) => Array.from(places, (place) => place.psgc_code).sort();
const people = (places) => places.reduce((total, place) => total + place.population, 0);

const admin = await load(index.admin), byCode = new Map(admin.map((place) => [place.psgc_code, place]));
assert.equal(byCode.size, admin.length, "a region, province or city appears twice");
const regions = admin.filter((place) => place.level === "region"), cities = admin.filter((place) => place.level === "city");
assert.equal(regions.length, OFFICIAL.region); assert.equal(cities.length, OFFICIAL.city);
for (const places of [regions, cities, admin.filter((place) => place.level === "province" || place.independent)]) assert.equal(people(places), OFFICIAL.residents, "population does not add up");

const national = await load(index.national), nationalCodes = codes(national);
assert.equal(new Set(nationalCodes).size + index.missing.length, OFFICIAL.barangay);
for (const place of national) for (const key of ["region_code", "city_municipality_code"]) assert(byCode.has(place[key]), `${place.psgc_code}: unknown parent`);

const regional = [];
for (const entry of index.scopes.region) { const places = await load(entry); assert(places.every((place) => place.region_code === entry.code)); regional.push(...places); }
assert.deepEqual(codes(regional), nationalCodes, "region files and the national file differ");

const detailed = [];
for (const entry of index.scopes.city) { const places = await load(entry.detail); assert(places.every((place) => place.city_municipality_code === entry.code)); detailed.push(...places); }
assert.deepEqual(codes(detailed), nationalCodes, "detailed files and the national file differ");
for (const entry of index.scopes.province) assert.deepEqual([...entry.cities].sort(), codes(cities.filter((city) => city.province_code === entry.code)), `${entry.code}: wrong cities`);

console.log(`Map package passed: ${admin.length} regions, provinces and cities; ${national.length} barangays in ${index.scopes.city.length} detailed files; population ${OFFICIAL.residents.toLocaleString("en-US")}.`);
