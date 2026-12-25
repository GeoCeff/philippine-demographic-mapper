"use strict";

const mapEditing = { tool: "inspect", selectedCodes: new Set(), scopeKey: "", gesture: null, suppressClick: false, busy: false, revision: 0 };
const MAP_EDITING_TOOLS = ["inspect", "paint", "erase", "eyedropper", "select", "rectangle", "lasso"];
let mapVisibilityCache = null;

function filterVisibleMapFeatures(features) {
  if (mapVisibilityCache?.features === features && mapVisibilityCache.hidden === state.hiddenCodes && mapVisibilityCache.isolated === state.isolatedCodes && mapVisibilityCache.level === state.level && mapVisibilityCache.isolationLevel === state.isolationLevel) return mapVisibilityCache.result;
  const hidden = new Set(state.hiddenCodes || []);
  const isolated = Array.isArray(state.isolatedCodes) && state.isolationLevel === state.level ? new Set(state.isolatedCodes) : null;
  // Bulk edits replace visibility arrays; keep one result so painting can reuse the national spatial index.
  const result = !hidden.size && !isolated ? features : features.filter((feature) => !hidden.has(feature.code) && (!isolated || isolated.has(feature.code)));
  mapVisibilityCache = { features, hidden: state.hiddenCodes, isolated: state.isolatedCodes, level: state.level, isolationLevel: state.isolationLevel, result };
  return result;
}

function isMapFeatureSelected(code) { return mapEditing.scopeKey === `${state.boundarySource}:${state.scopeId}:${state.level}` && mapEditing.selectedCodes.has(code); }

function appendMapEditingSelection(target, features) {
  target.querySelectorAll(".map-bulk-selection").forEach((node) => node.remove());
  // Match the renderer's overscan area so small pans can reuse both batches and selection outlines.
  const buffered = typeof mapSpatialIndex !== "undefined" && mapSpatialIndex && typeof batchedViewport !== "undefined" ? batchedViewport : null;
  const view = buffered ? [buffered.minX, buffered.minY, buffered.maxX - buffered.minX, buffered.maxY - buffered.minY] : null;
  const selected = features.filter((feature) => {
    if (!isMapFeatureSelected(feature.code)) return false;
    const bounds = cachedFeatureGeometry(feature).bounds;
    return !view || bounds.maxX >= view[0] && bounds.minX <= view[0] + view[2] && bounds.maxY >= view[1] && bounds.minY <= view[1] + view[3];
  });
  if (selected.length) target.appendChild(createSvgElement("path", { class: "map-bulk-selection", "data-editor-only": "true", d: selected.map((feature) => mapGeometryPath(feature)).join(" "), fill: "none", "fill-rule": "evenodd", stroke: state.highlightColor, "stroke-width": Math.max(2, state.borderWidth + 1.6), "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke", "pointer-events": "none" }));
}

function resetMapEditing() {
  mapEditing.revision++;
  cancelMapSelectionGesture();
  mapEditing.tool = "inspect";
  mapEditing.selectedCodes.clear();
  mapEditing.scopeKey = "";
  mapEditing.suppressClick = false;
  if (typeof workspaceUi !== "undefined") workspaceUi.categoryPaint = false;
}

function setMapEditingTool(tool) {
  cancelMapSelectionGesture();
  mapEditing.suppressClick = false;
  mapEditing.tool = MAP_EDITING_TOOLS.includes(tool) && (state.mapMode === "categories" || !["paint", "erase", "eyedropper"].includes(tool)) ? tool : "inspect";
  if (mapEditing.tool !== "inspect" && layoutEditor.enabled) setLayoutEditMode(false);
  setCategoryPaint(mapEditing.tool === "paint");
  syncMapEditingControls(getVisibleFeatures());
}

function consumeMapEditingClick(event) {
  if (event.type !== "click" || !mapEditing.suppressClick) return false;
  mapEditing.suppressClick = false;
  return true;
}

