import { readFile, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { isMainThread, parentPort, workerData, Worker } from "node:worker_threads";
import vm from "node:vm";
import { writeOutputSet } from "./write-output-set.mjs";

export const REFERENCE_SOURCE = Object.freeze({
  publisher: "Philippine Statistics Authority", edition: "2026-Q3", asOf: "2026-09-30", publishedOn: "2026-10-12",
  page: "https://psa.gov.ph/classification/psgc", url: "https://psa.gov.ph/system/files/scd/PSGC-3Q-2026-Publication-Datafile.xlsx",
  license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/", termsUrl: "https://psa.gov.ph/terms-of-use",
  attribution: "Philippine Statistics Authority, Philippine Standard Geographic Code, Third Quarter 2026 (as of 30 September 2026), CC BY 4.0. Normalized and compared with historical geometry by Philippine Demographic Mapper."
});
const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const normalized = (value) => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
const headerKey = (value) => normalized(value).replace(/[^a-z0-9]/g, "");
const levels = new Map([["reg", "region"], ["region", "region"], ["prov", "province"], ["province", "province"], ["city", "city"], ["mun", "city"], ["municipality", "city"], ["bgy", "barangay"], ["brgy", "barangay"], ["barangay", "barangay"], ["dist", "district"], ["district", "district"], ["submun", "submunicipality"], ["submunicipality", "submunicipality"]]);

export function normalizeReferenceCells(cells) {
  let header = -1, columns;
  for (let index = 0; index < Math.min(cells.length, 30); index++) {
    const keys = cells[index].map(headerKey), find = (candidates) => keys.findIndex((key) => candidates.includes(key));
    const code = find(["10digitpsgc", "10digitpsgccode", "psgccode", "psgc", "code"]), name = find(["name", "geographicname", "geographicareaname"]), level = find(["geographiclevel", "level"]);
    if (code >= 0 && name >= 0 && level >= 0) { header = index; columns = { code, name, level, declaredTenDigits: keys[code].startsWith("10digit"), type: find(["cityclass", "cityclassification", "admintype"]) }; break; }
  }
  if (header < 0) throw new Error("No supported PSGC/name/geographic-level header found in the first 30 rows. Inspect the official workbook layout; no reference was published.");
  const rows = [], seen = new Set();
  for (let index = header + 1; index < cells.length; index++) {
    const cellsRow = cells[index], raw = String(cellsRow[columns.code] ?? "").trim(), rawLevel = normalized(cellsRow[columns.level]);
    if (!raw && !rawLevel) continue;
    // Official 10-digit headers define fixed-width identifiers; padding restores Excel's discarded leading zero only.
    const code = columns.declaredTenDigits && /^\d{9}$/.test(raw) ? raw.padStart(10, "0") : raw;
    if (!/^\d{10}$/.test(code) || code === "0000000000") {
      if (!/^\d/.test(raw) && !levels.has(rawLevel)) continue; // Footer notes are not geography records.
      throw new Error(`Workbook row ${index + 1} has an invalid 10-digit place identifier.`);
    }
    const level = levels.get(rawLevel), name = String(cellsRow[columns.name] ?? "").trim();
    if (!level || !name || name.length > 240 || seen.has(code)) throw new Error(`Workbook row ${index + 1} has an unsupported level, invalid name or repeated code ${code}.`);
    seen.add(code);
    const cityClass = String(cellsRow[columns.type] ?? "").trim().toUpperCase();
    rows.push({ code, name, level, parentCode: "", type: rawLevel === "mun" || rawLevel === "municipality" ? "municipality" : cityClass || level });
  }
  if (!rows.length || rows.length > 50000) throw new Error("Reference must contain 1–50,000 unique place records.");
  const byCode = new Map(rows.map((row) => [row.code, row]));
  for (const row of rows) {
    if (row.level === "region") continue;
    const region = row.code.slice(0, 2) + "00000000", province = row.code.slice(0, 5) + "00000", city = row.code.slice(0, 7) + "000";
    const candidates = row.level === "barangay" ? [city] : row.level === "submunicipality" ? [province] : row.level === "city" ? [province, region] : [region];
    const parent = candidates.map((code) => byCode.get(code)).find((candidate) => candidate && candidate !== row && (row.level === "barangay" ? ["city", "submunicipality"].includes(candidate.level) : row.level === "submunicipality" ? candidate.level === "city" : ["province", "region"].includes(candidate.level)));
    if (!parent) throw new Error(`No exact encoded parent is present for ${row.code} (${row.name}); inspect the source rather than inferring a parent.`);
    row.parentCode = parent.code;
  }
  return rows.sort((left, right) => left.code.localeCompare(right.code));
}

export function reconcileReference(reference, lookup) {
  if (!Array.isArray(lookup) || lookup.length > 100000) throw new Error("Historical lookup must be an array with at most 100,000 geometry records.");
  const current = new Map(reference.map((row) => [row.code, row])), historical = new Map(), records = [];
  for (const row of lookup) {
    if (!row || typeof row !== "object" || row.has_geometry === false) continue;
    const code = String(row.psgc_code || row.source_code || "");
    if (!historical.has(code)) historical.set(code, []); historical.get(code).push(row);
  }
  for (const [code, matches] of historical) {
    const next = current.get(code), first = matches[0];
    const parents = (row) => row.level === "barangay" ? row.city_municipality_code : row.level === "city" ? row.province_code || row.region_code : row.level === "province" ? row.region_code : "";
    const signatures = new Set(matches.map((row) => JSON.stringify([normalized(row.name), row.level, parents(row)])));
    const differences = next ? [normalized(first.name) !== normalized(next.name) && "name", first.level !== next.level && "level", String(parents(first) || "") !== next.parentCode && "encoded/geographic parent", signatures.size > 1 && "multiple historical identities"].filter(Boolean) : [];
    records.push({ historical_code: code, historical_name: String(first.name || ""), historical_level: String(first.level || ""), historical_parent: String(parents(first) || ""), geometry_records: matches.length,
      current_code: next?.code || "", current_name: next?.name || "", current_level: next?.level || "", current_parent: next?.parentCode || "",
      status: !/^\d{10}$/.test(code) ? "source_identifier_only" : !next ? "not_in_current_reference" : differences.length ? "exact_code_needs_review" : "exact_code_match",
      differences: differences.join("; "), crosswalk_basis: next ? "same exact identifier only; geometry is historical" : "no mapping proposed", review: next && !differences.length ? "identity agrees; geometry not certified current" : "manual review required; no automatic remapping" });
  }
  for (const next of reference) if (!historical.has(next.code)) records.push({ historical_code: "", historical_name: "", historical_level: "", historical_parent: "", geometry_records: 0,
    current_code: next.code, current_name: next.name, current_level: next.level, current_parent: next.parentCode, status: "no_historical_geometry", differences: "", crosswalk_basis: "no mapping proposed", review: "manual review required; do not synthesize a boundary" });
  const counts = {};
  for (const record of records) counts[record.status] = (counts[record.status] || 0) + 1;
  return { counts, records };
}

async function parseWorkbook(bytes, sheetName) {
  return new Promise((resolveResult, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { bytes, sheetName }, resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 } });
    const timer = setTimeout(() => { worker.terminate(); reject(new Error("PSGC parsing exceeded 20 seconds; no outputs were changed.")); }, 20000);
    const done = () => { clearTimeout(timer); worker.terminate(); };
    worker.once("message", (result) => { done(); result.error ? reject(new Error(result.error)) : resolveResult(result); });
    worker.once("error", (error) => { done(); reject(error); });
    worker.once("exit", (code) => { if (code) { clearTimeout(timer); reject(new Error(`PSGC parser stopped (${code}); no outputs were changed.`)); } });
  });
}

