import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep, basename } from "node:path";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { normalizeReferenceCells, reconcileReference, buildReference } from "./geography-reference.mjs";

const cells = [
  ["Official-like fixture layout; not an official publication"],
  ["10-digit PSGC", "Name", "Geographic Level", "City Class"],
  ["0100000000", "Region One", "Reg", ""],
  ["0102800000", "Province One", "Prov", ""],
  ["0102801000", "City One", "City", "CC"],
  ["0102801001", "New Barangay Name", "Bgy", ""],
  ["0102801002", "Unmapped Barangay", "Bgy", ""],
  ["Source note", "Do not parse this as a place", "", ""]
];
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function cleanup(path) { assert(path.startsWith(resolve(tmpdir()) + sep) && basename(path).startsWith("map-reference-")); await rm(path, { recursive: true, force: true }); }

test("reference parser requires exact identifiers, unique rows and existing encoded parents", () => {
  const rows = normalizeReferenceCells(cells);
  assert.equal(rows.length, 5);
  assert.equal(rows.find((row) => row.level === "barangay").parentCode, "0102801000");
  assert.equal(rows.find((row) => row.level === "city").parentCode, "0102800000");
  const numericCode = structuredClone(cells); numericCode[2][0] = 100000000;
  assert.equal(normalizeReferenceCells(numericCode)[0].code, "0100000000", "a declared 10-digit column may restore an Excel leading zero");
  assert.throws(() => normalizeReferenceCells([...cells, cells[5]]), /repeated code/);
  const missingParent = cells.filter((row) => row[0] !== "0102801000");
  assert.throws(() => normalizeReferenceCells(missingParent), /No exact encoded parent/);
  const unsupported = structuredClone(cells); unsupported[5][2] = "New unknown level";
  assert.throws(() => normalizeReferenceCells(unsupported), /unsupported level/);
});

test("crosswalk reports only exact-code identities and never matches renamed/missing records by name", () => {
  const reference = normalizeReferenceCells(cells);
  const lookup = [
    { psgc_code: "0100000000", name: "Region One", level: "region", has_geometry: true },
    { psgc_code: "0102801001", name: "Old Barangay Name", level: "barangay", city_municipality_code: "0102801000", has_geometry: true },
    { psgc_code: "0102801003", name: "Unmapped Barangay", level: "barangay", city_municipality_code: "0102801000", has_geometry: true },
    { psgc_code: "NAMRIA_SAMPLE", name: "Source only", level: "city", has_geometry: true }
  ];
  const report = reconcileReference(reference, lookup);
  assert.equal(report.counts.exact_code_match, 1);
  assert.equal(report.counts.exact_code_needs_review, 1);
  assert.equal(report.counts.not_in_current_reference, 1);
  assert.equal(report.counts.source_identifier_only, 1);
  assert.equal(report.counts.no_historical_geometry, 3);
  assert.match(report.records.find((row) => row.historical_code === "0102801001").differences, /name/);
  assert.equal(report.records.find((row) => row.historical_code === "0102801003").current_code, "", "same name with a different identifier is not a crosswalk");
  assert.equal(report.records.find((row) => row.current_code === "0102801002").historical_code, "");
});

test("boundary reference status distinguishes source blockage from verified workbook counts", async () => {
  const nodes = new Map([["geographyReferenceStatus", { textContent: "" }], ["geographyReferenceDownloads", { hidden: false }]]);
  let payload = JSON.parse(await readFile("data/reference/status.json", "utf8"));
  const context = vm.createContext({ AbortSignal, document: { addEventListener() {}, getElementById(id) { return nodes.get(id); } }, fetch: async () => ({ ok: true, text: async () => JSON.stringify(payload) }) });
  vm.runInContext(await readFile("src/geography-reference.js", "utf8"), context);
  await context.loadGeographyReference();
  assert.equal(nodes.get("geographyReferenceDownloads").hidden, true);
  assert.match(nodes.get("geographyReferenceStatus").textContent, /No current hierarchy or crosswalk is bundled/);
  assert.doesNotMatch(nodes.get("geographyReferenceStatus").textContent, /42,010/, "advertised page totals must not masquerade as parsed counts");
  payload = { schemaVersion: 1, status: "ready", source: { edition: "2026-Q3", asOf: "2026-09-30", sha256: "a".repeat(64) }, totalRecords: 30004, referenceCounts: { region: 1, province: 1, city: 2, barangay: 30000 }, caveat: "Historical geometry remains unchanged." };
  await context.loadGeographyReference();
  assert.equal(nodes.get("geographyReferenceDownloads").hidden, false);
  assert.match(nodes.get("geographyReferenceStatus").textContent, /30,000 barangay/);
  payload.source.sha256 = null;
  await context.loadGeographyReference();
  assert.equal(nodes.get("geographyReferenceDownloads").hidden, true, "missing checksum must never expose ready reference downloads");
});

test("pinned workbook build is repeatable, publishes atomically, and refuses changed source bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "map-reference-"));
  try {
    const context = vm.createContext({ ArrayBuffer, Uint8Array });
    vm.runInContext(await readFile("assets/vendor/xlsx-0.20.3.min.js", "utf8"), context);
    context.fixtureCells = cells;
    const bytes = vm.runInContext(`(() => { const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(fixtureCells), "PSGC"); return XLSX.write(book, { type: "array", bookType: "xlsx", compression: true }); })()`, context);
    const input = join(root, "fixture.xlsx"), lookup = join(root, "lookup.json"), out = join(root, "output");
    await writeFile(input, new Uint8Array(bytes));
    await writeFile(lookup, JSON.stringify([{ psgc_code: "0100000000", name: "Region One", level: "region", has_geometry: true }]));
    const options = { input, lookup, out, sha256: sha256(new Uint8Array(bytes)), fixture: true };
    await assert.rejects(buildReference({ ...options, sha256: "0".repeat(64) }), /SHA256 mismatch/);
    const result = await buildReference(options);
    assert.equal(result.totalRecords, 5);
    assert.equal(result.status, "fixture", "small fixture outputs must never claim an official reference is ready");
    assert.equal(result.referenceCounts.barangay, 2);
    await assert.rejects(buildReference({ ...options, fixture: false }), /complete Philippine hierarchy/);
    const first = await readFile(join(out, "status.json"));
    await buildReference(options);
    assert.deepEqual(await readFile(join(out, "status.json")), first, "identical pinned inputs must produce identical status bytes");
    const csv = await readFile(join(out, "reconciliation.csv"), "utf8");
    assert.match(csv, /exact_code_match/);
    await writeFile(input, "changed untrusted bytes");
    await assert.rejects(buildReference(options), /SHA256 mismatch/);
    assert.deepEqual(await readFile(join(out, "status.json")), first, "failed builds must leave previous reference artifacts intact");
    assert.equal(JSON.parse(await readFile(lookup, "utf8"))[0].name, "Region One", "build must not mutate historical geometry lookup");
  } finally { await cleanup(root); }
});