function isMapNodeFocusable(node) {
  return Boolean(node && !node.hidden && !node.disabled && node.isConnected !== false
    && node.getAttribute?.("hidden") == null && node.getAttribute?.("aria-hidden") !== "true"
    && !node.closest?.("[hidden]") && !node.closest?.("[inert]") && !node.closest?.('[aria-hidden="true"]')
    && (typeof node.getClientRects !== "function" || node.getClientRects().length > 0));
}

function focusEditedMapBoundary(code) {
  const featureNodes = [...(el.mapSvg?.querySelectorAll?.(".map-feature") || [])];
  const isFocusableFeature = (node) => Boolean(node.getAttribute?.("role") && isMapNodeFocusable(node));
  const target = featureNodes.find((node) => node.getAttribute?.("data-code") === code && isFocusableFeature(node))
    || featureNodes.find(isFocusableFeature);
  if (!target) {
    for (const node of featureNodes) if (node.getAttribute?.("tabindex") === "0") node.setAttribute("tabindex", "-1");
    [el.fitMapButton, el.mapToolSelect].find(isMapNodeFocusable)?.focus?.();
    return;
  }
  for (const node of featureNodes) if (node !== target && node.getAttribute?.("tabindex") === "0") node.setAttribute("tabindex", "-1");
  target.setAttribute("tabindex", "0");
  target.focus?.();
}

function applyMapEditingTool(feature, event) {
  const tool = mapEditing.tool;
  if (tool === "inspect") return false;
  if (["select", "rectangle", "lasso"].includes(tool)) {
    if (mapEditing.selectedCodes.has(feature.code)) mapEditing.selectedCodes.delete(feature.code);
    else mapEditing.selectedCodes.add(feature.code);
  } else if (tool === "paint") {
    if (!assignPlaceCategory(feature.code, workspaceUi.activeCategoryId)) return true;
  } else if (tool === "erase") assignPlaceCategory(feature.code, null);
  else if (tool === "eyedropper") {
    const category = categoryForPlace(feature.code);
    if (category) workspaceUi.activeCategoryId = category.id;
    setMapEditingTool(category ? "paint" : "inspect");
  }
  render();
  if (event.type === "keydown") focusEditedMapBoundary(feature.code);
  return true;
}

function scopedUniquePlaces(features = getVisibleFeatures()) { return [...new Map(features.map((feature) => [feature.code, feature])).values()]; }

function setBulkSelection(codes) {
  mapEditing.suppressClick = false;
  const key = `${state.boundarySource}:${state.scopeId}:${state.level}`;
  if (mapEditing.scopeKey !== key) mapEditing.revision++;
  mapEditing.scopeKey = key;
  mapEditing.selectedCodes = new Set(codes);
  render();
}

async function commitBulkMapEdit(change) {
  if (mapEditing.busy) return;
  const revision = mapEditing.revision, scopeKey = `${state.boundarySource}:${state.scopeId}:${state.level}`;
  mapEditing.busy = true;
  try {
    if (typeof flushProjectSession === "function") await flushProjectSession();
    if (revision !== mapEditing.revision || scopeKey !== `${state.boundarySource}:${state.scopeId}:${state.level}`) return;
    change();
    if (typeof queueProjectSession === "function") queueProjectSession();
    render();
    if (typeof flushProjectSession === "function") await flushProjectSession();
  } finally { mapEditing.busy = false; syncMapEditingControls(getVisibleFeatures()); }
}

function assignBulkCategory(id) {
  if (id && !state.categoryGroups.some((group) => group.id === id)) return Promise.resolve();
  const allowed = new Set(getVisibleFeatures().map((feature) => feature.code));
  const codes = [...mapEditing.selectedCodes].filter((code) => allowed.has(code));
  return commitBulkMapEdit(() => {
    for (const code of codes) {
      if (id) state.placeCategories[code] = id;
      else delete state.placeCategories[code];
    }
  });
}

