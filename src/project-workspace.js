"use strict";

let mergeCandidate = null;

function mergeProjectStates(current, incoming, preference = "current", content = "categories") {
  const merged = JSON.parse(JSON.stringify(current)), preferIncoming = preference === "incoming";
  const remapped = new Map();
  for (const group of incoming.categoryGroups) {
    let match = merged.categoryGroups.find((item) => item.name === group.name && item.color === group.color && (item.pattern || "solid") === (group.pattern || "solid"));
    if (!match) {
      if (merged.categoryGroups.length >= 32) throw new Error("These maps need more than 32 combined categories. Remove unused groups before merging.");
      let number = 1;
      while (merged.categoryGroups.some((item) => item.id === `group-${number}`)) number++;
      match = { ...group, id: `group-${number}` }; merged.categoryGroups.push(match);
    }
    remapped.set(group.id, match.id);
  }
  for (const [code, id] of Object.entries(incoming.placeCategories)) {
    if (preferIncoming || !Object.hasOwn(merged.placeCategories, code)) merged.placeCategories[code] = remapped.get(id);
  }
  if (content === "all") {
    const currentHasValues = current.importedRows.length || Object.values(current.placeOverrides).some((item) => Object.hasOwn(item, "value"));
    if (currentHasValues && (current.metricUnit !== incoming.metricUnit || current.metricPeriod !== incoming.metricPeriod || current.metricSource !== incoming.metricSource || current.statisticLabel !== incoming.statisticLabel || JSON.stringify(current.comparison) !== JSON.stringify(incoming.comparison))) {
      throw new Error("Statistics have different names, units, periods, sources or comparisons. Merge categories only, or align the metric settings first.");
    }
    if (current.importedRows.length && incoming.importedRows.length && (current.keyColumn !== incoming.keyColumn || current.valueColumn !== incoming.valueColumn || current.labelColumn !== incoming.labelColumn || JSON.stringify([...current.columns].sort()) !== JSON.stringify([...incoming.columns].sort()))) {
      throw new Error("The statistic columns differ. Merge categories only, or use matching column names first.");
    }
    const uniqueRows = (settings) => {
      const codes = new Set();
      for (const row of settings.importedRows) {
        const code = normalizeCode(row[settings.keyColumn]);
        if (!/^(?:\d{10}|NAMRIA_[A-Za-z0-9_]+)$/.test(code) || codes.has(code)) throw new Error("Review unresolved or duplicate CSV identifiers before merging statistics.");
        codes.add(code);
      }
    };
    uniqueRows(current); uniqueRows(incoming);
    if (!current.importedRows.length && incoming.importedRows.length) {
      for (const key of ["columns", "keyColumn", "valueColumn", "labelColumn"]) merged[key] = JSON.parse(JSON.stringify(incoming[key]));
    }
    if (!currentHasValues) {
      for (const key of ["statisticLabel", "metricUnit", "metricPeriod", "metricSource", "comparison", "importProvenance"]) merged[key] = JSON.parse(JSON.stringify(incoming[key]));
    }
    const currentRows = new Map(merged.importedRows.map((row) => [normalizeCode(row[current.keyColumn]), row]));
    for (const row of incoming.importedRows) {
      const code = normalizeCode(row[incoming.keyColumn]);
      if (preferIncoming || !currentRows.has(code)) {
        currentRows.set(code, { ...row });
        if (preferIncoming && merged.placeOverrides[code]) {
          delete merged.placeOverrides[code].value;
          if (incoming.labelColumn) delete merged.placeOverrides[code].label;
          if (!Object.keys(merged.placeOverrides[code]).length) delete merged.placeOverrides[code];
        }
      }
    }
    merged.importedRows = [...currentRows.values()];
    const existingCodes = new Set(current.importedRows.map((row) => normalizeCode(row[current.keyColumn])));
    for (const [code, override] of Object.entries(incoming.placeOverrides)) {
      const entry = merged.placeOverrides[code] || {};
      for (const [key, value] of Object.entries(override)) {
        if (preferIncoming || !Object.hasOwn(entry, key) && !(existingCodes.has(code) && (key === "value" || key === "label" && current.labelColumn))) entry[key] = value;
      }
      if (Object.keys(entry).length) merged.placeOverrides[code] = entry;
    }
  }
  const validated = validateProjectState(merged);
  if (!validated) throw new Error("The merged project is invalid. Your current map has not changed.");
  return validated;
}

