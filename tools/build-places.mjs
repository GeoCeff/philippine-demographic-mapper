// Builds every map file the app loads from one pinned community release of the PSA/NAMRIA boundaries.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import vm from "node:vm";

const run = promisify(execFile), compress = promisify(gzip);
const REPOSITORY = "faeldon/philippines-psgc-shapefiles", RELEASE = "v1.0.1", COMMIT = "be65ee15b10bba45e310f6edeec1bd45afcb33b6";
const RAW = `https://raw.githubusercontent.com/${REPOSITORY}/${COMMIT}`;
export const QUARTERS = ["2023-4q", "2024-1q", "2024-04", "2024-2q", "2024-3q", "2024-4q", "2025-1q", "2025-2q", "2025-07", "2025-3q", "2025-4q", "2026-1q", "2026-2q", "2026-3q"];
export const SOURCE = {
  repository: REPOSITORY, release: RELEASE, commit: COMMIT, snapshot: "2026-09-30", boundaryDate: "2023-11-06",
  files: [
    { name: "PH_Adm4_BgySubMuns.shp.zip", url: `https://github.com/${REPOSITORY}/releases/download/${RELEASE}/PH_Adm4_BgySubMuns.shp.zip`, sha256: "0c1627035e1bef618a7f57ca96bc93822710aef03aa0c273a922f3b7cd3b198a" },
    { name: "PH_Adm1_Regions.csv", url: `${RAW}/dist/PH_Adm1_Regions.csv`, sha256: "79df5791ae80423b6a757e4ce3823875555ae3b96cbb7793f801049832e9c2c5" },
    { name: "PH_Adm2_ProvDists.csv", url: `${RAW}/dist/PH_Adm2_ProvDists.csv`, sha256: "eda5cd675f3963d223aab922d297997921d2a55f79274b0196c808e2995d7b04" },
    { name: "PH_Adm3_MuniCities.csv", url: `${RAW}/dist/PH_Adm3_MuniCities.csv`, sha256: "4df9e3f0550665d19d6639da72fb63dc2474163107686090339474b12782b4fc" },
    { name: "PH_Adm4_BgySubMuns.csv", url: `${RAW}/dist/PH_Adm4_BgySubMuns.csv`, sha256: "a6c49cca6ffcab6e106ed6665721d0a5494b02ad8ed386fcb7756644ff25193a" },
    { name: "psgc.csv", url: `${RAW}/data/psgc/2026-3q/psgc.csv`, sha256: "83cbac96063b9227994b5fd17f791a3ac9ddac76427b3b01c3fe5a2a9f2f796b" }
  ],
  changes: QUARTERS.slice(1).map((id, index) => ({ name: `changes-${id}.csv`, url: `${RAW}/data/psgc/${id}/diff-from-${QUARTERS[index]}.csv` }))
};
// PSA's published totals for this list (National Summary, 30 September 2026).
export const OFFICIAL = { region: 18, province: 82, city: 1642, barangay: 42010, residents: 112_727_776 };
const GEOGRAPHIC_AREA = "1999900000";
const INDEPENDENT = { HUC: "highly_urbanized_city", ICC: "independent_component_city" };

const context = vm.createContext({ console });
for (const file of ["csv.js", "place-changes.js", "topology.js"]) vm.runInContext(await readFile(new URL(`../src/${file}`, import.meta.url), "utf8"), context);
const parseCsv = context.parseCsv, pad = (code) => String(code).padStart(10, "0");
export const topologyFeatures = context.topologyFeatures, currentPlaceCode = context.currentPlaceCode;
export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function fileHash(path) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest("hex");
}

