"use strict";

const CATEGORY_PATTERNS = ["solid", "diagonal", "dots", "crosshatch"];

function categoryPatternFill(group) {
  return group && CATEGORY_PATTERNS.includes(group.pattern) && group.pattern !== "solid"
    ? `url(#category-pattern-${group.id})` : group?.color || state.missingColor;
}

function renderCategoryPatterns(definitions, viewBox) {
  const spacing = Math.max(0.000001, viewBox[2] / Math.max(1, el.mapSvg.getBoundingClientRect().width) * 9);
  for (const group of state.categoryGroups) {
    if (!CATEGORY_PATTERNS.includes(group.pattern) || group.pattern === "solid") continue;
    const pattern = createSvgElement("pattern", { id: `category-pattern-${group.id}`, patternUnits: "userSpaceOnUse", width: spacing, height: spacing });
    pattern.appendChild(createSvgElement("rect", { width: spacing, height: spacing, fill: group.color }));
    const rgb = hexToRgb(group.color), ink = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 < 140 ? "#ffffff" : "#20231f";
    if (group.pattern === "dots") pattern.appendChild(createSvgElement("circle", { cx: spacing / 2, cy: spacing / 2, r: spacing * 0.15, fill: ink, "fill-opacity": 0.75 }));
    else {
      const d = `M ${-spacing / 4} ${spacing / 4} L ${spacing / 4} ${-spacing / 4} M 0 ${spacing} L ${spacing} 0 M ${spacing * 0.75} ${spacing * 1.25} L ${spacing * 1.25} ${spacing * 0.75}`;
      pattern.appendChild(createSvgElement("path", { d: group.pattern === "crosshatch" ? `${d} M 0 0 L ${spacing} ${spacing}` : d, fill: "none", stroke: ink, "stroke-opacity": 0.7, "stroke-width": spacing * 0.11 }));
    }
    definitions.appendChild(pattern);
  }
}

function renderCalloutLabels(features, join, viewBox, target) {
  const [x, y, width, height] = viewBox, fontSize = width * state.labelSize / 900;
  const visible = features.filter((feature) => {
    const bounds = cachedFeatureGeometry(feature).bounds;
    return bounds.maxX >= x && bounds.minX <= x + width && bounds.maxY >= y && bounds.minY <= y + height;
  });
  const seen = new Set();
  // ponytail: at most 24 callouts; choose a smaller scope when more places need individual labels.
  const candidates = visible.sort((a, b) => (b.code === state.selectedCode) - (a.code === state.selectedCode) || cachedFeatureGeometry(a).bounds.width * cachedFeatureGeometry(a).bounds.height - cachedFeatureGeometry(b).bounds.width * cachedFeatureGeometry(b).bounds.height)
    .filter((feature) => !seen.has(feature.code) && seen.add(feature.code)).slice(0, 24)
    .map((feature) => ({ feature, point: labelPointForFeature(feature) })).filter((entry) => entry.point);
  let count = 0;
  for (const side of [-1, 1]) {
    const capacity = Math.max(1, Math.min(12, Math.floor(height * 0.68 / (fontSize * 5.3))));
    const entries = candidates.filter(({ point }) => (point.x < x + width / 2 ? -1 : 1) === side).slice(0, capacity).sort((a, b) => a.point.y - b.point.y);
    entries.forEach(({ feature, point }, index) => {
      const textX = x + width * (side === -1 ? 0.025 : 0.975), textY = y + height * (0.16 + (index + 0.5) / Math.max(1, entries.length) * 0.68);
      const group = createSvgElement("g", { class: "map-label map-callout", "pointer-events": "none", fill: state.layoutTextColor, "font-family": mapFontFamily(), "font-size": fontSize });
      const endX = textX + side * fontSize * 0.4;
      group.appendChild(createSvgElement("polyline", { points: `${point.x},${point.y} ${textX - side * width * 0.04},${textY} ${endX},${textY}`, fill: "none", stroke: state.layoutTextColor, "stroke-width": 0.7, "vector-effect": "non-scaling-stroke", "stroke-opacity": 0.7 }));
      const value = join.valueByCode.get(feature.code), second = state.mapMode === "categories" ? categoryForPlace(feature.code)?.name || "Unassigned" : Number.isFinite(value) ? formatNumber(value) : "No statistic";
      const maxChars = Math.max(5, Math.floor(width * 0.24 / (fontSize * 0.58)));
      const textLines = [feature.name, second].flatMap((line) => { const lines = wrapLayoutText(line, maxChars); return lines.length <= 2 ? lines : [lines[0], `${lines[1].slice(0, Math.max(1, maxChars - 1))}…`]; });
      for (const [lineIndex, line] of textLines.entries()) {
        const offset = lineIndex * 1.2;
        const text = createSvgElement("text", { x: textX, y: textY - fontSize * 0.3 + offset * fontSize, "text-anchor": side === -1 ? "start" : "end", "paint-order": "stroke", stroke: state.backgroundColor, "stroke-width": fontSize * 0.18, "stroke-linejoin": "round" });
        text.textContent = line; group.appendChild(text);
      }
      target.appendChild(group); count++;
    });
  }
  el.labelStatus.textContent = `${count} callouts shown. Small places are prioritized; choose a smaller scope for more labels.`;
}

