// Builds assets/data/statistics.json: 2020 census population and PSA's 2018, 2021 and 2023 poverty incidence for the current place list.
// Run after places:build. Needs a connection the first time; the result is committed because PSA can revise its poverty table.
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const COMMIT = "be65ee15b10bba45e310f6edeec1bd45afcb33b6", RAW = "data/raw/statistics", OUT = "assets/data/statistics.json";
const CENSUS = { name: "psgc-2024-4q.csv", url: `https://raw.githubusercontent.com/faeldon/philippines-psgc-shapefiles/${COMMIT}/data/psgc/2024-4q/psgc.csv`, sha256: "04b779b6410181b86d014d1b26cc6aa6a15ed11a98c8b5846f44f1897d0c377e" };
const POVERTY_SIZE = [142, 6, 3];
const POVERTY = { name: "psa-poverty-2a.json", url: "https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB/1F/FY/0041F3DF02A.px",
  body: JSON.stringify({ query: ["Geolocation", "Threshold/Incidence/Parameters", "Year"].map((code, index) => ({ code, selection: { filter: "item", values: Array.from({ length: POVERTY_SIZE[index] }, (_, value) => String(value)) } })), response: { format: "json-stat" } }) };
const CENSUS_2020_TOTAL = 109_033_245; // Sum of the 1,642 cities and municipalities in PSA's list.
const POVERTY_NAMES = { "Mt. Province": "Mountain Province" };

const context = vm.createContext({ console });
for (const file of ["csv.js", "place-changes.js"]) vm.runInContext(await readFile(new URL(`../src/${file}`, import.meta.url), "utf8"), context);

async function source({ name, url, sha256, body }) {
  const path = `${RAW}/${name}`;
  if (!await stat(path).catch(() => null)) {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000), ...(body ? { method: "POST", body, headers: { "Content-Type": "application/json" } } : {}) });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    await writeFile(path, Buffer.from(await response.arrayBuffer()));
  }
  const bytes = await readFile(path), hash = createHash("sha256").update(bytes).digest("hex");
  if (sha256 && hash !== sha256) throw new Error(`${name} does not match its pinned checksum.`);
  return { text: bytes.toString("utf8"), hash };
}

const simple = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\(.*?\)?$/, "").replace(/\bcity of\b|\bcity\b|province/g, "").replace(/[^a-z]/g, "");