async function boundedFile(path, limit) {
  if ((await stat(path)).size > limit) throw new Error(`Input exceeds ${limit.toLocaleString()} bytes: ${path}`);
  const bytes = await readFile(path); if (bytes.length > limit) throw new Error("Input changed while being read and now exceeds the size limit."); return bytes;
}

async function downloadOfficial(path) {
  const response = await fetch(REFERENCE_SOURCE.url, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Official PSGC workbook download failed: HTTP ${response.status}. No reference or geometry changed. Download it manually from the official page and supply --input and --sha256 when access is available.`);
  if (Number(response.headers.get("content-length")) > 25_000_000) throw new Error("Official workbook exceeds the 25 MB source limit.");
  const chunks = []; let length = 0;
  for await (const chunk of response.body) { length += chunk.byteLength; if (length > 25_000_000) { await response.body.cancel().catch(() => {}); throw new Error("Download exceeded 25 MB."); } chunks.push(chunk); }
  const bytes = Buffer.concat(chunks);
  if (bytes.length < 22 || bytes.readUInt32LE(0) !== 0x04034b50) throw new Error("The official endpoint did not return an XLSX archive. No source file was saved.");
  const sha256 = digest(bytes), previous = await readFile(path).catch((error) => { if (error.code === "ENOENT") return null; throw error; });
  if (previous && digest(previous) !== sha256) throw new Error("The existing pinned source differs from the current download. Keep it and choose a new filename for the new source.");
  if (!previous) await writeFile(path, bytes, { flag: "wx" });
  console.log(`Official workbook saved: ${path}\nSHA256 ${sha256}\nBuild with --input "${path}" --sha256 ${sha256}`);
}

const csvEscape = (value) => { const raw = String(value ?? ""), text = /^[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw; return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; };

export async function buildReference({ input, sha256, out = "data/reference", lookup = "data/generated/admin_lookup.json", sheet = "", fixture = false }) {
  if (!input || !/^[0-9a-f]{64}$/i.test(sha256 || "")) throw new Error("Provide --input and its explicit --sha256 pin. The CLI never publishes unpinned workbook bytes.");
  const bytes = await boundedFile(input, 25_000_000), actual = digest(bytes);
  if (actual !== sha256.toLowerCase()) throw new Error("Source SHA256 mismatch. Existing reference outputs and geometry were not changed.");
  const parsed = await parseWorkbook(bytes, sheet), rows = normalizeReferenceCells(parsed.cells);
  const lookupBytes = await boundedFile(lookup, 100_000_000), comparison = reconcileReference(rows, JSON.parse(lookupBytes));
  const byLevel = {}; for (const row of rows) byLevel[row.level] = (byLevel[row.level] || 0) + 1;
  if (!fixture && (!byLevel.region || !byLevel.province || !byLevel.city || (byLevel.barangay || 0) < 30000)) throw new Error("This worksheet does not contain a complete Philippine hierarchy (including at least 30,000 barangays). Inspect/select the official publication's full worksheet; no partial hierarchy was published.");
  const source = { ...REFERENCE_SOURCE, sha256: actual, worksheet: parsed.sheetName, verification: "explicit local workbook SHA256 pin; publisher URL documented separately" };
  if (fixture) { source.edition = "synthetic-fixture"; source.attribution = "Synthetic test records; no official geography claim."; }
  const status = { schemaVersion: 1, status: fixture ? "fixture" : "ready", source, referenceCounts: byLevel, totalRecords: rows.length, historicalLookupSha256: digest(lookupBytes), reconciliationCounts: comparison.counts,
    caveat: "This is a reference hierarchy, not updated geometry. Exact-code identity is not evidence that a boundary shape is current. Name, parent and level differences require review; no inferred/fuzzy crosswalks are applied." };
  const snapshot = { schemaVersion: 1, source, columns: ["code", "name", "level", "parentCode", "type"], parentBasis: "Exact fixed-width PSGC prefixes whose parent records exist in this workbook; geographic encoding only, not a legal ruling on political subordination.", rows: rows.map((row) => [row.code, row.name, row.level, row.parentCode, row.type]) };
  const headers = Object.keys(comparison.records[0] || {}), csv = [headers.join(","), ...comparison.records.map((record) => headers.map((key) => csvEscape(record[key])).join(","))].join("\n") + "\n";
  const report = `# PSGC reference and historical geometry reconciliation\n\n${REFERENCE_SOURCE.attribution}\n\nReference: ${REFERENCE_SOURCE.edition}, as of ${REFERENCE_SOURCE.asOf}; source publication ${REFERENCE_SOURCE.publishedOn}.\nSource: ${REFERENCE_SOURCE.url}\nWorkbook SHA256: ${actual}\nHistorical lookup SHA256: ${digest(lookupBytes)}\nWorksheet: ${parsed.sheetName}\n\nCounts derived from the pinned workbook: ${JSON.stringify(byLevel)} (${rows.length} total).\n\nReconciliation: ${JSON.stringify(comparison.counts)}. See reconciliation.csv for every exact-code match and discrepancy.\n\n${status.caveat}\n\nThe parent comparison uses encoded/geographic associations. HUC/ICC geographic province fields do not establish administrative subordination. A name discrepancy is not automatically a legal rename. Missing identifiers are not matched by name or neighboring codes. This command does not modify boundary files, the active map, import joins or saved projects.\n`;
  const outputs = [{ path: join(out, "status.json"), bytes: JSON.stringify(status, null, 2) + "\n" }, { path: join(out, "snapshot.json"), bytes: JSON.stringify(snapshot) + "\n" }, { path: join(out, "reconciliation.csv"), bytes: csv }, { path: join(out, "reconciliation.md"), bytes: report }];
  const key = (path) => process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path);
  const inputs = new Set([input, lookup].map(key));
  if (outputs.some((output) => inputs.has(key(output.path)))) throw new Error("Reference output paths must not overwrite source workbook or historical lookup inputs.");
  await writeOutputSet(outputs);
  return status;
}