function editBulkVisibility(action) {
  const codes = [...mapEditing.selectedCodes], level = state.level;
  return commitBulkMapEdit(() => {
    if (action === "hide") state.hiddenCodes = [...new Set([...(state.hiddenCodes || []), ...codes])];
    if (action === "isolate") { state.isolatedCodes = codes; state.isolationLevel = level; }
    if (action === "restore") {
      const selected = new Set(codes);
      state.hiddenCodes = (state.hiddenCodes || []).filter((code) => !selected.has(code));
      if (Array.isArray(state.isolatedCodes) && state.isolationLevel === level) state.isolatedCodes = [...new Set([...state.isolatedCodes, ...codes])];
    }
    if (action === "all") { state.hiddenCodes = []; state.isolatedCodes = null; state.isolationLevel = null; }
  });
}

function filteredBulkPlaces(features = getVisibleFeatures()) {
  const query = (el.bulkPlaceFilter?.value || "").trim().toLocaleLowerCase();
  return scopedUniquePlaces(features).filter((feature) => !query || `${feature.name} ${feature.code} ${featurePath(feature)}`.toLocaleLowerCase().includes(query));
}

function bulkParentKey() { return state.level === "barangay" ? "cityCode" : state.level === "city" ? "provinceCode" : "regionCode"; }

function syncMapEditingControls(features = getVisibleFeatures()) {
  if (!el.mapToolSelect) return;
  const key = `${state.boundarySource}:${state.scopeId}:${state.level}`;
  if (mapEditing.scopeKey !== key) { mapEditing.revision++; mapEditing.selectedCodes.clear(); mapEditing.scopeKey = key; cancelMapSelectionGesture(); }
  if (state.mapMode !== "categories" && ["paint", "erase", "eyedropper"].includes(mapEditing.tool)) mapEditing.tool = "inspect";
  el.mapToolSelect.value = mapEditing.tool;
  for (const option of el.mapToolSelect.querySelectorAll("option")) if (["paint", "erase", "eyedropper"].includes(option.value)) option.disabled = state.mapMode !== "categories";
  const places = scopedUniquePlaces(features), codes = new Set(places.map((feature) => feature.code));
  for (const code of mapEditing.selectedCodes) if (!codes.has(code)) mapEditing.selectedCodes.delete(code);
  const shown = new Set(filterVisibleMapFeatures(features).map((feature) => feature.code));
  const filtered = filteredBulkPlaces(features), selected = mapEditing.selectedCodes.size;
  el.bulkStatus.textContent = `${selected.toLocaleString()} selected · ${shown.size.toLocaleString()} visible · ${(codes.size - shown.size).toLocaleString()} hidden in this area. Tool: ${mapEditing.tool}.`;
  el.bulkListStatus.textContent = `${filtered.length.toLocaleString()} matching places${filtered.length > 100 ? " · showing first 100; narrow the filter" : ""}. Hidden places stay available here for restoration.`;
  // ponytail: show 100 list rows at once; the filter and Select filtered cover every place in the current scope.
  el.bulkPlaceList.innerHTML = filtered.slice(0, 100).map((feature) => `<label class="toggle"><input type="checkbox" data-select-code="${escapeAttr(feature.code)}"${mapEditing.selectedCodes.has(feature.code) ? " checked" : ""}><span>${escapeHtml(feature.name)} · ${escapeHtml(feature.code)}${shown.has(feature.code) ? "" : " · Hidden"}</span></label>`).join("");
  const parentKey = bulkParentKey(), parents = new Map();
  for (const feature of places) if (feature[parentKey]) parents.set(feature[parentKey], featureByCode(feature[parentKey])?.name || feature[parentKey]);
  const previousParent = el.bulkParentSelect.value;
  el.bulkParentSelect.innerHTML = [...parents].sort((a, b) => a[1].localeCompare(b[1])).map(([code, name]) => `<option value="${escapeAttr(code)}">${escapeHtml(name)} · ${escapeHtml(code)}</option>`).join("");
  if (parents.has(previousParent)) el.bulkParentSelect.value = previousParent;
  el.selectParentChildrenButton.disabled = !parents.size || mapEditing.busy;
  for (const id of ["bulkAssignCategoryButton", "bulkClearCategoryButton"]) el[id].hidden = state.mapMode !== "categories";
  for (const id of ["bulkAssignCategoryButton", "bulkClearCategoryButton", "hideSelectedButton", "isolateSelectedButton", "restoreSelectedButton", "clearBulkSelectionButton"]) el[id].disabled = !selected || mapEditing.busy;
  el.bulkAssignCategoryButton.disabled ||= !state.categoryGroups.some((group) => group.id === workspaceUi.activeCategoryId);
  const hasHiddenOrIsolated = Boolean(state.hiddenCodes?.length || Array.isArray(state.isolatedCodes));
  el.showAllPlacesButton.disabled = !hasHiddenOrIsolated || mapEditing.busy;
  if (el.showAllMapPlacesButton) {
    const wasFocused = !hasHiddenOrIsolated && !el.showAllMapPlacesButton.hidden
      && typeof document !== "undefined" && document.activeElement === el.showAllMapPlacesButton;
    el.showAllMapPlacesButton.hidden = !hasHiddenOrIsolated;
    el.showAllMapPlacesButton.disabled = mapEditing.busy;
    if (wasFocused) {
      const featureNodes = [...(el.mapSvg?.querySelectorAll?.(".map-feature") || [])];
      const fallback = [el.fitMapButton, el.mapToolSelect].find(isMapNodeFocusable)
        || featureNodes.find((node) => node.getAttribute?.("role") && node.getAttribute?.("tabindex") === "0" && isMapNodeFocusable(node));
      fallback?.focus?.();
    }
  }
  el.mapSvg.setAttribute("data-map-tool", mapEditing.tool);
  el.stopCategoryPaintButton.hidden = mapEditing.tool === "inspect";
  el.stopCategoryPaintButton.textContent = mapEditing.tool === "paint" ? "Stop painting" : "Inspect map";
}

