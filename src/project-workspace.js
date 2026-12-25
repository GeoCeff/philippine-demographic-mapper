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
    const currentHasValues = current.builtInData || current.importedRows.length || Object.values(current.placeOverrides).some((item) => Object.hasOwn(item, "value"));
    if (currentHasValues && (current.metricUnit !== incoming.metricUnit || current.metricPeriod !== incoming.metricPeriod || current.metricSource !== incoming.metricSource || current.statisticLabel !== incoming.statisticLabel || (current.builtInData || "") !== (incoming.builtInData || "") || (current.rate || "none") !== (incoming.rate || "none") || JSON.stringify(current.comparison) !== JSON.stringify(incoming.comparison))) {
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
      for (const key of ["statisticLabel", "metricUnit", "metricPeriod", "metricSource", "comparison", "importProvenance", "builtInData", "rate"]) if (incoming[key] !== undefined) merged[key] = JSON.parse(JSON.stringify(incoming[key]));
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
  const candidate = readProjectPayload(payload)?.settings;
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

// ---------- My maps: named copies kept in this browser, each under its own "map:" key ----------
const LOCAL_MAP_NAME_LIMIT = 160, LOCAL_MAP_COLOR_LIMIT = 8;
const SAVE_FILE_HINT = "Use File → Save project file to download a copy instead.";
const localLibrary = { entries: [], loaded: false, error: "", query: "", sort: "newest", confirming: "", fresh: "", busy: false, work: Promise.resolve() };

const countOf = (number, one, many = `${one}s`) => `${number.toLocaleString("en-US")} ${number === 1 ? one : many}`;
const localMapName = (name) => (typeof name === "string" && name.trim().slice(0, LOCAL_MAP_NAME_LIMIT)) || "Untitled map";
const localMapSearchText = (text) => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

// The random part keeps two maps saved in the same millisecond, or from two tabs, apart. The time only helps when reading the store.
function newLocalMapKey() {
  return `map:${Date.now()}-${Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, "0")).join("")}`;
}

async function saveLocalMap(payload, name) {
  const key = newLocalMapKey();
  await recoveryStore("put", { name: localMapName(name), updatedAt: new Date().toISOString(), payload }, key);
  return key;
}

function localMapCopyName(name, names) {
  const taken = new Set(names.map(localMapSearchText)), base = localMapName(name).replace(/ \(copy(?: \d+)?\)$/, "");
  for (let number = 1; ; number++) {
    const suffix = number === 1 ? " (copy)" : ` (copy ${number})`, candidate = base.slice(0, LOCAL_MAP_NAME_LIMIT - suffix.length).trimEnd() + suffix;
    if (!taken.has(localMapSearchText(candidate))) return candidate;
  }
}

// A damaged entry must never stop the other maps from being listed.
function readLocalMapPayload(payload) {
  try { return readProjectPayload(payload); } catch { return null; }
}

// Everything on a card comes from the saved settings themselves.
function summarizeLocalMap(settings) {
  const { scopeId, boundarySource, placeCategories } = settings, level = LEVELS.find((item) => item.id === settings.level)?.label || "";
  if (settings.mapMode === "categories") {
    const used = new Set(Object.values(placeCategories)), groups = settings.categoryGroups.filter((group) => used.has(group.id));
    return { scopeId, boundarySource, level, mode: "Categories", colors: groups.slice(0, LOCAL_MAP_COLOR_LIMIT).map((group) => group.color),
      detail: groups.length ? `${countOf(groups.length, "category", "categories")} · ${countOf(Object.keys(placeCategories).length, "place")} assigned` : "No places assigned yet" };
  }
  const rows = settings.importedRows.length, edits = Object.values(settings.placeOverrides).filter((item) => item.value).length, { comparison } = settings;
  const colors = settings.customColors.length ? [...settings.customColors] : [...PALETTES[settings.palette].colors];
  if (settings.reverseColors) colors.reverse();
  return { scopeId, boundarySource, level, mode: "Statistics",
    colors: settings.classification === "highlight" ? [settings.customColors.length ? colors[0] : settings.highlightColor] : colors.slice(0, LOCAL_MAP_COLOR_LIMIT),
    detail: !settings.builtInData && !rows && !edits ? "No statistics added yet" : [
      settings.statisticLabel.trim() || "Unnamed statistic",
      comparison.enabled ? `${comparison.baselinePeriod || comparison.baselineColumn} to ${comparison.currentPeriod || comparison.currentColumn}` : settings.metricPeriod,
      { per1000: "per 1,000 people", perKm2: "per square kilometer" }[settings.rate],
      rows ? countOf(rows, "imported row") : "", edits ? countOf(edits, "manual value") : ""
    ].filter(Boolean).join(" · ") };
}

function describeLocalMap(key, value, known) {
  const record = value && typeof value === "object" && !Array.isArray(value) ? value : null;
  const time = typeof record?.updatedAt === "string" ? Date.parse(record.updatedAt) : NaN, savedAt = Number.isFinite(time) ? time : null;
  const entry = { key, name: localMapName(record?.name), savedAt, editable: Boolean(record), downloadable: Boolean(record?.payload) && typeof record.payload === "object" };
  // The payload under a key never changes, so a large map is checked once and not after every action.
  if (known && savedAt !== null && known.savedAt === savedAt) return { ...entry, summary: known.summary };
  const loaded = readLocalMapPayload(record?.payload);
  return { ...entry, summary: loaded ? summarizeLocalMap(loaded.settings) : null };
}

function localMapArea({ scopeId, boundarySource }) {
  if (scopeId === "PH") return "Philippines";
  const scopes = boundarySource === "fixture" ? SCOPES : typeof generatedScopes === "undefined" ? [] : generatedScopes;
  const found = scopes.find((scope) => scope.id === scopeId);
  if (found) return found.name;
  if (scopeId.startsWith("MIX-")) {
    const group = typeof groupName === "function" && groupName(scopeId), codes = scopeId.slice(4).split(".");
    if (group) return group;
    const names = codes.map((code) => scopes.find((scope) => scope.code === code)?.name).filter(Boolean).map((name, index) => typeof shortPlaceName === "function" ? shortPlaceName(name, `${codes[index].slice(0, 2)}00000000`) : name);
    return names.length !== codes.length ? countOf(codes.length, "combined area") : names.length < 3 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  }
  // Without the boundary list there is no name to show, so the code is shown as it was saved.
  const [kind, code] = scopeId.split("-");
  return `${{ REG: "Region", PROV: "Province", CITY: "City or town" }[kind]} ${code}`;
}

function visibleLocalMaps({ entries, query, sort } = localLibrary) {
  const words = localMapSearchText(query).split(/\s+/).filter(Boolean), direction = sort === "oldest" ? 1 : -1;
  return entries.filter((entry) => { const name = localMapSearchText(entry.name); return words.every((word) => name.includes(word)); }).sort((a, b) => {
    const byName = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    // Maps without a readable save time go last in both directions.
    const byTime = a.savedAt === b.savedAt ? 0 : a.savedAt === null ? 1 : b.savedAt === null ? -1 : (a.savedAt - b.savedAt) * direction;
    return sort === "name" ? byName || byTime : byTime || byName;
  });
}

const LOCAL_MAP_ACTIONS = { open: "Open", duplicate: "Duplicate", download: "Download JSON", delete: "Delete" };
const localMapActionLabel = (action, name) => `${LOCAL_MAP_ACTIONS[action]}: ${name}`;

function localMapCard(entry) {
  const { key, name, savedAt, summary, editable, downloadable } = entry, confirming = localLibrary.confirming === key;
  const enabled = { open: summary, duplicate: summary, download: downloadable, delete: true };
  const facts = summary
    ? `<p class="local-map-facts"><span class="local-map-mode">${summary.mode}</span><span>${escapeHtml([localMapArea(summary), summary.level].filter(Boolean).join(" / "))}</span>${summary.boundarySource === "fixture" ? "<span>Sample shapes</span>" : ""}</p><p class="local-map-detail">${escapeHtml(summary.detail)}</p>`
    : `<p class="local-map-problem">This version of the app cannot read this saved map.${downloadable ? " Download its JSON before deleting it if you may need it." : ""}</p>`;
  const saved = savedAt === null ? "Save time unknown" : `Last saved <time datetime="${new Date(savedAt).toISOString()}">${escapeHtml(new Date(savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }))}</time>`;
  const actions = confirming
    ? `<div class="local-map-actions is-confirming" role="group" aria-label="${escapeAttr(`Delete “${name}” for good? This cannot be undone.`)}"><p>Delete this map for good? This cannot be undone.</p><button type="button" class="danger-button" data-map-action="confirm-delete">Delete for good</button><button type="button" data-map-action="keep">Keep map</button></div>`
    : `<div class="local-map-actions">${Object.entries(LOCAL_MAP_ACTIONS).map(([action, label]) => `<button type="button" class="local-map-${action}" data-map-action="${action}" aria-label="${escapeAttr(localMapActionLabel(action, name))}"${enabled[action] ? "" : " disabled"}>${label}</button>`).join("")}</div>`;
  return `<li class="local-map-card${localLibrary.fresh === key ? " is-new" : ""}${confirming ? " is-confirming" : ""}" data-map-key="${escapeAttr(key)}">
    <span class="local-map-colors" aria-hidden="true">${(summary?.colors || []).map((color) => `<i style="background:${escapeAttr(color)}"></i>`).join("")}</span>
    <div class="local-map-about"><input class="local-map-name" type="text" maxlength="${LOCAL_MAP_NAME_LIMIT}" autocomplete="off" aria-label="Map name" title="Rename this map" value="${escapeAttr(name)}"${editable ? "" : " disabled"}>${facts}<p class="local-map-saved">${saved}</p></div>
    ${actions}
  </li>`;
}

function localMapsMessage(kind) {
  if (kind === "loading") return "<p>Loading saved maps…</p>";
  if (kind === "error") return `<h3>Your saved maps could not be loaded</h3><p>${escapeHtml(localLibrary.error)} The map you have open is not affected. ${SAVE_FILE_HINT}</p><button type="button" data-library-action="retry">Try again</button>`;
  if (kind === "empty") return "<h3>No maps saved here yet</h3><p>Choose “Save this map here” to keep a copy of the map you have open. You can save as many versions as you like.</p>";
  return `<h3>No matching maps</h3><p>No saved map has “${escapeHtml(localLibrary.query.trim())}” in its name.</p><button type="button" data-library-action="clear-search">Clear search</button>`;
}

function renderLocalMaps() {
  const { entries, error, loaded, query } = localLibrary, shown = visibleLocalMaps(), total = countOf(entries.length, "saved map");
  const kind = error ? "error" : entries.length ? (shown.length ? "" : "no-results") : loaded ? "empty" : "loading";
  const count = kind === "error" || kind === "loading" ? "" : query.trim() ? `${shown.length.toLocaleString("en-US")} of ${total}` : total;
  if (el.localMapsCount.textContent !== count) el.localMapsCount.textContent = count;
  el.localMapsTools.hidden = !entries.length;
  el.saveLocalMapButton.disabled = Boolean(error);
  el.localMapsList.hidden = !shown.length;
  el.localMapsList.innerHTML = shown.map(localMapCard).join("");
  el.localMapsMessage.hidden = !kind;
  el.localMapsMessage.dataset.kind = kind;
  el.localMapsMessage.innerHTML = kind ? localMapsMessage(kind) : "";
  localLibrary.fresh = "";
}

function setLocalMapsStatus(message, failed = false) {
  el.localMapsStatus.textContent = message;
  el.localMapsStatus.dataset.failed = String(failed);
}

function localMapFailure(error) {
  if (error?.name === "QuotaExceededError") return "This browser has no storage space left for this site.";
  const reason = String(error?.message || "The browser did not allow it").trim();
  return /[.!?]$/.test(reason) ? reason : `${reason}.`;
}

async function refreshLocalMaps(fresh = "") {
  try {
    const known = new Map(localLibrary.entries.map((entry) => [entry.key, entry]));
    localLibrary.entries = (await recoveryStore("list")).map(({ key, value }) => describeLocalMap(key, value, known.get(key)));
    localLibrary.error = "";
  } catch (error) { localLibrary.entries = []; localLibrary.error = localMapFailure(error); }
  localLibrary.loaded = true; localLibrary.fresh = fresh;
  // A map that was just added must be visible, even when a search was narrowing the list.
  if (fresh && !visibleLocalMaps().some((entry) => entry.key === fresh)) clearLocalMapSearch();
  renderLocalMaps();
}

function clearLocalMapSearch() { localLibrary.query = ""; el.localMapsSearch.value = ""; }

// One change at a time, so a rename that is still being written cannot be missed by the next action.
function queueLocalMapWork(task) {
  const run = localLibrary.work.then(task);
  localLibrary.work = run.catch(() => {});
  return run;
}

function localMapCardNode(key) { return [...el.localMapsList.querySelectorAll("[data-map-key]")].find((card) => card.dataset.mapKey === key); }

function focusLocalMap(key, action) {
  const card = key && localMapCardNode(key), button = card?.querySelector(`[data-map-action="${action}"]`);
  const target = card ? (button && !button.disabled ? button : card.querySelector('[data-map-action="delete"]')) : localLibrary.entries.length ? el.localMapsSearch : el.saveLocalMapButton.disabled ? el.closeLocalMapsButton : el.saveLocalMapButton;
  target?.focus({ preventScroll: action === "duplicate" });
}

async function fetchLocalMap(key) {
  const saved = await recoveryStore("get", undefined, key);
  if (saved) return saved;
  await refreshLocalMaps();
  setLocalMapsStatus("That map is no longer saved in this browser. It may have been deleted in another tab.", true);
  focusLocalMap();
  return null;
}

const localMapTasks = {
  async open(key) {
    const saved = await fetchLocalMap(key);
    if (!saved) return;
    const loaded = readLocalMapPayload(saved.payload);
    if (!loaded) { setLocalMapsStatus("This saved map cannot be read. Your open map did not change.", true); return; }
    // The library stays open behind the question, so Cancel returns to the same card.
    if (!await confirmDataReplacement({ project: true })) { setLocalMapsStatus("Your open map did not change."); return; }
    openProjectSettings(loaded);
    el.localMapsDialog.close();
    onProjectLoaded(saved.payload, loaded);
  },
  async duplicate(key) {
    const saved = await fetchLocalMap(key);
    if (!saved) return;
    if (!readLocalMapPayload(saved.payload)) { setLocalMapsStatus("This saved map cannot be read, so it was not copied.", true); return; }
    const name = localMapCopyName(saved.name, localLibrary.entries.map((entry) => entry.name)), copy = await saveLocalMap(saved.payload, name);
    await refreshLocalMaps(copy);
    setLocalMapsStatus(`Saved a separate copy named “${name}”. Your open map did not change.`);
    focusLocalMap(key, "duplicate");
    localMapCardNode(copy)?.scrollIntoView({ block: "nearest" });
  },
  async download(key) {
    const saved = await fetchLocalMap(key);
    if (!saved) return;
    const file = `${slugify(localMapName(saved.name)) || "saved-map"}.json`;
    downloadBlob(new Blob([JSON.stringify(saved.payload, null, 2)], { type: "application/json" }), file);
    setLocalMapsStatus(`Download requested: ${file}. Your open map did not change.`);
  },
  async "confirm-delete"(key) {
    const shown = visibleLocalMaps(), index = shown.findIndex((entry) => entry.key === key), next = shown[index + 1] || shown[index - 1];
    await recoveryStore("delete", undefined, key);
    localLibrary.confirming = "";
    await refreshLocalMaps();
    setLocalMapsStatus(`Deleted “${shown[index]?.name || "Untitled map"}”.`);
    focusLocalMap(next?.key, "open");
  }
};
const LOCAL_MAP_FAILURES = { open: "Could not open this map.", duplicate: "Could not duplicate this map.", download: "Could not download this map.", "confirm-delete": "Could not delete this map." };

async function runLocalMapWork(task, failure) {
  if (localLibrary.busy) return;
  localLibrary.busy = true;
  try { await queueLocalMapWork(task); }
  catch (error) { setLocalMapsStatus(`${failure} ${localMapFailure(error)}`, true); }
  finally { localLibrary.busy = false; }
}

function confirmLocalMapDelete(key) {
  const previous = localLibrary.confirming;
  localLibrary.confirming = key;
  renderLocalMaps();
  focusLocalMap(key || previous, key ? "keep" : "delete");
}

// The card is updated in place: replacing it here would swallow a click on a button that ended the edit.
function showLocalMapName(key, name, reset = false) {
  const entry = localLibrary.entries.find((item) => item.key === key), card = localMapCardNode(key);
  if (entry) entry.name = name;
  if (!card) return;
  const input = card.querySelector(".local-map-name");
  if (reset || document.activeElement !== input) input.value = name;
  for (const action of Object.keys(LOCAL_MAP_ACTIONS)) card.querySelector(`[data-map-action="${action}"]`)?.setAttribute("aria-label", localMapActionLabel(action, name));
}

async function renameLocalMap(input) {
  const key = input.closest("[data-map-key]")?.dataset.mapKey, entry = localLibrary.entries.find((item) => item.key === key);
  if (!entry) return;
  const before = entry.name, name = input.value.trim().slice(0, LOCAL_MAP_NAME_LIMIT);
  if (!name || name === before) { input.value = before; if (!name) setLocalMapsStatus(`A map needs a name. “${before}” was kept.`, true); return; }
  // Set first, so the change event that follows Enter sees nothing left to save.
  entry.name = name;
  try {
    await queueLocalMapWork(async () => {
      const saved = await fetchLocalMap(key);
      if (!saved) return;
      await recoveryStore("put", { ...saved, name }, key);
      showLocalMapName(key, name);
      setLocalMapsStatus(`Renamed to “${name}”.`);
    });
  } catch (error) { showLocalMapName(key, before, true); setLocalMapsStatus(`Could not rename “${before}”. ${localMapFailure(error)}`, true); }
}

function openLocalMaps() {
  if (localLibrary.error) Object.assign(localLibrary, { error: "", loaded: false });
  localLibrary.confirming = "";
  clearLocalMapSearch(); setLocalMapsStatus(""); renderLocalMaps();
  el.localMapsDialog.showModal();
  return queueLocalMapWork(() => refreshLocalMaps());
}

function bindLocalMaps() {
  for (const id of ["localMapsButton", "localMapsDialog", "localMapsTools", "localMapsSearch", "localMapsSort", "localMapsCount", "localMapsList", "localMapsMessage", "localMapsStatus", "saveLocalMapButton", "closeLocalMapsButton"]) el[id] = document.getElementById(id);
  el.localMapsButton.addEventListener("click", openLocalMaps);
  el.closeLocalMapsButton.addEventListener("click", () => el.localMapsDialog.close());
  // The File menu item that opened the library is hidden again by now, so focus goes to the File button.
  el.localMapsDialog.addEventListener("close", () => { if (!document.activeElement || document.activeElement === document.body) document.getElementById("fileMenuButton")?.focus(); });
  el.saveLocalMapButton.addEventListener("click", () => {
    const payload = projectPayload(), name = localMapName(state.projectName);
    return runLocalMapWork(async () => {
      const key = await saveLocalMap(payload, name);
      await refreshLocalMaps(key);
      setLocalMapsStatus(`Saved “${name}” in this browser.`);
      localMapCardNode(key)?.scrollIntoView({ block: "nearest" });
    }, `Could not save here. ${SAVE_FILE_HINT}`);
  });
  el.localMapsSearch.addEventListener("input", () => { localLibrary.query = el.localMapsSearch.value; localLibrary.confirming = ""; renderLocalMaps(); });
  el.localMapsSort.addEventListener("change", () => { localLibrary.sort = el.localMapsSort.value; renderLocalMaps(); });
  el.localMapsMessage.addEventListener("click", async (event) => {
    const action = event.target.closest("[data-library-action]")?.dataset.libraryAction;
    if (action === "clear-search") { clearLocalMapSearch(); renderLocalMaps(); el.localMapsSearch.focus(); }
    if (action !== "retry") return;
    await queueLocalMapWork(() => refreshLocalMaps());
    if (localLibrary.error) { setLocalMapsStatus("Your saved maps still could not be loaded.", true); el.localMapsMessage.querySelector("[data-library-action]")?.focus(); }
    else { setLocalMapsStatus("Saved maps loaded."); focusLocalMap(); }
  });
  el.localMapsList.addEventListener("change", (event) => event.target.closest(".local-map-name") && renameLocalMap(event.target));
  el.localMapsList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-map-action]"), key = button?.closest("[data-map-key]").dataset.mapKey, action = button?.dataset.mapAction;
    if (!button || button.disabled || localLibrary.busy) return;
    if (action === "delete" || action === "keep") { confirmLocalMapDelete(action === "delete" ? key : ""); return; }
    // The second half of a double-click on Delete must not also confirm it.
    if (action === "confirm-delete" && (event.detail > 1 || localLibrary.confirming !== key)) return;
    return runLocalMapWork(() => localMapTasks[action](key), LOCAL_MAP_FAILURES[action]);
  });
  el.localMapsDialog.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const input = event.target.closest?.(".local-map-name");
    if (event.key === "Enter" && input) { event.preventDefault(); return renameLocalMap(input); }
    if (event.key !== "Escape") return;
    // Escape first undoes the step in progress; pressed again, it closes the library.
    const entry = input && localLibrary.entries.find((item) => item.key === input.closest("[data-map-key]").dataset.mapKey);
    if (entry && input.value !== entry.name) { event.preventDefault(); input.value = entry.name; setLocalMapsStatus("Name not changed."); }
    else if (localLibrary.confirming) { event.preventDefault(); confirmLocalMapDelete(""); }
    else if (event.target === el.localMapsSearch && el.localMapsSearch.value) { event.preventDefault(); clearLocalMapSearch(); renderLocalMaps(); }
  });
}

function bindProjectWorkspaceEvents() {
  bindLocalMaps();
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
      el.projectDropStatus.textContent = "Project content merged. Undo restores the previous map. File → Save project file downloads the result.";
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
