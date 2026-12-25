"use strict";

function parseCsv(text) {
  const rows = [];
  let current = "";
  let row = [];
  let inQuotes = false;
  let closedQuote = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (char === "\"" && inQuotes && next === "\"") {
      current += "\"";
      index += 1;
    } else if (char === "\"") {
      if (inQuotes) { inQuotes = false; closedQuote = true; }
      else {
        if (current.trim() || closedQuote) throw new Error("CSV contains a quote inside an unquoted field.");
        current = "";
        inQuotes = true;
      }
    } else if (char === "," && !inQuotes) {
      row.push(current);
      current = "";
      closedQuote = false;
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(current);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      current = "";
      closedQuote = false;
    } else {
      if (closedQuote && char.trim()) throw new Error("CSV contains text after a closing quote.");
      current += char;
    }
  }
  if (inQuotes) throw new Error("CSV contains an unclosed quoted field.");
  row.push(current);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);

  const columns = (rows.shift() || []).map((cell) => cell.trim());
  if (columns.some((column) => !column)) throw new Error("CSV column names must not be blank.");
  if (new Set(columns.map((column) => column.toLowerCase())).size !== columns.length) throw new Error("CSV column names must be unique.");
  rows.forEach((cells, index) => {
    if (cells.length !== columns.length) throw new Error(`CSV data row ${index + 1} has ${cells.length} fields; expected ${columns.length}. Quote values containing commas.`);
  });
  return {
    columns,
    rows: rows.map((cells) =>
      Object.fromEntries(columns.map((column, index) => [column, (cells[index] || "").trim()]))
    )
  };
}

function chooseColumn(columns, candidates, fallback) {
  const lower = new Map(columns.map((column) => [column.toLowerCase(), column]));
  for (const candidate of candidates) {
    if (lower.has(candidate)) return lower.get(candidate);
  }
  return fallback;
}

function chooseNumericColumn(rows, columns, keyColumn = chooseColumn(columns, ["psgc_code", "psgc", "code"], columns[0])) {
  const candidates = columns.filter((column) => column !== keyColumn && !/^(?:psgc(?:_code)?|code|id|.*_(?:code|id))$/i.test(column));
  const preferred = chooseColumn(candidates, ["value", "count", "rate", "population", "households"], "");
  if (preferred) return preferred;
  return candidates.find((column) => rows.some((row) => Number.isFinite(parseValue(row[column]))));
}

function normalizeCode(value) {
  return String(value || "").trim().replace(/[^0-9A-Za-z_-]/g, "");
}

// Accepts a signed decimal, optionally with comma-grouped thousands, an exponent and a trailing % ("12%" is 12, not 0.12).
// Anything else is NaN, so text such as "1,2" or "0x10" is reported instead of becoming a different number.
function parseValue(value) {
  const match = /^([+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*%?$/.exec(String(value ?? "").trim());
  const number = match ? Number(match[1].replace(/,/g, "")) : NaN;
  return Number.isFinite(number) ? number : NaN;
}

function rowsToCsv(headers, rows, { spreadsheetSafe = false } = {}) {
  const escape = (value) => csvEscape(value, { spreadsheetSafe });
  return [
    headers.map(escape).join(","),
    ...rows.map((row) => headers.map((header) => escape(row[header])).join(","))
  ].join("\n");
}

function csvEscape(value, { spreadsheetSafe = false } = {}) {
  const text = spreadsheetSafe ? neutralizeSpreadsheetFormula(value) : String(value ?? "");
  if (!/[",\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, "\"\"")}"`;
}

function neutralizeSpreadsheetFormula(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const text = String(value ?? "");
  if (!text) return text;
  if (/^-(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text) && Number.isFinite(Number(text.replace(/,/g, "")))) return text;
  return /^(?:[\s\u0000-\u001F\u007F\uFEFF]*[=+\-@]|[\t\r\n])/.test(text) ? `'${text}` : text;
}