function bindMapEditingControls() {
  for (const id of ["mapToolSelect", "bulkStatus", "bulkPlaceFilter", "bulkPlaceList", "bulkListStatus", "selectAllPlacesButton", "selectFilteredPlacesButton", "clearBulkSelectionButton", "bulkParentSelect", "selectParentChildrenButton", "bulkAssignCategoryButton", "bulkClearCategoryButton", "hideSelectedButton", "isolateSelectedButton", "restoreSelectedButton", "showAllPlacesButton"]) el[id] = document.getElementById(id);
  el.showAllMapPlacesButton = document.querySelector("#showAllMapPlacesButton");
  el.showAllMapPlacesButton?.addEventListener("click", () => editBulkVisibility("all"));
  el.mapToolSelect.addEventListener("change", () => { setMapEditingTool(el.mapToolSelect.value); render(); });
  el.bulkPlaceFilter.addEventListener("input", () => syncMapEditingControls(getVisibleFeatures()));
  el.bulkPlaceList.addEventListener("change", (event) => {
    const code = event.target.dataset.selectCode;
    if (!code) return;
    mapEditing.suppressClick = false;
    if (event.target.checked) mapEditing.selectedCodes.add(code); else mapEditing.selectedCodes.delete(code);
    render();
    el.bulkPlaceList.querySelector(`[data-select-code="${code}"]`)?.focus();
  });
  el.selectAllPlacesButton.addEventListener("click", () => setBulkSelection(getVisibleFeatures().map((feature) => feature.code)));
  el.selectFilteredPlacesButton.addEventListener("click", () => setBulkSelection(filteredBulkPlaces().map((feature) => feature.code)));
  el.clearBulkSelectionButton.addEventListener("click", () => setBulkSelection([]));
  el.selectParentChildrenButton.addEventListener("click", () => setBulkSelection(getVisibleFeatures().filter((feature) => feature[bulkParentKey()] === el.bulkParentSelect.value).map((feature) => feature.code)));
  el.bulkAssignCategoryButton.addEventListener("click", () => assignBulkCategory(workspaceUi.activeCategoryId));
  el.bulkClearCategoryButton.addEventListener("click", () => assignBulkCategory(null));
  for (const [id, action] of [["hideSelectedButton", "hide"], ["isolateSelectedButton", "isolate"], ["restoreSelectedButton", "restore"], ["showAllPlacesButton", "all"]]) el[id].addEventListener("click", () => editBulkVisibility(action));
  bindMapSelectionGestures();
}