async function readProjectCandidate(file) {
  if (!file || file.size > 25_000_000) throw new Error("Choose a JSON project of 25 MB or less.");
  let payload;
  try { payload = JSON.parse(await file.text()); } catch { throw new Error("Project file is not valid JSON."); }
  const candidate = [undefined, 1, 2].includes(payload?.version) ? validateProjectState(payload?.state) : null;
  if (!candidate) throw new Error("The file does not contain supported, valid map settings.");
  return { payload, candidate };
}

function updateMergePreview() {
  if (!mergeCandidate) return;
  const current = projectPayload().state, incoming = mergeCandidate.candidate;
  const conflicts = Object.keys(incoming.placeCategories).filter((code) => Object.hasOwn(current.placeCategories, code)).length;
  const groupCount = incoming.categoryGroups.length, placeCount = Object.keys(incoming.placeCategories).length, rowCount = incoming.importedRows.length;
  el.mergeProjectSummary.textContent = `${groupCount} ${groupCount === 1 ? "group" : "groups"}, ${placeCount} assigned ${placeCount === 1 ? "place" : "places"}, ${rowCount} statistic ${rowCount === 1 ? "row" : "rows"}; ${conflicts} ${conflicts === 1 ? "place already has" : "places already have"} a category. Layout, camera and visibility stay as they are. Unassigned incoming places do not clear current assignments.`;
  try {
    mergeProjectStates(current, incoming, el.mergeConflictSelect.value, el.mergeContentSelect.value);
    el.mergeProjectError.textContent = ""; el.applyMergeProjectButton.disabled = false;
  } catch (error) { el.mergeProjectError.textContent = error.message; el.applyMergeProjectButton.disabled = true; }
}

function bindProjectWorkspaceEvents() {
  for (const id of ["mergeProjectButton", "mergeProjectInput", "mergeProjectDialog", "mergeProjectFileName", "mergeProjectSummary", "mergeProjectError", "mergeConflictSelect", "mergeContentSelect", "cancelMergeProjectButton", "applyMergeProjectButton", "projectDropStatus"]) el[id] = document.getElementById(id);
  el.mergeProjectButton.addEventListener("click", () => el.mergeProjectInput.click());
  el.mergeProjectInput.addEventListener("change", async () => {
    const file = el.mergeProjectInput.files[0];
    try {
      mergeCandidate = await readProjectCandidate(file);
      el.mergeProjectFileName.textContent = file.name;
      el.mergeConflictSelect.value = "current"; el.mergeContentSelect.value = "categories";
      updateMergePreview(); el.mergeProjectDialog.showModal();
    } catch (error) { el.projectDropStatus.textContent = error.message; }
    finally { el.mergeProjectInput.value = ""; }
  });
  for (const input of [el.mergeConflictSelect, el.mergeContentSelect]) input.addEventListener("change", updateMergePreview);
  el.cancelMergeProjectButton.addEventListener("click", () => { mergeCandidate = null; el.mergeProjectDialog.close(); });
  el.applyMergeProjectButton.addEventListener("click", async () => {
    if (!mergeCandidate) return;
    try {
      if (typeof flushProjectSession === "function") await flushProjectSession();
      const candidate = mergeProjectStates(projectPayload().state, mergeCandidate.candidate, el.mergeConflictSelect.value, el.mergeContentSelect.value);
      cancelMapGesture?.();
      Object.assign(state, candidate);
      if (typeof resetMapEditing === "function") resetMapEditing();
      setCategoryPaint(false); render();
      if (typeof queueProjectSession === "function") { queueProjectSession(); await flushProjectSession(); }
      el.mergeProjectDialog.close(); mergeCandidate = null;
      el.projectDropStatus.textContent = "Project content merged. Undo restores the previous map. Save downloads a combined project.";
    } catch (error) { el.mergeProjectError.textContent = error.message; }
  });
  document.addEventListener("dragover", (event) => {
    if ([...(event.dataTransfer?.types || [])].includes("Files")) event.preventDefault();
  });
  document.addEventListener("drop", async (event) => {
    const files = [...(event.dataTransfer?.files || [])];
    if (!files.length) return;
    event.preventDefault();
    if (document.querySelector("dialog[open]")) { el.projectDropStatus.textContent = "Finish or cancel the open dialog before dropping a file."; return; }
    if (files.length !== 1) { el.projectDropStatus.textContent = "Drop one CSV, XLSX or JSON file at a time."; return; }
    const file = files[0];
    try {
      if (/\.json$/i.test(file.name)) await loadProject({ target: { files: [file] } });
      else if (/\.(csv|xlsx)$/i.test(file.name) && typeof importDataFile === "function") await importDataFile(file);
      else throw new Error("Choose a CSV, XLSX or editable JSON project.");
    } catch (error) { el.projectDropStatus.textContent = error.message; }
  });
}