async function fetchSource(raw, file) {
  const path = join(raw, file.name);
  if (!await stat(path).catch(() => null)) {
    console.log(`Downloading ${file.name}`);
    const response = await fetch(file.url, { signal: AbortSignal.timeout(600_000) });
    if (!response.ok) throw new Error(`${file.url}: HTTP ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(`${path}.part`));
    if (file.sha256 && await fileHash(`${path}.part`) !== file.sha256) throw new Error(`${file.name}: the download does not match its pinned checksum.`);
    await rename(`${path}.part`, path);
  } else if (file.sha256 && await fileHash(path) !== file.sha256) throw new Error(`${file.name}: the saved copy does not match its pinned checksum. Move it away and build again.`);
  return path;
}

// One record per place: names, parents, 2024 census population and mapped area.
export function buildPlaces(tables) {
  const psgc = new Map();
  for (const row of tables.psgc) {
    const code = pad(Object.values(row)[1]);
    const population = row["2024 Population"].replaceAll(",", "");
    psgc.set(code, { level: row["Geographic Level"], cityClass: row["City Class"], population: /^\d+$/.test(population) ? Number(population) : null });
  }
  const places = new Map(), people = (code) => psgc.get(code)?.population ?? null;
  const add = (code, values) => places.set(code, { psgc_code: code, ...values });
  for (const row of tables.regions) { const code = pad(row.adm1_psgc); add(code, { name: row.adm1_en, level: "region", admin_type: "region", region_code: code, population: people(code), area_m2: Number(row.area_crs) }); }
  const provinces = new Set();
  for (const row of tables.provinces) {
    const code = pad(row.adm2_psgc);
    if (row.geo_level !== "Prov" && code !== GEOGRAPHIC_AREA) continue;
    provinces.add(code);
    add(code, { name: code === GEOGRAPHIC_AREA ? "Special Geographic Area" : row.adm2_en, level: "province", admin_type: code === GEOGRAPHIC_AREA ? "special_geographic_area" : "province", region_code: pad(row.adm1_psgc), province_code: code, population: people(code), area_m2: 0 });
  }
  for (const row of tables.cities) {
    const code = pad(row.adm3_psgc), province = pad(row.adm2_psgc), cityClass = psgc.get(code)?.cityClass;
    const inProvince = provinces.has(province), independent = Object.hasOwn(INDEPENDENT, cityClass) || !inProvince;
    add(code, { name: row.adm3_en, level: "city", admin_type: row.geo_level === "Mun" ? "municipality" : INDEPENDENT[cityClass] || "component_city",
      ...(independent ? { independent: true } : {}), region_code: pad(row.adm1_psgc), province_code: inProvince ? province : "", city_municipality_code: code, population: people(code), area_m2: Number(row.area_crs) });
    if (!independent) places.get(province).area_m2 += Number(row.area_crs);
    // PSA counts independent component cities in their province; the province map draws them separately, so they are taken out here.
    if (cityClass === "ICC") places.get(province).population -= people(code);
  }
  // Barangays whose new neighbours have no published border still show their old, larger shape: no density for them.
  const unsplit = new Set(tables.changes.filter((row) => row.type === "Newly created barangay" && tables.barangays.some((item) => pad(item.adm4_psgc) === row.code && item.geom_src === "none")).map((row) => row.old_code));
  for (const code of ["1206317009", "1206317011"]) unsplit.add(code); // Tupi's second and third mother barangays, listed on PSA continuation rows.
  for (const row of tables.barangays) {
    if (row.geo_level !== "Bgy") continue;
    const code = pad(row.adm4_psgc), city = places.get(pad(row.adm3_psgc));
    add(code, { name: row.adm4_en, level: "barangay", admin_type: "barangay", region_code: pad(row.adm1_psgc), province_code: city.province_code, city_municipality_code: city.psgc_code,
      population: people(code), area_m2: row.geom_src === "none" || unsplit.has(code) ? null : Number(row.area_crs), shape: row.geom_src });
  }
  return places;
}

export function checkPlaces(places, changes) {
  const list = [...places.values()], sum = (items) => items.reduce((total, place) => total + (place.population ?? NaN), 0);
  for (const level of ["region", "city", "barangay"]) if (list.filter((place) => place.level === level).length !== OFFICIAL[level]) throw new Error(`Expected ${OFFICIAL[level]} ${level} records from PSA's published count`);
  if (list.filter((place) => place.admin_type === "province").length !== OFFICIAL.province) throw new Error("Province count differs from PSA's published count");
  for (const level of ["region", "barangay", "city"]) if (sum(list.filter((place) => place.level === level)) !== OFFICIAL.residents) throw new Error(`${level} population does not add up to the census total`);
  if (sum(list.filter((place) => place.level === "province" || place.independent)) !== OFFICIAL.residents) throw new Error("The province map would count people twice or leave some out");
  for (const place of list) for (const key of ["region_code", "province_code", "city_municipality_code"]) if (place[key] && !places.has(place[key])) throw new Error(`${place.psgc_code} has an unknown parent`);
  let verified = 0;
  for (const row of changes) if (/^Transfer/.test(row.type) && /^\d{10}$/.test(row.old_code) && row.code !== row.old_code) {
    if (places.has(row.old_code)) throw new Error(`Old code ${row.old_code} now means a different place; it cannot be updated automatically`);
    if (currentPlaceCode(row.old_code) !== row.code || !places.has(row.code)) throw new Error(`src/place-changes.js does not turn ${row.old_code} into ${row.code}`);
    verified++;
  }
  if (verified < 1850) throw new Error("PSA's change records are incomplete");
  return verified;
}

const publicRecord = ({ area_m2, shape, ...place }) => ({ ...place, ...(area_m2 ? { area_km2: Math.round(area_m2 / 100) / 10000 } : {}), ...(shape && shape !== "source" ? { shape } : {}) });

export async function buildAll({ raw = "data/raw/places-2026", out = "data/generated", metadata: metadataPath = "data/source_metadata.json" } = {}) {
  const started = performance.now();
  await mkdir(raw, { recursive: true });
  const paths = Object.fromEntries(await Promise.all([...SOURCE.files, ...SOURCE.changes].map(async (file) => [file.name, await fetchSource(raw, file)])));
  const read = async (name) => parseCsv((await readFile(paths[name], "utf8")).replace(/^\uFEFF/, ""));
  const changes = (await Promise.all(SOURCE.changes.map((file) => read(file.name)))).flatMap((table) => table.rows);
  // PSA's sheet has blank header cells; name them so the strict reader accepts it.
  const psgcText = (await readFile(paths["psgc.csv"], "utf8")).replace(/^\uFEFF?,/, "_blank,").replace("2024 Population,,Status", "2024 Population,_blank_10,Status");
  const places = buildPlaces({ psgc: parseCsv(psgcText).rows.filter((row) => /^\d{9,10}$/.test(row["10-digit PSGC"])), regions: (await read("PH_Adm1_Regions.csv")).rows, provinces: (await read("PH_Adm2_ProvDists.csv")).rows,
    cities: (await read("PH_Adm3_MuniCities.csv")).rows, barangays: (await read("PH_Adm4_BgySubMuns.csv")).rows, changes });
  const verified = checkPlaces(places, changes);
  const independent = [...places.values()].filter((place) => place.independent).map((place) => place.psgc_code);

  await mkdir(out, { recursive: true });
  const work = await mkdtemp(join(out, ".build-")), stage = join(work, "stage");
  try {
    for (const folder of ["overview", "regions", "detail", "stage/barangays/region", "stage/barangays/detail/city"]) await mkdir(join(work, folder), { recursive: true });
    const mapshaper = join(createRequire(import.meta.url).resolve("mapshaper/package.json"), "../bin/mapshaper");
    const shape = (...args) => run(process.execPath, ["--max-old-space-size=6144", mapshaper, "-i", paths["PH_Adm4_BgySubMuns.shp.zip"], "name=barangay", "-filter", 'geo_level !== "SubMun"', "-proj", "wgs84",
      "-each", `const code = (value) => String(value).padStart(10, "0"); id = code(adm4_psgc); city = code(adm3_psgc); region = code(adm1_psgc); province = ${JSON.stringify(independent)}.includes(city) ? "" : code(adm2_psgc)`, "-filter-fields", "id,city,region,province", ...args], { maxBuffer: 64e6 });
    console.log("Shaping borders…");
    // ponytail: two passes keep peak memory near 6 GB; a split pass would allow smaller machines.
    await shape("-simplify", "weighted", "keep-shapes", "interval=120", "-o", `${work}/overview/national.json`, "format=topojson", "quantization=100000",
      "-split", "region", "+", "-o", `${work}/regions`, "target=0*,1*", "format=topojson", "singles", "quantization=100000",
      "-dissolve", "city", "target=barangay", "copy-fields=region,province", "name=city", "+", "-dissolve", "province", "target=city", "name=province", "+", "-filter", "target=province", "Boolean(province)",
      "-dissolve", "region", "target=city", "name=region", "+", "-simplify", "target=city", "weighted", "keep-shapes", "interval=350", "-o", `${work}/overview/admin.json`, "target=region,province,city", "format=topojson", "quantization=100000");
    await shape("-split", "city", "-o", `${work}/detail`, "format=topojson", "singles", "quantization=1000000");

    const load = async (path) => JSON.parse(await readFile(path, "utf8"));
    const attach = (topology, level) => {
      for (const [name, object] of Object.entries(topology.objects)) object.geometries = object.geometries.flatMap(({ type, arcs, properties }) => {
        const place = places.get(level ? properties.id : properties[name]);
        return type && place ? [{ type, arcs, properties: publicRecord(place) }] : [];
      });
      return topology;
    };
    const count = (topology) => Object.values(topology.objects).reduce((total, object) => total + object.geometries.length, 0);
    const save = async (path, topology, gz = false) => {
      const bytes = gz ? await compress(JSON.stringify(topology), { level: 9 }) : Buffer.from(JSON.stringify(topology));
      await writeFile(join(stage, path), bytes);
      return { path, bytes: bytes.length, sha256: sha256(bytes), features: count(topology) };
    };
    const admin = await save("admin.json", attach(await load(`${work}/overview/admin.json`)));
    const index = { version: 2, snapshot: SOURCE.snapshot, release_tag: RELEASE, admin, national: await save("barangays/national.json", attach(await load(`${work}/overview/national.json`), "barangay")), scopes: { region: [], province: [], city: [] } };
    for (const file of (await readdir(`${work}/regions`)).sort()) { const code = file.slice(0, 10); index.scopes.region.push({ code, ...await save(`barangays/region/${code}.json`, attach(await load(`${work}/regions/${file}`), "barangay")) }); }
    const overview = new Map(index.scopes.region.map((entry) => [entry.code, entry.path])), chunks = new Map();
    for (const file of (await readdir(`${work}/detail`)).sort()) {
      const code = file.slice(0, 10), place = places.get(code), detail = await save(`barangays/detail/city/${code}.json.gz`, attach(await load(`${work}/detail/${file}`), "barangay"), true);
      index.scopes.city.push({ code, path: overview.get(place.region_code), detail });
      if (place.province_code) chunks.set(place.province_code, [...chunks.get(place.province_code) || [], code]);
    }
    for (const [code, cities] of [...chunks].sort()) index.scopes.province.push({ code, path: overview.get(places.get(code).region_code), cities });
    // Parents are stored in names so the note reads without a lookup.
    const missing = [...places.values()].filter((place) => place.shape === "none").map((place) => ({ psgc_code: place.psgc_code, name: `${place.name}, ${places.get(place.city_municipality_code).name}` }));
    const approximate = [...places.values()].filter((place) => ["plotted", "dissolved"].includes(place.shape)).map(({ psgc_code, name, shape }) => ({ psgc_code, name, shape }));
    if (index.national.features !== OFFICIAL.barangay - missing.length || index.scopes.city.length !== OFFICIAL.city) throw new Error("Some places lost their shape while building");
    index.missing = missing; index.approximate = approximate;
    await writeFile(join(stage, "barangays/index.json"), JSON.stringify(index));
    for (const name of ["admin.json", "barangays"]) await replace(join(stage, name), join(out, name), work);
    const metadata = JSON.parse(await readFile(metadataPath, "utf8"));
    metadata.boundary_mode = "current PSA place list on 2023 NAMRIA/PSA shapes";
    metadata.caveat = `Places follow PSA's list of 30 September 2026. Shapes are NAMRIA/PSA's of November 2023 with later changes applied by a community project; they are not legal boundaries. ${missing.length} new barangays have no published shape (${missing.map((place) => place.name).join("; ")}) and ${approximate.length} shapes are approximate.`;
    metadata.latest_boundary_release = { repository: REPOSITORY, release_tag: RELEASE, commit: COMMIT, release_url: `https://github.com/${REPOSITORY}/releases/tag/${RELEASE}`, snapshot: SOURCE.snapshot, namria_version: SOURCE.boundaryDate,
      attribution: { boundaries: "NAMRIA and PSA, distributed by OCHA on HDX, CC BY-IGO", places: "Philippine Statistics Authority, PSGC Third Quarter 2026 and 2024 Census of Population, CC BY 4.0", matching: `${REPOSITORY}, MIT-licensed project` },
      files: SOURCE.files, admin_features: admin.features, barangay_features: index.national.features, missing_shapes: missing, reconstructed_shapes: approximate, caveat: metadata.caveat };
    await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
    console.log(`Built ${admin.features} regions, provinces and cities and ${index.national.features} barangays in ${Math.round((performance.now() - started) / 1000)} s. ${verified} PSA code moves verified; ${missing.length} barangays have no published shape.`);
  } finally { await rm(work, { recursive: true, force: true }); }
}

// The previous build is moved aside first and restored if the new one cannot take its place.
async function replace(from, to, work) {
  const previous = join(work, `previous-${to.split(/[\\/]/).at(-1)}`), existed = Boolean(await stat(to).catch(() => null));
  if (existed) await rename(to, previous);
  try { await rename(from, to); } catch (error) { if (existed) await rename(previous, to); throw error; }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildAll();