function selectionPolygonContains(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function selectPlacesInPolygon(polygon) {
  const minX = Math.min(...polygon.map((point) => point.x)), maxX = Math.max(...polygon.map((point) => point.x));
  const minY = Math.min(...polygon.map((point) => point.y)), maxY = Math.max(...polygon.map((point) => point.y));
  // On a tilted map, places are picked where they are drawn.
  return (typeof renderedFeatures !== "undefined" && renderedFeatures[0]?.parts ? renderedFeatures : filterVisibleMapFeatures(getVisibleFeatures())).filter((feature) => {
    const bounds = cachedFeatureGeometry(feature).bounds, point = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
    return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY && selectionPolygonContains(point, polygon);
  }).map((feature) => feature.code);
}

function cancelMapSelectionGesture() {
  const gesture = mapEditing.gesture;
  mapEditing.gesture = null;
  gesture?.preview?.remove();
  if (gesture && el.mapSvg?.hasPointerCapture?.(gesture.id)) el.mapSvg.releasePointerCapture(gesture.id);
}

function bindMapSelectionGestures() {
  const stop = (event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  const polygonFor = (gesture) => gesture.tool === "rectangle" ? [gesture.points[0], { x: gesture.last.x, y: gesture.points[0].y }, gesture.last, { x: gesture.points[0].x, y: gesture.last.y }] : gesture.points;
  el.mapSvg.addEventListener("pointerdown", (event) => {
    // A new physical press is intentional; only the click directly after an area gesture is suppressed.
    if (!mapEditing.gesture) mapEditing.suppressClick = false;
    if (!["rectangle", "lasso"].includes(mapEditing.tool) || event.button !== 0 || layoutEditor.enabled) return;
    if (event.isPrimary === false) { stop(event); return; }
    const point = mapPointFromClient(event.clientX, event.clientY);
    if (!point) return;
    stop(event); cancelMapSelectionGesture();
    const preview = createSvgElement("path", { fill: "#466db2", "fill-opacity": 0.12, stroke: "#466db2", "stroke-width": 2, "vector-effect": "non-scaling-stroke", "data-editor-only": "true", "pointer-events": "none" });
    el.mapSvg.appendChild(preview);
    mapEditing.gesture = { id: event.pointerId, tool: mapEditing.tool, points: [point], last: point, preview };
    el.mapSvg.setPointerCapture(event.pointerId);
  }, { capture: true });
  el.mapSvg.addEventListener("pointermove", (event) => {
    const gesture = mapEditing.gesture;
    if (!gesture || gesture.id !== event.pointerId) return;
    stop(event);
    const point = mapPointFromClient(event.clientX, event.clientY);
    if (!point) return;
    gesture.last = point;
    if (gesture.tool === "lasso") {
      // ponytail: bound a long gesture to 1,000 samples by thinning older points, preserving the current endpoint.
      if (gesture.points.length >= 1000) gesture.points = gesture.points.filter((_, index) => index % 2 === 0);
      gesture.points.push(point);
    }
    gesture.preview.setAttribute("d", polygonFor(gesture).map((item, index) => `${index ? "L" : "M"}${item.x},${item.y}`).join(" ") + " Z");
  }, { capture: true });
  el.mapSvg.addEventListener("wheel", (event) => { if (mapEditing.gesture) stop(event); }, { capture: true, passive: false });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) el.mapSvg.addEventListener(type, (event) => {
    const gesture = mapEditing.gesture;
    if (!gesture || gesture.id !== event.pointerId) return;
    stop(event);
    const polygon = polygonFor(gesture);
    cancelMapSelectionGesture();
    if (event.type !== "pointerup") return;
    if (polygon.length >= 3) setBulkSelection(selectPlacesInPolygon(polygon));
    mapEditing.suppressClick = true;
  }, { capture: true });
}
