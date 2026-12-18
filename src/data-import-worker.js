"use strict";

importScripts("csv.js");

async function checkXlsxArchive(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 22 || view.getUint32(0, true) !== 0x04034b50) throw new Error("Choose a standard .xlsx workbook, or export the sheet as CSV.");
  let end = -1;
  for (let offset = view.byteLength - 22; offset >= Math.max(0, view.byteLength - 65557); offset--) {
    if (view.getUint32(offset, true) === 0x06054b50 && offset + 22 + view.getUint16(offset + 20, true) === view.byteLength) { end = offset; break; }
  }
  if (end < 0 || view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw new Error("This workbook archive is unsupported or incomplete.");
  const entries = view.getUint16(end + 10, true), size = view.getUint32(end + 12, true);
  let offset = view.getUint32(end + 16, true), total = 0;
  if (entries > 4096 || entries === 65535 || size > buffer.byteLength || offset + size > end) throw new Error("This workbook has too many archive entries. Export the needed sheet as CSV.");
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) throw new Error("The workbook archive directory is invalid.");
    const expanded = view.getUint32(offset + 24, true);
    const compressed = view.getUint32(offset + 20, true), method = view.getUint16(offset + 10, true), local = view.getUint32(offset + 42, true);
    total += expanded;
    if (expanded > 100_000_000 || total > 150_000_000) throw new Error("Expanded workbook data exceeds 150 MB. Export the needed sheet as CSV.");
    if (view.getUint16(offset + 8, true) & 1 || ![0, 8].includes(method) || local + 30 > end || view.getUint32(local, true) !== 0x04034b50) throw new Error("Encrypted or unsupported workbook archive entries cannot be imported.");
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + compressed > end) throw new Error("A workbook archive entry is incomplete.");
    // ponytail: stream each ZIP member once to enforce actual expansion limits before the XLSX parser allocates it.
    if (method === 0) { if (compressed !== expanded) throw new Error("Workbook archive size metadata is inconsistent."); }
    else {
      const reader = new Blob([buffer.slice(start, start + compressed)]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      let actual = 0;
      try {
        for (;;) { const chunk = await reader.read(); if (chunk.done) break; actual += chunk.value.byteLength; if (actual > expanded) { await reader.cancel(); throw new Error("Workbook contents exceed the declared archive size."); } }
      } finally { reader.releaseLock(); }
      if (actual !== expanded) throw new Error("Workbook archive size metadata is inconsistent.");
    }
    offset += 46 + view.getUint16(offset + 28, true) + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
}

function tableFromCells(cells) {
  const columns = (cells.shift() || []).map((value) => String(value ?? "").trim());
  if (!columns.length || columns.length > 128 || columns.some((column) => !column || column.length > 240)) throw new Error("Use 1–128 nonblank column names, each at most 240 characters.");
  if (new Set(columns.map((column) => column.toLowerCase())).size !== columns.length) throw new Error("Column names must be unique.");
  const rows = cells.filter((row) => row.some((value) => String(value ?? "").trim())).map((row) => Object.fromEntries(columns.map((column, index) => [column, String(row[index] ?? "").trim()])));
  if (!rows.length || rows.length > 50000 || rows.length * columns.length > 1_000_000) throw new Error("Use 1–50,000 data rows and at most 1,000,000 cells per import.");
  if (rows.some((row) => Object.values(row).some((value) => value.length > 2000))) throw new Error("A cell exceeds 2,000 characters. Shorten long notes before importing.");
  return { columns, rows };
}

self.onmessage = async (event) => {
  try {
    const { buffer, fileName, sheetName } = event.data;
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > 25_000_000) throw new Error("Import files must be at most 25 MB.");
    let parsed;
    if (/\.xlsx$/i.test(fileName)) {
      await checkXlsxArchive(buffer);
      importScripts("../assets/vendor/xlsx-0.20.3.min.js");
      const sheets = XLSX.read(buffer, { type: "array", bookSheets: true }).SheetNames;
      if (!sheets.length || sheets.length > 128) throw new Error("Use a workbook with 1–128 sheets.");
      const selected = sheetName || sheets[0];
      if (!sheets.includes(selected)) throw new Error("The selected worksheet no longer exists.");
      const workbook = XLSX.read(buffer, { type: "array", sheets: [selected], sheetRows: 50002, cellFormula: false, cellHTML: false, cellText: true, dense: true });
      const sheet = workbook.Sheets[selected], range = XLSX.utils.decode_range(sheet["!fullref"] || sheet["!ref"] || "A1");
      if (range.e.r >= 50001 || range.e.c >= 128 || (range.e.r + 1) * (range.e.c + 1) > 1_000_128) throw new Error("This sheet exceeds 50,000 rows, 128 columns or 1,000,000 cells. Export a smaller range as CSV.");
      parsed = { ...tableFromCells(XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "", blankrows: false })), sheets, sheetName: selected };
    } else if (/\.csv$/i.test(fileName)) {
      const csv = parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^\uFEFF/, ""));
      parsed = tableFromCells([csv.columns, ...csv.rows.map((row) => csv.columns.map((column) => row[column]))]);
    } else throw new Error("Choose a .csv or .xlsx file.");
    self.postMessage({ parsed });
  } catch (error) { self.postMessage({ error: error.message || "Could not read this file." }); }
};