// A region's code covers every place inside it, so Metro Manila can be enlarged as one inset.
function insetFeatures() {
  const places = getVisibleFeatures(), own = places.filter((feature) => feature.code === state.insetCode);
  return own.length ? own : getScope().type === "country" ? places.filter((feature) => feature.regionCode === state.insetCode) : [];
}

function insetName(records) {
  return records[0].code === state.insetCode ? records[0].name : state.insetCode === "1300000000" ? "Metro Manila" : records[0].regionName;
}

function renderMapInset(viewBox, target, join, scale = buildScale(getVisibleFeatures(), join.valueByCode)) {
  if (!state.showInset || !state.insetCode) return;
  const records = insetFeatures().filter((feature) => !state.hiddenCodes?.includes(feature.code) && !(Array.isArray(state.isolatedCodes) && state.isolationLevel === state.level && !state.isolatedCodes.includes(feature.code)));
  if (!records.length) return;
  const name = insetName(records);
  const bounds = boundsFromFeatures(records);
  const unit = layoutUnitsPerPixel(viewBox), width = Math.min(viewBox[2] * 0.34, 260 * unit), height = width * 0.9, padding = width * 0.05, heading = width * 0.055;
  const x = viewBox[0] + clamp(state.insetPosition?.x ?? 0.72, 0, 1) * (viewBox[2] - width), y = viewBox[1] + clamp(state.insetPosition?.y ?? 0.62, 0, 1) * (viewBox[3] - height);
  const inset = createSvgElement("g", { class: "map-inset", "pointer-events": "none", "aria-label": `Detail inset: ${name}` });
  inset.appendChild(createSvgElement("rect", { x, y, width, height, rx: padding, fill: state.legendBackgroundColor, stroke: state.legendTextColor, "stroke-width": 0.7, "vector-effect": "non-scaling-stroke" }));
  const title = createSvgElement("text", { x: x + padding, y: y + heading * 1.5, "font-size": heading, fill: state.legendTextColor, "font-family": mapFontFamily() });
  title.textContent = name; inset.appendChild(title);
  const box = fitExportViewBox([bounds.minX - bounds.width * 0.05, bounds.minY - bounds.height * 0.05, Math.max(0.000001, bounds.width * 1.1), Math.max(0.000001, bounds.height * 1.1)], width - padding * 2, height - heading * 2.4 - padding);
  const content = createSvgElement("svg", { x: x + padding, y: y + heading * 2.1, width: width - padding * 2, height: height - heading * 2.4 - padding, viewBox: box.join(" "), preserveAspectRatio: "xMidYMid meet" });
  for (const record of records) content.appendChild(createSvgElement("path", { d: mapGeometryPath(record), fill: getFeatureFill(record, join.valueByCode.get(record.code), scale), "fill-rule": "evenodd", stroke: state.borderColor, "stroke-width": state.borderWidth, "vector-effect": "non-scaling-stroke" }));
  // Same circle sizes as the main map, so one legend explains both.
  renderBubbles(records, join, viewBox, content, largestBubble(getVisibleFeatures(), join), box[2] / (width - padding * 2));
  inset.appendChild(content); target.appendChild(inset);
}

function moveCategoryGroup(id, direction) {
  const index = state.categoryGroups.findIndex((group) => group.id === id), next = index + direction;
  if (index < 0 || next < 0 || next >= state.categoryGroups.length) return false;
  [state.categoryGroups[index], state.categoryGroups[next]] = [state.categoryGroups[next], state.categoryGroups[index]];
  return true;
}

