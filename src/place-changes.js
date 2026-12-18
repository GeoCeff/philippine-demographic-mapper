"use strict";

// PSA code changes between the app's 2023-10-24 and 2026-09-30 place lists.
// tools/build-places.mjs checks this table against every PSA quarterly change record.
const PLACE_LIST_DATE = "2026-09-30";
const PLACE_CHANGES = {
  // Whole provinces and cities that moved region: the first five digits change, the rest stay.
  prefixes: { "06045": "18045", "06302": "18302", "07046": "18046", "07061": "18061", "19066": "09066" },
  moved: { "0908311008": "0908304019", "1999908003": "1999904007", "1999907007": "1999908009", "1999906008": "1999908010" },
  split: { "1380100176": "Barangay 176 (Caloocan) is now six barangays, 176-A to 176-F" },
  merged: { "0401007038": "San Rafael (Calaca) is now part of Dacanlao" },
  resized: { "0600000000": "Region VI no longer includes Negros Occidental and Bacolod", "0700000000": "Region VII no longer includes Negros Oriental and Siquijor",
    "0900000000": "Region IX now includes Sulu", "1900000000": "BARMM no longer includes Sulu",
    "0401007019": "Dacanlao (Calaca) now includes San Rafael", "1206317004": "Cebuano (Tupi) gave land to the new barangay Juan-Loreto Tamayo",
    "1206317009": "Linan (Tupi) gave land to the new barangay Juan-Loreto Tamayo", "1206317011": "Miasong (Tupi) gave land to the new barangay Juan-Loreto Tamayo",
    "1606801010": "Javier (Barobo) gave land to the new barangay Guinhalinan", "1903617040": "Dulay (Marawi) gave land to the new barangay Sultan Corobong",
    "1903617052": "Kilala (Marawi) gave land to the new barangay Sultan Panoroganan", "1903617099": "Patani (Marawi) gave land to the new barangay Angoyao" }
};

function currentPlaceCode(code) {
  if (!/^\d{10}$/.test(code)) return code;
  const prefix = PLACE_CHANGES.prefixes[code.slice(0, 5)];
  return prefix ? prefix + code.slice(5) : PLACE_CHANGES.moved[code] || code;
}

// Excel drops the leading zero of Regions I to IX; province numbers are unique, so restoring it is unambiguous.
function resolveImportedCode(value, isCurrent) {
  const raw = String(value ?? "").trim();
  if (isCurrent(raw)) return { code: raw, note: "" };
  const padded = /^\d{9}$/.test(raw) ? `0${raw}` : raw, code = currentPlaceCode(padded);
  return { code, note: code !== padded ? `Older code updated from ${padded}` : padded !== raw ? "Leading zero restored" : "" };
}

// Takes validated settings saved with the 2023 places; returns updated settings and what changed.
function upgradeProjectPlaces(settings, drafts = []) {
  const next = JSON.parse(JSON.stringify(settings)), updated = new Set(), review = new Set();
  // Keep the colors a map was saved with: the default palette's lightest steps were darkened later.
  if (next.palette === "density") next.palette = "densityOriginal";
  if (next.boundarySource !== "generated") return { settings: next, drafts, updated: 0, review: [] };
  const translate = (code) => {
    for (const kind of ["split", "merged"]) if (PLACE_CHANGES[kind][code]) review.add(`${PLACE_CHANGES[kind][code]}. Its saved entry is kept but no longer matches one place.`);
    const current = currentPlaceCode(code);
    if (current !== code) updated.add(code);
    return current;
  };
  const translateKeys = (entries) => {
    const result = {};
    for (const [code, value] of Object.entries(entries)) { const current = translate(code); if (current === code || !Object.hasOwn(entries, current)) result[current] = value; }
    return result;
  };
  next.placeCategories = translateKeys(next.placeCategories);
  next.placeOverrides = translateKeys(next.placeOverrides);
  next.hiddenCodes = [...new Set(next.hiddenCodes.map(translate))];
  if (next.isolatedCodes) next.isolatedCodes = [...new Set(next.isolatedCodes.map(translate))];
  if (next.insetCode) next.insetCode = translate(next.insetCode);
  next.scopeId = next.scopeId.replace(/\d{10}/g, (code) => translate(code));
  for (const row of next.importedRows) if (row[next.keyColumn]) row[next.keyColumn] = translate(row[next.keyColumn].trim());
  const regions = new Set([...next.importedRows.map((row) => row[next.keyColumn]), ...Object.keys(next.placeOverrides), ...Object.keys(next.placeCategories)]);
  for (const [code, reason] of Object.entries(PLACE_CHANGES.resized)) if (regions.has(code)) review.add(`${reason}. Check that its value describes the new area.`);
  if (next.scopeId.startsWith("REG-") && PLACE_CHANGES.resized[next.scopeId.slice(4)]) review.add(`${PLACE_CHANGES.resized[next.scopeId.slice(4)]}, so this map shows a different area. Your numbers for places outside it are kept.`);
  next.camera = null;
  if (next.sourceNote === "Boundaries: PSA / NAMRIA, 2023 snapshot. Historical coverage gaps apply.") next.sourceNote = PROJECT_STATE_DEFAULTS.sourceNote;
  next.sourceNote = next.sourceNote.replace(" Boundaries remain their documented historical snapshot.", "").replace("PSA / NAMRIA boundaries: 2023-10-24.", `PSA / NAMRIA boundaries: ${PLACE_LIST_DATE}.`);
  if (next.layoutSubtitle === "Add your statistics by PSGC code") next.layoutSubtitle = "";
  return { settings: next, drafts: drafts.map(([code, draft]) => [currentPlaceCode(code), draft]), updated: updated.size, review: [...review] };
}