async function build() {
  await mkdir(RAW, { recursive: true });
  await mkdir("assets/data", { recursive: true });
  const [census, poverty, admin, national, ...changes] = await Promise.all([source(CENSUS), source(POVERTY), readFile("data/generated/admin.json", "utf8"), readFile("data/generated/barangays/national.json", "utf8"),
    ...["2024-1q", "2024-04", "2024-2q", "2024-3q", "2024-4q", "2025-1q", "2025-2q", "2025-07", "2025-3q", "2025-4q", "2026-1q", "2026-2q", "2026-3q"].map((id) => readFile(`data/raw/places-2026/changes-${id}.csv`, "utf8"))]);
  const places = new Map([admin, national].flatMap((text) => Object.values(JSON.parse(text).objects).flatMap((object) => object.geometries.map(({ properties }) => [properties.psgc_code, properties]))));

  let blank = 0;
  const rows = context.parseCsv(census.text.replace(/^\uFEFF/, "").replace("2020 Population,,Status", () => `2020 Population,_blank_${blank++},Status`)).rows, people = new Map();
  for (const row of rows) {
    const code = String(row["10-digit PSGC"]).padStart(10, "0"), value = String(row["2020 Population"]).replaceAll(",", "");
    if (/^\d{10}$/.test(code) && /^\d+$/.test(value)) people.set(context.currentPlaceCode(code), Number(value));
  }
  // A barangay that gave or received land since 2020 describes a different area, so its 2020 count is left out.
  // PSA footnotes those rows ("16/"); the change records add the later ones.
  const changed = new Set(rows.filter((row) => /^\d+\//.test(row._blank_0)).map((row) => context.currentPlaceCode(String(row["10-digit PSGC"]).padStart(10, "0"))));
  for (const text of changes) for (const row of context.parseCsv(text.replace(/^\uFEFF/, "")).rows) if (/^(Newly created|Division of|Merging of) barangay/.test(row.type)) for (const code of [row.code, row.old_code]) changed.add(code);
  const values = {}, put = (code, key, value) => { (values[code] ??= {})[key] = value; };
  let total = 0;
  const sums = new Map();
  for (const place of places.values()) {
    if (place.level === "barangay" && people.has(place.psgc_code) && !changed.has(place.psgc_code)) put(place.psgc_code, "pop2020", people.get(place.psgc_code));
    if (place.level !== "city") continue;
    const value = people.get(place.psgc_code);
    if (!Number.isFinite(value)) throw new Error(`No 2020 population for ${place.name}`);
    put(place.psgc_code, "pop2020", value); total += value;
    // PSA's own province and region rows mix old and new boundaries; current ones are added up from their towns.
    for (const parent of [place.region_code, place.independent ? "" : place.province_code]) if (parent) sums.set(parent, (sums.get(parent) || 0) + value);
  }
  if (total !== CENSUS_2020_TOTAL) throw new Error(`2020 population adds up to ${total}, not ${CENSUS_2020_TOTAL}`);
  for (const [code, value] of sums) put(code, "pop2020", value);

  const table = JSON.parse(poverty.text).dataset, [, measures, years] = POVERTY_SIZE;
  if (String(table.dimension.size) !== String(POVERTY_SIZE) || !/Poverty Incidence among Population/.test(Object.values(table.dimension["Threshold/Incidence/Parameters"].category.label)[1])) throw new Error("PSA's poverty table changed shape; review it before rebuilding.");
  const labels = Object.values(table.dimension.Geolocation.category.label), unmatched = [];
  const candidates = [...places.values()].filter((place) => place.level !== "barangay");
  let region = "", used = new Set();
  labels.forEach((label, index) => {
    const depth = /^\.*/.exec(label)[0].length, clean = label.replace(/^\.+/, "").replace(/\s+(?:(?:r?\d|[a-z])\/|r\d|\*+)[\s\S]*$/, "").trim();
    if (!depth) return;
    let match;
    if (depth === 2) {
      const key = /\(([^)]+)\)\s*$/.exec(clean)?.[1], numeral = /^Region ([IVX]+(?:-A)?)\b/.exec(clean)?.[1];
      match = candidates.find((place) => place.level === "region" && (numeral ? new RegExp(`^Region ${numeral}\\b(?!-)`).test(place.name) : place.name.includes(clean) || key && place.name.includes(`(${key})`) || /^MIMAROPA/.test(clean) && /MIMAROPA/i.test(place.name)));
      region = match?.psgc_code;
    } else {
      const name = POVERTY_NAMES[clean] || clean, city = /\bCity\b/.test(name.replace(/\(.*$/, "")) || region === "1300000000";
      match = candidates.find((place) => place.region_code === region && (city ? place.level === "city" && place.independent : place.level === "province") && simple(place.name) === simple(name));
    }
    const at = (measure, year) => { const cell = (index * measures + measure) * years + year, value = table.value[cell]; return Number.isFinite(value) && !table.status?.[cell] ? value : null; };
    // PSA's table still counts Sulu under BARMM; on the current list it is in Region IX, so neither regional rate fits today's area.
    if (/^Sulu\b/.test(clean)) match = candidates.find((place) => place.level === "province" && place.name === "Sulu");
    if (["0900000000", "1900000000"].includes(match?.psgc_code)) return;
    if (!match) { if (!/District$/.test(clean) && clean !== "Maguindanao") unmatched.push(label); return; }
    if (used.has(match.psgc_code)) throw new Error(`${label} matches ${match.name} twice`);
    used.add(match.psgc_code);
    ["2018", "2021", "2023"].forEach((year, offset) => {
      if (at(1, offset) === null) return;
      put(match.psgc_code, `pov${year}`, Math.round(at(1, offset) * 10) / 10);
      if (at(2, offset) !== null) put(match.psgc_code, `cv${year}`, Math.round(at(2, offset) * 10) / 10);
    });
  });
  if (unmatched.length) throw new Error(`Poverty rows without a place: ${unmatched.join("; ")}`);
  const columns = ["pop2020", "pov2018", "pov2021", "pov2023", "cv2018", "cv2021", "cv2023"];
  const packed = Object.fromEntries(Object.entries(values).sort().map(([code, item]) => { const row = columns.map((key) => item[key] ?? null); while (row.at(-1) === null) row.pop(); return [code, row]; }));
  await writeFile(OUT, `${JSON.stringify({ version: 1, columns, sources: { population: { title: "2020 Census of Population and Housing, PSA (PSGC, 4th quarter 2024)", url: CENSUS.url, sha256: census.hash }, poverty: { title: table.label, url: POVERTY.url, sha256: poverty.hash } }, values: packed }).replaceAll('],"', '],\n"')}\n`);
  console.log(`Built ${Object.keys(packed).length} places; poverty for ${used.size}. Without 2023 poverty: ${candidates.filter((place) => (place.level !== "city" || place.independent) && values[place.psgc_code]?.pov2023 === undefined).map((place) => place.name).join(", ")}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
