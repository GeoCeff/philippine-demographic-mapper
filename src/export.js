"use strict";

const PROJECT_STATE_KEYS = [
  "mapMode", "categoryGroups", "placeCategories", "hiddenCodes", "isolatedCodes", "isolationLevel",
  "legendColumns", "showInset", "insetCode", "insetPosition", "comparison", "importProvenance",
  "view3d", "view3dTurn", "view3dTilt", "view3dHeight", "landShadow", "designItems", "page", "bubbleData", "mapFont", "points", "pointsLabel", "pointColor", "pointSize", "pointLabels", "builtInData", "rate", "symbol", "scopeId", "level", "boundarySource", "palette", "classification", "customThresholds", "bins",
  "borderColor", "borderWidth", "missingColor", "highlightColor", "backgroundColor", "transparent",
  "exportWidth", "exportHeight", "layoutTitle", "layoutSubtitle", "sourceNote", "showLayoutText", "projectName",
  "importedRows", "columns", "keyColumn", "valueColumn", "labelColumn", "labelMode", "labelSize",
  "showMapLegend", "statisticLabel", "placeOverrides", "metricUnit", "metricPeriod", "metricSource", "numberPrecision", "camera", ...Object.keys(MAP_STYLE_DEFAULTS)
];
const PROJECT_STATE_DEFAULTS = JSON.parse(JSON.stringify(Object.fromEntries(PROJECT_STATE_KEYS.map((key) => [key, state[key]]))));

function exportStatus(message) {
  if (el.exportStatus) el.exportStatus.textContent = message;
  else if (message && typeof alert === "function") alert(message);
}

function rasterMapBlob(serialized, { width = state.exportWidth, height = state.exportHeight, type = "image/png", transparent = state.transparent, background = state.backgroundColor } = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 5000 || height > 5000) return Promise.reject(new Error("Image dimensions must be between 1 and 5,000 pixels."));
  if (!["image/png", "image/jpeg"].includes(type)) return Promise.reject(new Error("Unsupported image format."));
  const blob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Your browser could not create an image canvas.");
        context.clearRect(0, 0, width, height);
        if (!transparent || type === "image/jpeg") { context.fillStyle = background; context.fillRect(0, 0, width, height); }
        context.drawImage(image, 0, 0, width, height);
        canvas.toBlob((result) => result && result.type === type ? resolve(result) : reject(new Error("Your browser could not encode this image. Try SVG or smaller dimensions.")), type, type === "image/jpeg" ? 0.95 : undefined);
      } catch (error) { reject(error); }
      finally { URL.revokeObjectURL(url); }
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("The map could not be rendered as an image. Try SVG.")); };
    image.src = url;
  });
}

async function exportRaster(type) {
  const name = slugify(state.projectName || "demographic-map"), extension = type === "image/jpeg" ? "jpg" : "png";
  try {
    exportStatus(`Preparing ${extension.toUpperCase()}…`);
    if (typeof basemapReady === "function") await basemapReady(); if (mapFontsMissing()) await ensureMapFonts();
    const blob = await rasterMapBlob(serializeMapSvg(), { type });
    downloadBlob(blob, `${name}.${extension}`);
    exportStatus(`${extension.toUpperCase()} download requested.`);
  } catch (error) { exportStatus(`Export failed: ${error.message}`); }
}

function exportPng() { return exportRaster("image/png"); }
function exportJpeg() { return exportRaster("image/jpeg"); }

async function downloadCurrentMap() {
  if (exportBusy()) return;
  singleExportInFlight = true;
  try {
    syncExportBusyState();
    const format = el.exportFormatSelect.value;
    if (format === "svg") return await exportSvg();
    if (format === "html") return await exportInteractive();
    return await (format === "jpeg" ? exportJpeg() : exportPng());
  } finally {
    singleExportInFlight = false;
    syncExportBusyState();
  }
}

function printMap() {
  let frame;
  try {
    document.getElementById("mapPrintFrame")?.remove();
    frame = document.createElement("div"); frame.id = "mapPrintFrame";
    const parsed = new DOMParser().parseFromString(serializeMapSvg(), "image/svg+xml");
    if (parsed.querySelector("parsererror")) throw new Error("The map could not be prepared for printing.");
    // This page already has the fonts.
    parsed.querySelector("style")?.remove();
    namespaceSvgReferences(parsed.documentElement, "print-map-");
    frame.appendChild(document.importNode(parsed.documentElement, true));
    document.body.appendChild(frame); document.body.classList.add("map-printing");
    const cleanup = () => { frame.remove(); document.body.classList.remove("map-printing"); };
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
    exportStatus("Print dialog opened. Choose Save as PDF for a PDF file.");
  } catch (error) {
    frame?.remove(); document.body.classList.remove("map-printing");
    exportStatus(`Print failed: ${error.message}`);
  }
}