async function main(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index++) { const key = argv[index]; if (!/^--(?:input|sha256|out|lookup|sheet|download)$/.test(key) || !argv[index + 1] || argv[index + 1].startsWith("--")) throw new Error("Usage: node tools/geography-reference.mjs --download work/PSGC.xlsx OR --input file.xlsx --sha256 HASH [--sheet NAME] [--lookup lookup.json] [--out data/reference]"); args[key.slice(2)] = argv[++index]; }
  if (args.download) { if (Object.keys(args).length !== 1) throw new Error("Use --download on its own, then build with its displayed SHA256."); await downloadOfficial(args.download); return; }
  const status = await buildReference(args); console.log(`Pinned PSGC reference: ${status.totalRecords} records; ${JSON.stringify(status.reconciliationCounts)}. Historical geometry unchanged.`);
}

if (!isMainThread) {
  try {
    const vendorPath = join(projectRoot, "assets/vendor/xlsx-0.20.3.min.js"), vendor = await readFile(vendorPath), vendorSource = JSON.parse(await readFile(join(projectRoot, "assets/vendor/sheetjs-source.json"), "utf8"));
    if (digest(vendor) !== vendorSource.sha256) throw new Error("Pinned SheetJS parser SHA256 mismatch.");
    const context = vm.createContext({ ArrayBuffer, Uint8Array, DataView, Blob, TextDecoder, DecompressionStream, self: {}, workbookBytes: Uint8Array.from(workerData.bytes).buffer, requestedSheet: workerData.sheetName });
    context.importScripts = (path) => { if (path !== "csv.js") throw new Error("Unexpected script requested by workbook validation."); };
    vm.runInContext(await readFile(join(projectRoot, "src/data-import-worker.js"), "utf8"), context, { timeout: 1000 });
    await vm.runInContext("checkXlsxArchive(workbookBytes)", context, { timeout: 2000 });
    vm.runInContext(vendor.toString("utf8"), context, { timeout: 3000 });
    const parsed = vm.runInContext(`(() => {
      const names = XLSX.read(workbookBytes, { type: "array", bookSheets: true }).SheetNames;
      if (!names.length || names.length > 128) throw new Error("Workbook must have 1–128 sheets.");
      const sheetName = requestedSheet || names.find((name) => /psgc/i.test(name) && !/summary|change/i.test(name)) || names[0];
      if (!names.includes(sheetName)) throw new Error("Requested worksheet is absent: " + sheetName);
      const workbook = XLSX.read(workbookBytes, { type: "array", sheets: [sheetName], sheetRows: 50031, cellFormula: false, cellHTML: false, dense: true });
      const sheet = workbook.Sheets[sheetName], range = XLSX.utils.decode_range(sheet["!fullref"] || sheet["!ref"] || "A1");
      if (range.e.r > 50030 || range.e.c >= 128 || (range.e.r + 1) * (range.e.c + 1) > 2_000_000) throw new Error("Workbook worksheet exceeds 50,030 rows, 128 columns or 2 million cells.");
      const cells = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "", blankrows: false });
      if (cells.some((row) => row.some((cell) => String(cell).length > 2000))) throw new Error("Workbook contains a cell over 2,000 characters.");
      return { sheetName, cells };
    })()`, context, { timeout: 10000 });
    parentPort.postMessage(parsed);
  } catch (error) { parentPort.postMessage({ error: error.message || "Workbook parser failed." }); }
} else if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