function bindPresentationControls() {
  for (const id of ["categoryPatternSelect", "categoryUpButton", "categoryDownButton", "legendColumnsInput", "showInsetInput", "useSelectedInsetButton", "insetXInput", "insetYInput", "insetStatus", "printMapButton", "exportStatus", "batchTypeSelect", "batchScopesSelect", "batchExportButton", "batchProgressDialog", "batchProgressText", "cancelBatchButton"]) el[id] = document.getElementById(id);
  el.categoryPatternSelect.addEventListener("change", () => { const group = state.categoryGroups.find((item) => item.id === workspaceUi.activeCategoryId); if (group) group.pattern = el.categoryPatternSelect.value; render(); });
  for (const [id, direction] of [["categoryUpButton", -1], ["categoryDownButton", 1]]) el[id].addEventListener("click", () => { if (moveCategoryGroup(workspaceUi.activeCategoryId, direction)) render(); });
  el.legendColumnsInput.addEventListener("change", () => { state.legendColumns = clamp(Math.round(Number(el.legendColumnsInput.value)) || 1, 1, 4); render(); });
  el.showInsetInput.addEventListener("change", () => { state.showInset = el.showInsetInput.checked; render(); });
  document.getElementById("metroManilaInsetButton").addEventListener("click", () => { state.insetCode = "1300000000"; state.showInset = true; state.insetPosition = { x: 0.03, y: 0.55 }; render(); });
  el.useSelectedInsetButton.addEventListener("click", () => { if (state.selectedCode) { state.insetCode = state.selectedCode; state.showInset = true; render(); } });
  for (const [id, key] of [["insetXInput", "x"], ["insetYInput", "y"]]) el[id].addEventListener("change", () => { state.insetPosition = { ...state.insetPosition, [key]: clamp(Number(el[id].value) || 0, 0, 100) / 100 }; render(); });
  el.printMapButton.addEventListener("click", printMap);
  el.batchTypeSelect.addEventListener("change", syncBatchScopeOptions);
  el.batchExportButton.addEventListener("click", exportScopeBatch);
  el.cancelBatchButton.addEventListener("click", () => batchExportJob?.abort());
  el.batchProgressDialog.addEventListener("cancel", (event) => { event.preventDefault(); batchExportJob?.abort(); });
  syncBatchScopeOptions();
}

function syncPresentationControls() {
  if (!el.categoryPatternSelect) return;
  const index = state.categoryGroups.findIndex((group) => group.id === workspaceUi.activeCategoryId), group = state.categoryGroups[index];
  el.categoryPatternSelect.value = group?.pattern || "solid"; el.categoryPatternSelect.disabled = !group;
  el.categoryUpButton.disabled = index <= 0; el.categoryDownButton.disabled = index < 0 || index >= state.categoryGroups.length - 1;
  el.legendColumnsInput.value = state.legendColumns;
  el.showInsetInput.checked = state.showInset;
  el.useSelectedInsetButton.disabled = !state.selectedCode;
  el.insetXInput.value = Math.round((state.insetPosition?.x ?? 0.72) * 100); el.insetYInput.value = Math.round((state.insetPosition?.y ?? 0.62) * 100);
  const inset = state.insetCode ? insetFeatures() : [];
  el.insetStatus.textContent = inset.length ? `Inset: ${insetName(inset)}.` : state.insetCode ? "The chosen inset is outside this area or map level. Select a place in this map to use a different inset." : "Select a place on the map, return here, then use it as the inset.";
  const scopeKey = `${state.boundarySource}:${state.scopeId}:${state.level}:${getScopes().length}:${el.batchTypeSelect.value}`;
  if (el.batchScopesSelect.dataset.scopeKey !== scopeKey) { el.batchScopesSelect.dataset.scopeKey = scopeKey; syncBatchScopeOptions(); }
}

function syncBatchScopeOptions() {
  if (!el.batchScopesSelect) return;
  const previous = new Set([...el.batchScopesSelect.selectedOptions].map((option) => option.value));
  const selectedType = el.batchTypeSelect.value;
  const options = getScopes().filter((scope) => scope.type === selectedType && scope.allowedLevels.includes(state.level));
  el.batchScopesSelect.replaceChildren(...options.map((scope) => { const option = document.createElement("option"); option.value = scope.id; option.textContent = scope.name; option.selected = previous.has(scope.id); return option; }));
  el.batchExportButton.disabled = (typeof exportBusy === "function" && exportBusy()) || !options.length || el.exportFormatSelect?.value === "html";
}