function namespaceSvgReferences(svg, prefix) {
  const nodes = [svg, ...svg.querySelectorAll("*")], ids = new Map();
  for (const node of nodes) {
    const id = node.getAttribute("id");
    if (id) { ids.set(id, prefix + id); node.setAttribute("id", prefix + id); }
  }
  // The live map stays in the document during printing; cloned fragment URLs must reference their own definitions.
  for (const node of nodes) for (const attribute of [...node.attributes]) {
    const value = attribute.value.replace(/url\(\s*(['"]?)#([\w:.-]+)\1\s*\)/g, (match, quote, id) => ids.has(id) ? `url(#${ids.get(id)})` : match);
    node.setAttribute(attribute.name, (attribute.name === "href" || attribute.name === "xlink:href") && ids.has(value.slice(1)) && value.startsWith("#") ? `#${ids.get(value.slice(1))}` : value);
  }
}

// Names and describes a downloaded SVG using only the text drawn on it, never project state or imported rows.
// Call while the layout groups still carry data-layout-item.
function describeMapSvg(svg) {
  const groups = new Map([...svg.querySelectorAll("[data-layout-item]")].map((group) => [group.getAttribute("data-layout-item"), group]));
  const drawnText = (id) => [...(groups.get(id)?.querySelectorAll("text") || [])].map((node) => node.textContent).join(" ").trim();
  const legend = groups.get("legend"), entries = [];
  if (legend) {
    const texts = new Set(legend.querySelectorAll("text"));
    let wrapping = false;
    // A shape starts each legend row, so consecutive lines are one wrapped label. Centered bar values stand alone.
    for (const child of legend.children) {
      if (!texts.has(child)) { wrapping = false; continue; }
      if (wrapping) entries[entries.length - 1] += ` ${child.textContent}`;
      else entries.push(child.textContent);
      wrapping = !child.getAttribute("text-anchor");
    }
  }
  const [heading, ...items] = entries, subtitle = drawnText("subtitle"), source = drawnText("source");
  const sentence = (text) => /[.!?]$/.test(text) ? text : `${text}.`;
  // Random, so that several maps placed inline on one page keep their own names.
  const prefix = `map-a11y-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const title = createSvgElement("title", { id: `${prefix}-title` });
  title.textContent = drawnText("title") || "Map";
  const description = createSvgElement("desc", { id: `${prefix}-desc` });
  description.textContent = [
    subtitle && sentence(`Subtitle: ${subtitle}`),
    heading ? sentence(`Legend: ${[heading, items.join("; ")].filter(Boolean).join(": ")}`) : "No legend is shown.",
    source && sentence(`Source note: ${source}`)
  ].filter(Boolean).join(" ");
  svg.insertBefore(description, svg.firstChild);
  svg.insertBefore(title, description);
  svg.removeAttribute("aria-label");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-labelledby", `${prefix}-title`);
  svg.setAttribute("aria-describedby", `${prefix}-desc`);
}

async function exportSvg() {
  try { if (typeof basemapReady === "function") await basemapReady(); if (mapFontsMissing()) await ensureMapFonts(); downloadBlob(
    new Blob([serializeMapSvg({ describe: true })], { type: "image/svg+xml;charset=utf-8" }),
    `${slugify(state.projectName || "demographic-map")}.svg`
  ); exportStatus("SVG download requested."); }
  catch (error) { exportStatus(`Export failed: ${error.message}`); }
}

// describe is for SVG downloads; print, raster and the web page keep their own markup.
function serializeMapSvg({ describe = false } = {}) {
  if (typeof settleMapViewport === "function") settleMapViewport();
  const exportSvg = el.mapSvg.cloneNode(true);
  exportSvg.removeAttribute("style");
  exportSvg.removeAttribute("data-paint");
  exportSvg.removeAttribute("data-map-tool");
  exportSvg.removeAttribute("aria-labelledby");
  exportSvg.setAttribute("aria-label", state.layoutTitle || state.projectName || "Map");
  exportSvg.setAttribute("width", state.exportWidth);
  exportSvg.setAttribute("height", state.exportHeight);
  exportSvg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const previewViewBox = exportSvg.getAttribute("viewBox").split(/\s+/).map(Number);
  const viewBox = fitExportViewBox(previewViewBox, state.exportWidth, state.exportHeight);
  exportSvg.setAttribute("viewBox", viewBox.join(" "));
  const [previewX, previewY, previewWidth, previewHeight] = previewViewBox;
  const content = createSvgElement("g", { "clip-path": "url(#map-export-preview-clip)" });
  while (exportSvg.firstChild) content.appendChild(exportSvg.firstChild);
  const definitions = createSvgElement("defs", {});
  const clip = createSvgElement("clipPath", { id: "map-export-preview-clip", clipPathUnits: "userSpaceOnUse" });
  clip.appendChild(createSvgElement("rect", { x: previewX, y: previewY, width: previewWidth, height: previewHeight }));
  definitions.appendChild(clip);
  exportSvg.appendChild(definitions);
  exportSvg.appendChild(content);
  // The page is drawn again for the size of the file, which can differ from the preview.
  if (typeof pageArt === "function") {
    content.querySelectorAll(".page-art").forEach((node) => node.remove());
    const { under, over } = pageArt(viewBox);
    if (under.childNodes.length) exportSvg.insertBefore(under, content);
    if (over.childNodes.length) exportSvg.appendChild(over);
  }
  if (!state.transparent) {
    const [x, y, width, height] = viewBox;
    exportSvg.insertBefore(createSvgElement("rect", { x, y, width, height, fill: state.backgroundColor }), exportSvg.firstChild);
  }
  const borderWidth = borderWidthFor(renderedFeatures, viewBox, state.exportWidth);
  exportSvg.querySelectorAll(".map-batch, .map-borders").forEach((node) => node.setAttribute("stroke-width", borderWidth));
  exportSvg.querySelectorAll(".map-feature").forEach((node) => {
    node.removeAttribute("tabindex");
    node.removeAttribute("role");
    for (const path of node.querySelectorAll?.("path") || []) { if (path.getAttribute("class") === "map-wall") continue; path.setAttribute("stroke", typeof dashedBorders === "function" && dashedBorders() ? "none" : state.borderColor); path.setAttribute("stroke-width", borderWidth); }
  });
  exportSvg.querySelectorAll("[data-editor-only]").forEach((node) => node.remove());
  if (describe) describeMapSvg(exportSvg);
  exportSvg.querySelectorAll("[data-layout-item]").forEach((node) => {
    ["data-layout-item", "data-layout-x", "data-layout-y", "data-layout-width", "data-layout-height", "data-layout-selected", "tabindex", "role", "aria-label", "aria-selected", "aria-grabbed", "aria-roledescription"].forEach((key) => node.removeAttribute(key));
    if (node.getAttribute("style") === "pointer-events:none") node.removeAttribute("style");
  });
  [exportSvg, ...exportSvg.querySelectorAll("[class]")].forEach((node) => {
    const classes = (node.getAttribute("class") || "").split(/\s+/).filter((name) => name && !["layout-item", "is-layout-selected", "is-arranging", "is-selected"].includes(name));
    if (classes.length) node.setAttribute("class", classes.join(" "));
    else node.removeAttribute("class");
  });
  appendFontStyles(exportSvg);
  const metadata = createSvgElement("metadata", {}); metadata.textContent = JSON.stringify(mapProvenance()); exportSvg.appendChild(metadata);
  return new XMLSerializer().serializeToString(exportSvg);
}

function appendFontStyles(svg) {
  const css = embeddedFontStyles();
  if (!css) return;
  const style = createSvgElement("style", {}); style.textContent = css; svg.appendChild(style);
}

function fitExportViewBox([x, y, width, height], targetWidth, targetHeight) {
  const ratio = targetWidth / targetHeight;
  const newWidth = Math.max(width, height * ratio);
  const newHeight = Math.max(height, width / ratio);
  return [x - (newWidth - width) / 2, y - (newHeight - height) / 2, newWidth, newHeight];
}

function projectPayload() {
  return JSON.parse(JSON.stringify({
    version: 3,
    placeList: PLACE_LIST_DATE,
    savedAt: new Date().toISOString(),
    boundaryMetadata: state.boundaryMetadata,
    state: { ...Object.fromEntries(PROJECT_STATE_KEYS.map((key) => [key, state[key]])), camera: captureProjectCamera() }
  }));
}

function saveProject() {
  const payload = projectPayload();
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), `${slugify(state.projectName)}.json`);
  if (typeof projectSession !== "undefined") { projectSession.message = workspaceUi.drafts.size ? "Project download requested · Unapplied drafts remain in local recovery" : "Project download requested"; updateProjectSessionStatus(); }
}

function captureProjectCamera() {
  if (state.camera?.scopeId === state.scopeId && state.camera.level === state.level && state.camera.boundarySource === state.boundarySource) return JSON.parse(JSON.stringify(state.camera));
  return typeof mapViewBox !== "undefined" && mapViewBox?.every(Number.isFinite) && mapViewBox[2] > 0 && mapViewBox[3] > 0
    ? { scopeId: state.scopeId, level: state.level, boundarySource: state.boundarySource, snapshot: state.boundaryMetadata.snapshot || "", viewBox: [...mapViewBox] } : null;
}

function exportImportIssues() {
  const join = buildJoin();
  if (!join.issueRows.length) return;

  const metadataHeaders = [
    "_issue_type",
    "_status",
    "_severity",
    "_row_number",
    "_psgc_code",
    "_input_name",
    "_value",
    "_matched_name",
    "_detail",
    "_scope",
    "_map_level"
  ];
  const reservedHeaders = new Set(metadataHeaders.map((header) => header.toLowerCase()));
  const occupiedHeaders = new Set([...metadataHeaders, ...state.columns].map((header) => header.toLowerCase()));
  const originalHeaders = state.columns.map((column) => {
    let header = column;
    if (reservedHeaders.has(header.toLowerCase())) {
      do { header = `input_${header}`; } while (occupiedHeaders.has(header.toLowerCase()));
      occupiedHeaders.add(header.toLowerCase());
    }
    return { column, header };
  });
  const headers = [...metadataHeaders, ...originalHeaders.map(({ header }) => header)];
  const scope = getScope();
  const rows = join.issueRows.map((issue) => ({
    ...Object.fromEntries(originalHeaders.map(({ column, header }) => [header, issue.row[column]])),
    _issue_type: issue.type,
    _status: issue.status,
    _severity: issue.severity,
    _row_number: issue.rowNumber,
    _psgc_code: issue.code,
    _input_name: issue.inputName,
    _value: issue.valueText,
    _matched_name: issue.matchedName,
    _detail: issue.detail,
    _scope: scope.name,
    _map_level: state.level
  }));

  downloadBlob(
    new Blob([`${rowsToCsv(headers, rows, { spreadsheetSafe: true })}\n`], { type: "text/csv;charset=utf-8" }),
    `${slugify(state.projectName || "demographic-map")}-match-issues.csv`
  );
}

async function loadProject(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 25_000_000) { alert("This project is larger than 25 MB. Use a smaller project file."); el.projectInput.value = ""; return; }
  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    alert("Project file is not valid JSON.");
    el.projectInput.value = "";
    return;
  }
  const loaded = readProjectPayload(payload);
  if (!loaded) {
    alert("Project file is missing required map settings.");
    el.projectInput.value = "";
    return;
  }
  if (!await confirmDataReplacement({ project: true })) { el.projectInput.value = ""; return; }
  openProjectSettings(loaded);
  if (typeof onProjectLoaded === "function") onProjectLoaded(payload, loaded);
  el.projectInput.value = "";
}

function openProjectSettings({ settings }) {
  cancelMapGesture?.();
  layoutEditor.enabled = layoutEditor.design;
  layoutEditor.selected = "legend";
  Object.assign(state, settings);
  resetWorkspaceEdits();
  el.areaFilterInput.value = "";
  mapViewBox = null;
  state.selectedCode = null;
  render();
}

// Files saved with the 2023 places (versions 1 and 2) are updated in memory; the file itself is never changed.
function readProjectPayload(payload, drafts = []) {
  if (![undefined, 1, 2, 3].includes(payload?.version)) return null;
  const settings = validateProjectState(payload && typeof payload === "object" ? payload.state : null);
  if (!settings) return null;
  if (payload.version === 3) return { settings, drafts, updated: 0, review: [] };
  const upgraded = upgradeProjectPlaces(settings, drafts);
  return validateProjectState(upgraded.settings) ? upgraded : null;
}

function validateProjectState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (typeof value.scopeId !== "string" || !/^(?:PH|MIX-\d{10}(?:\.\d{10}){1,199}|(?:REG|PROV|CITY)-(?:\d{2,10}|NAMRIA_[A-Za-z0-9_]+))$/.test(value.scopeId) || !LEVELS.some((level) => level.id === value.level)) return null;
  const loaded = JSON.parse(JSON.stringify(PROJECT_STATE_DEFAULTS));
  loaded.mapMode = value.mapMode === "categories" ? "categories" : "statistics";
  if (Array.isArray(value.categoryGroups)) {
    loaded.categoryGroups = [];
    const ids = new Set();
    for (const group of value.categoryGroups.slice(0, 32)) {
      if (!group || typeof group !== "object" || Array.isArray(group) || typeof group.id !== "string" || !/^group-[1-9]\d{0,8}$/.test(group.id) || ids.has(group.id) || typeof group.name !== "string" || !group.name.trim() || typeof group.color !== "string" || !/^#[0-9a-f]{6}$/i.test(group.color)) continue;
      ids.add(group.id);
      loaded.categoryGroups.push({ id: group.id, name: group.name.trim().slice(0, 160), color: group.color.toLowerCase(), ...(["solid", "diagonal", "dots", "crosshatch"].includes(group.pattern) ? { pattern: group.pattern } : {}) });
    }
  }
  loaded.placeCategories = {};
  const categoryIds = new Set(loaded.categoryGroups.map((group) => group.id));
  if (value.placeCategories && typeof value.placeCategories === "object" && !Array.isArray(value.placeCategories)) {
    for (const [code, id] of Object.entries(value.placeCategories)) {
      if (/^(?:\d{10}|NAMRIA_[A-Za-z0-9_]+)$/.test(code) && categoryIds.has(id)) loaded.placeCategories[code] = id;
    }
  }
  const validPlaceCode = (code) => typeof code === "string" && /^(?:\d{10}|NAMRIA_[A-Za-z0-9_]+)$/.test(code);
  if (Array.isArray(value.hiddenCodes)) loaded.hiddenCodes = [...new Set(value.hiddenCodes.filter(validPlaceCode))].slice(0, 50000);
  if (Array.isArray(value.isolatedCodes) && LEVELS.some((level) => level.id === value.isolationLevel)) {
    loaded.isolatedCodes = [...new Set(value.isolatedCodes.filter(validPlaceCode))].slice(0, 50000); loaded.isolationLevel = value.isolationLevel;
  }
  if (value.builtInData === "population" || (typeof builtInDataset === "function" && typeof value.builtInData === "string" && builtInDataset(value.builtInData))) loaded.builtInData = value.builtInData;
  if (["raised", "value"].includes(value.view3d)) loaded.view3d = value.view3d;
  for (const [key, min, max] of [["view3dTurn", -60, 60], ["view3dTilt", 25, 80], ["view3dHeight", 0.2, 2.5]]) if (Number.isFinite(value[key])) loaded[key] = clamp(value[key], min, max);
  if (typeof value.landShadow === "boolean") loaded.landShadow = value.landShadow;
  if (typeof validateDesignItems === "function") loaded.designItems = validateDesignItems(value.designItems);
  if (typeof validatePageOptions === "function") loaded.page = validatePageOptions(value.page);
  if (["per1000", "perKm2"].includes(value.rate)) loaded.rate = value.rate;
  if (["bubbles", "both"].includes(value.symbol)) loaded.symbol = value.symbol;
  if (typeof value.bubbleData === "string" && /^(?:data|column):.{1,200}$/.test(value.bubbleData)) loaded.bubbleData = value.bubbleData;
  if (typeof MAP_FONTS !== "undefined" && typeof value.mapFont === "string" && Object.hasOwn(MAP_FONTS, value.mapFont)) loaded.mapFont = value.mapFont;
  if (Array.isArray(value.points) && typeof validPoint === "function") loaded.points = value.points.filter(validPoint).slice(0, POINT_LIMIT).map(({ lat, lon, name }) => ({ lat, lon, name: typeof name === "string" ? name.slice(0, 120) : "" }));
  if (typeof value.pointsLabel === "string") loaded.pointsLabel = value.pointsLabel.slice(0, 60);
  if (Number.isFinite(value.pointSize)) loaded.pointSize = clamp(value.pointSize, 0.5, 3);
  if (typeof value.pointLabels === "boolean") loaded.pointLabels = value.pointLabels;
  if (Number.isFinite(value.legendColumns)) loaded.legendColumns = clamp(Math.round(value.legendColumns), 1, 4);
  if (typeof value.showInset === "boolean") loaded.showInset = value.showInset;
  if (validPlaceCode(value.insetCode)) loaded.insetCode = value.insetCode;
  if (value.insetPosition && Number.isFinite(value.insetPosition.x) && Number.isFinite(value.insetPosition.y)) loaded.insetPosition = { x: clamp(value.insetPosition.x, 0, 1), y: clamp(value.insetPosition.y, 0, 1) };
  if (value.importProvenance && typeof value.importProvenance === "object" && !Array.isArray(value.importProvenance)) {
    const provenance = value.importProvenance;
    loaded.importProvenance = { fileName: typeof provenance.fileName === "string" ? provenance.fileName.slice(0, 240) : "", sheetName: typeof provenance.sheetName === "string" ? provenance.sheetName.slice(0, 128) : "", matchMode: provenance.matchMode === "name" ? "name" : "code", categoryOverlay: provenance.categoryOverlay === true };
    for (const key of ["rowCount", "appliedRows", "skippedRows"]) loaded.importProvenance[key] = Number.isFinite(provenance[key]) ? clamp(Math.round(provenance[key]), 0, 50000) : 0;
  }
  for (const [key, limit] of [["metricUnit", 60], ["metricPeriod", 60], ["metricSource", 500]]) if (typeof value[key] === "string") loaded[key] = value[key].trim().slice(0, limit);
  if (value.numberPrecision === "auto" || /^[0-8]$/.test(String(value.numberPrecision))) loaded.numberPrecision = String(value.numberPrecision);
  const camera = value.camera;
  if (camera && camera.scopeId === value.scopeId && camera.level === value.level && camera.boundarySource === (value.boundarySource || loaded.boundarySource) && Array.isArray(camera.viewBox) && camera.viewBox.length === 4 && camera.viewBox.every((number) => Number.isFinite(number) && Math.abs(number) <= 1e9) && camera.viewBox[2] > 0 && camera.viewBox[3] > 0) {
    loaded.camera = { scopeId: camera.scopeId, level: camera.level, boundarySource: camera.boundarySource, snapshot: typeof camera.snapshot === "string" ? camera.snapshot.slice(0, 40) : "", viewBox: [...camera.viewBox] };
  }
  const strings = ["scopeId", "level", "boundarySource", "palette", "classification", "customThresholds", "layoutTitle", "layoutSubtitle", "sourceNote", "projectName", "keyColumn", "valueColumn", "labelColumn", "labelMode", "statisticLabel"];
  const numbers = ["bins", "borderWidth", "exportWidth", "exportHeight", "labelSize"];
  strings.forEach((key) => {
    if (typeof value[key] === "string") loaded[key] = value[key];
  });
  numbers.forEach((key) => {
    if (typeof value[key] === "number" && Number.isFinite(value[key])) {
      const number = value[key];
      loaded[key] = key === "bins" ? clamp(Math.round(number), 3, 7) : key === "labelSize" ? clamp(number, 6, 24)
        : ["exportWidth", "exportHeight"].includes(key) ? clamp(Math.round(number), 640, 5000) : clamp(number, 0, 8);
    }
  });
  ["transparent", "showLayoutText", "showMapLegend"].forEach((key) => {
    if (typeof value[key] === "boolean") loaded[key] = value[key];
  });
  ["reverseColors", "legendShowMissing"].forEach((key) => {
    if (typeof value[key] === "boolean") loaded[key] = value[key];
  });
  ["legendTitle", "legendMissingLabel"].forEach((key) => {
    if (typeof value[key] === "string") loaded[key] = value[key].trim().slice(0, 160);
  });
  const colorPattern = /^#[0-9a-f]{6}$/i;
  for (const key of ["borderColor", "missingColor", "highlightColor", "backgroundColor", "legendTextColor", "legendBackgroundColor", "layoutTextColor", "pointColor"]) {
    if (typeof value[key] === "string" && colorPattern.test(value[key])) loaded[key] = value[key].toLowerCase();
  }
  if (Array.isArray(value.customColors)) loaded.customColors = value.customColors.filter((color) => typeof color === "string" && colorPattern.test(color)).slice(0, 32).map((color) => color.toLowerCase());
  if (Array.isArray(value.legendLabels)) loaded.legendLabels = value.legendLabels.slice(0, 32).map((label) => typeof label === "string" ? label.trim().slice(0, 160) : "");
  for (const [key, min, max] of [["legendScale", 0.6, 2], ["layoutTextScale", 0.5, 2], ["legendBackgroundOpacity", 0, 1]]) {
    if (typeof value[key] === "number" && Number.isFinite(value[key])) loaded[key] = clamp(value[key], min, max);
  }
  for (const key of ["legend", "title", "subtitle", "source", ...loaded.designItems.map((item) => item.id)]) {
    const position = value.layoutPositions && Object.hasOwn(value.layoutPositions, key) ? value.layoutPositions[key] : null;
    if (position && typeof position === "object" && !Array.isArray(position) && Object.hasOwn(position, "x") && Object.hasOwn(position, "y") && Number.isFinite(position.x) && Number.isFinite(position.y)) {
      // Design items may run past the edge of the page.
      const low = key.startsWith("item-") ? -4 : 0;
      loaded.layoutPositions[key] = { x: clamp(position.x, low, 1), y: clamp(position.y, low, 1) };
    }
  }
  if (!Object.hasOwn(PALETTES, loaded.palette)) loaded.palette = "density";
  if (!["equal", "quantile", "continuous", "highlight", "custom", "natural"].includes(loaded.classification)) loaded.classification = "equal";
  if (!["generated", "fixture"].includes(loaded.boundarySource)) loaded.boundarySource = "generated";
  if (Object.hasOwn(value, "columns")) {
    if (!Array.isArray(value.columns) || value.columns.some((column) => typeof column !== "string" || !column.trim() || column !== column.trim())) return null;
    loaded.columns = value.columns.slice();
    if (new Set(loaded.columns.map((column) => column.toLowerCase())).size !== loaded.columns.length) return null;
  }
  if (Object.hasOwn(value, "importedRows")) {
    if (!Array.isArray(value.importedRows) || value.importedRows.some((row) => !row || typeof row !== "object" || Array.isArray(row) ||
      Object.values(row).some((cell) => cell !== null && typeof cell !== "string" && !(typeof cell === "number" && Number.isFinite(cell))))) return null;
    loaded.importedRows = value.importedRows.map((row) => Object.fromEntries(Object.entries(row).map(([column, cell]) => [column, String(cell ?? "")])));
  }
  if (loaded.importedRows.length) {
    if (!loaded.columns.length) return null;
    if (!Object.hasOwn(value, "keyColumn")) loaded.keyColumn = chooseColumn(loaded.columns, ["psgc_code", "psgc", "code"], loaded.columns[0]);
    if (!Object.hasOwn(value, "valueColumn")) loaded.valueColumn = chooseNumericColumn(loaded.importedRows, loaded.columns, loaded.keyColumn) || "";
    if (!loaded.columns.includes(loaded.keyColumn) || loaded.valueColumn && !loaded.columns.includes(loaded.valueColumn) || loaded.labelColumn && !loaded.columns.includes(loaded.labelColumn)) return null;
    loaded.importedRows = loaded.importedRows.map((row) => Object.fromEntries(loaded.columns.map((column) => [column, Object.hasOwn(row, column) ? row[column] : ""])));
  }
  if (value.comparison && typeof value.comparison === "object" && !Array.isArray(value.comparison)) {
    const comparison = value.comparison;
    loaded.comparison = { enabled: comparison.enabled === true, baselineColumn: typeof comparison.baselineColumn === "string" ? comparison.baselineColumn : "", currentColumn: typeof comparison.currentColumn === "string" ? comparison.currentColumn : "", method: comparison.method === "percent" ? "percent" : "absolute", baselinePeriod: typeof comparison.baselinePeriod === "string" ? comparison.baselinePeriod.trim().slice(0, 60) : "", currentPeriod: typeof comparison.currentPeriod === "string" ? comparison.currentPeriod.trim().slice(0, 60) : "" };
    if (loaded.comparison.enabled && (loaded.comparison.baselineColumn === loaded.comparison.currentColumn || !loaded.columns.includes(loaded.comparison.baselineColumn) || !loaded.columns.includes(loaded.comparison.currentColumn))) return null;
  }
  if (!["none", "name", "value", "both", "custom", "callout"].includes(loaded.labelMode)) loaded.labelMode = "none";
  loaded.placeOverrides = {};
  if (value.placeOverrides && typeof value.placeOverrides === "object" && !Array.isArray(value.placeOverrides)) {
    for (const [code, override] of Object.entries(value.placeOverrides)) {
      if (!/^(?:\d{10}|NAMRIA_[A-Za-z0-9_]+)$/.test(code) || !override || typeof override !== "object" || Array.isArray(override)) continue;
      const entry = {};
      if (typeof override.label === "string") entry.label = override.label.trim().slice(0, 160);
      // A refused value is left out, not stored as blank: blank means the statistic was cleared by hand.
      if (Object.hasOwn(override, "value") && ["string", "number"].includes(typeof override.value)) {
        const text = String(override.value).trim();
        if (!text || Number.isFinite(parseValue(text))) entry.value = text;
      }
      if (Object.keys(entry).length) loaded.placeOverrides[code] = entry;
    }
  }
  if (!loaded.scopeId || !loaded.level) return null;
  return loaded;
}

function downloadBlob(blob, filename) {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 250);
}

let batchExportJob = null;
let singleExportInFlight = false;

function exportBusy() {
  return singleExportInFlight || Boolean(batchExportJob);
}

function syncExportBusyState() {
  const busy = exportBusy();
  if (el.downloadMapButton) {
    el.downloadMapButton.disabled = busy;
    if (busy) el.downloadMapButton.setAttribute?.("aria-busy", "true");
    else el.downloadMapButton.removeAttribute?.("aria-busy");
  }
  if (el.batchExportButton && el.batchScopesSelect) {
    el.batchExportButton.disabled = busy || el.exportFormatSelect?.value === "html" || !el.batchScopesSelect.children.length;
  }
}
const zipCrcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});

function zipCrc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ zipCrcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

function storedZip(files) {
  if (files.length > 65535) throw new Error("Too many files for this ZIP.");
  const encoder = new TextEncoder(), local = [], central = [];
  let offset = 0, centralLength = 0;
  for (const file of files) {
    const name = encoder.encode(file.name), bytes = file.bytes, checksum = zipCrc32(bytes);
    if (!name.length || name.length > 65535 || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(file.name) || /^[\\/]/.test(file.name)) throw new Error("Invalid archive filename.");
    const header = new Uint8Array(30 + name.length), view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true); view.setUint16(6, 0x800, true);
    view.setUint16(12, 0x21, true);
    view.setUint32(14, checksum, true); view.setUint32(18, bytes.length, true); view.setUint32(22, bytes.length, true); view.setUint16(26, name.length, true); header.set(name, 30);
    const directory = new Uint8Array(46 + name.length), entry = new DataView(directory.buffer);
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(8, 0x800, true);
    entry.setUint16(14, 0x21, true);
    entry.setUint32(16, checksum, true); entry.setUint32(20, bytes.length, true); entry.setUint32(24, bytes.length, true); entry.setUint16(28, name.length, true); entry.setUint32(42, offset, true); directory.set(name, 46);
    local.push(header, bytes); central.push(directory); offset += header.length + bytes.length; centralLength += directory.length;
  }
  const end = new Uint8Array(22), endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true); endView.setUint16(8, files.length, true); endView.setUint16(10, files.length, true); endView.setUint32(12, centralLength, true); endView.setUint32(16, offset, true);
  return new Blob([...local, ...central, end], { type: "application/zip" });
}

function mapProvenance() {
  const metric = typeof activeMetricDetails === "function" ? activeMetricDetails() : { statistic: state.statisticLabel, unit: state.metricUnit, period: state.metricPeriod, source: state.metricSource, comparison: state.comparison?.enabled ? state.comparison : null };
  return { scope: state.scopeId, level: state.level, mode: state.mapMode, ...metric, importProvenance: state.importProvenance ? { ...state.importProvenance, fileName: undefined, sheetName: undefined } : null, boundarySnapshot: state.boundaryMetadata.snapshot || "", boundaryRelease: state.boundaryMetadata.releaseTag || "", boundaryCaveat: state.boundaryMetadata.caveat || "Borders are approximate." };
}

function batchMapSvg(features, join, { describe = false } = {}) {
  if (typeof sourceJoins !== "undefined") sourceJoins.clear();
  if (typeof filterVisibleMapFeatures === "function") features = filterVisibleMapFeatures(features);
  if (!features.length) throw new Error("No visible places remain in this area. Review isolation and hidden places.");
  const bounds = boundsFromFeatures(features), padding = Math.max(0.00001, Math.max(bounds.width, bounds.height) * 0.12);
  const viewBox = fitExportViewBox([bounds.minX - padding, bounds.minY - padding, Math.max(0.00001, bounds.width + padding * 2), Math.max(0.00001, bounds.height + padding * 2)], state.exportWidth, state.exportHeight);
  const svg = createSvgElement("svg", { xmlns: "http://www.w3.org/2000/svg", width: state.exportWidth, height: state.exportHeight, viewBox: viewBox.join(" ") });
  const metadata = createSvgElement("metadata", {}); metadata.textContent = JSON.stringify(mapProvenance()); svg.appendChild(metadata);
  const defs = createSvgElement("defs", {}); renderCategoryPatterns(defs, viewBox); svg.appendChild(defs);
  if (!state.transparent) svg.appendChild(createSvgElement("rect", { x: viewBox[0], y: viewBox[1], width: viewBox[2], height: viewBox[3], fill: state.backgroundColor }));
  const art = typeof pageArt === "function" ? pageArt(viewBox) : null, dashed = art && dashedBorders() && features.length <= 3000;
  if (art) { svg.appendChild(art.under); renderLandArt(features, viewBox, svg); }
  const scale = buildScale(features, join.valueByCode), groups = new Map(), borderWidth = borderWidthFor(features, viewBox, state.exportWidth);
  for (const feature of features) {
    const fill = getFeatureFill(feature, join.valueByCode.get(feature.code), scale);
    if (!groups.has(fill)) groups.set(fill, []); groups.get(fill).push(feature);
  }
  for (const [fill, members] of groups) svg.appendChild(createSvgElement("path", { d: members.map((feature) => mapGeometryPath(feature, true)).join(" "), fill, "fill-rule": "nonzero", "fill-opacity": state.page.landOpacity, stroke: dashed ? "none" : state.borderColor, "stroke-width": borderWidth, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round" }));
  if (dashed) renderDashedBorders(features, borderWidth, svg);
  renderBubbles(features, join, viewBox, svg);
  renderPlaceLabels(features, join, viewBox, svg);
  if (typeof renderPoints === "function" && state.points.length) { const kept = renderedFeatures; renderedFeatures = features; try { renderPoints(viewBox, svg); } finally { renderedFeatures = kept; } }
  if (state.showLayoutText) renderLayoutText(viewBox, svg);
  renderMapLegend(scale, features, join, viewBox, svg);
  renderMapInset(viewBox, svg, join, scale);
  if (art) svg.appendChild(art.over);
  svg.querySelectorAll("[data-editor-only]").forEach((node) => node.remove());
  if (describe) describeMapSvg(svg);
  appendFontStyles(svg);
  return new XMLSerializer().serializeToString(svg);
}

async function loadBatchBarangays(scope, signal) {
  const key = barangayScopeKey(scope), cached = generatedBarangayFeaturesByScope.get(key);
  if (cached) return { key, temporary: false, detail: generatedBarangayDetailStatus.get(key) || "overview" };
  const descriptor = generatedBarangayDetails.get(key);
  let collection, detail = "overview";
  if (descriptor) {
    try { collection = await loadBoundaryDetail(descriptor, scope, { signal }); detail = "original"; }
    catch (error) { if (signal.aborted) throw error; detail = "fallback overview"; }
  }
  if (!collection) {
    const path = generatedBarangayPaths?.get(key);
    if (!path) throw new Error(`No indexed barangay file is available for ${scope.name}.`);
    const response = await fetch(`data/generated/${path}`, { signal });
    if (!response.ok) throw new Error(`Boundary download failed for ${scope.name} (HTTP ${response.status}).`);
    collection = await response.json();
  }
  if (signal.aborted) throw new DOMException("Export cancelled", "AbortError");
  const features = geoJsonToAdminFeatures(collection).filter((feature) => featureInScope(feature, scope));
  if (!features.length) throw new Error(`No geometry was available for ${scope.name}.`);
  generatedBarangayFeaturesByScope.set(key, features);
  return { key, temporary: true, detail };
}

async function exportScopeBatch() {
  if (exportBusy()) return;
  const ids = [...el.batchScopesSelect.selectedOptions].map((option) => option.value), scopes = ids.map((id) => getScopes().find((scope) => scope.id === id));
  if (!scopes.length || scopes.some((scope) => !scope)) { exportStatus("Choose at least one area to export."); return; }
  if (el.exportFormatSelect.value === "html") { exportStatus("Choose PNG, JPEG or SVG for an area ZIP. Web pages are exported one at a time."); return; }
  if (scopes.length > 100) { exportStatus("Choose up to 100 areas per ZIP."); return; }
  const controller = new AbortController(); batchExportJob = controller;
  syncExportBusyState();
  const settings = JSON.parse(JSON.stringify(Object.fromEntries(PROJECT_STATE_KEYS.map((key) => [key, state[key]])))), selected = state.selectedCode, camera = mapViewBox ? [...mapViewBox] : null, arranging = layoutEditor.enabled;
  const previousApplying = typeof projectSession !== "undefined" ? projectSession.applying : false;
  const files = [], manifest = { exportedAt: new Date().toISOString(), format: el.exportFormatSelect.value, maps: [], caveat: "Borders are approximate and are not legal boundaries. Each map is fitted separately; scales may differ." };
  const encoder = new TextEncoder(), format = el.exportFormatSelect.value;
  let bytes = 0;
  el.batchProgressDialog.showModal();
  try {
    if (mapFontsMissing()) await ensureMapFonts();
    if (typeof flushProjectSession === "function") await flushProjectSession();
    if (typeof projectSession !== "undefined") projectSession.applying = true;
    layoutEditor.enabled = false;
    for (const [index, scope] of scopes.entries()) {
      controller.signal.throwIfAborted();
      state.scopeId = scope.id; state.camera = null; state.selectedCode = null;
      state.layoutSubtitle = `${scope.name}${settings.layoutSubtitle ? ` · ${settings.layoutSubtitle}` : ""}`;
      el.batchProgressText.textContent = `${index + 1} of ${scopes.length}: ${scope.name}`;
      let loaded;
      try {
        if (state.boundarySource === "generated" && state.level === "barangay") loaded = await loadBatchBarangays(scope, controller.signal);
        controller.signal.throwIfAborted();
        const scoped = getVisibleFeatures(), features = typeof filterVisibleMapFeatures === "function" ? filterVisibleMapFeatures(scoped) : scoped, join = buildJoin(), serialized = batchMapSvg(features, join, { describe: format === "svg" });
        const blob = format === "svg" ? new Blob([serialized], { type: "image/svg+xml" }) : await rasterMapBlob(serialized, { type: format === "jpeg" ? "image/jpeg" : "image/png" });
        controller.signal.throwIfAborted();
        bytes += blob.size;
        // ponytail: bound the in-memory ZIP to 128 MB; stream to a writable file if larger batch exports are needed.
        if (bytes > 128_000_000) throw new Error("This batch exceeds 128 MB. Choose fewer areas, smaller dimensions or SVG.");
        const extension = format === "jpeg" ? "jpg" : format;
        files.push({ name: `${String(index + 1).padStart(3, "0")}-${slugify(scope.name)}.${extension}`, bytes: new Uint8Array(await blob.arrayBuffer()) });
        manifest.maps.push({ ...mapProvenance(), areaName: scope.name, geometry: loaded?.detail || "overview", places: new Set(features.map((feature) => feature.code)).size });
      } finally { if (loaded?.temporary) generatedBarangayFeaturesByScope.delete(loaded.key); }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    controller.signal.throwIfAborted();
    files.push({ name: "sources-and-areas.json", bytes: encoder.encode(JSON.stringify(manifest, null, 2)) });
    downloadBlob(storedZip(files), `${slugify(settings.projectName || "demographic-map")}-areas.zip`);
    exportStatus(`ZIP download requested: ${scopes.length} maps. Original map restored.`);
  } catch (error) { exportStatus(controller.signal.aborted ? "Batch export cancelled. Original map restored." : `Batch export failed: ${error.message} Original map restored.`); }
  finally {
    Object.assign(state, settings); state.selectedCode = selected; mapViewBox = camera; layoutEditor.enabled = arranging;
    try { if (typeof projectSession !== "undefined") projectSession.applying = true; render(); }
    finally { if (typeof projectSession !== "undefined") projectSession.applying = previousApplying; batchExportJob = null; syncExportBusyState(); el.batchProgressDialog.close(); }
  }
}
