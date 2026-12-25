"use strict";

const workspaceUi = {
  activePanel: "places", editorOpen: false, observedSelection: null,
  drafts: new Map(), isOpen: false, returnFocus: null, focusMap: false, pagePreview: false,
  activeCategoryId: "group-1", categoryPaint: false
};
const workspaceBackgroundInert = new Map();
let customizationScale = null;
let areaOptionsIndex = null;

function setCategoryPaint(enabled) {
  workspaceUi.categoryPaint = Boolean(enabled && state.mapMode === "categories" && state.categoryGroups.some((group) => group.id === workspaceUi.activeCategoryId));
  if (typeof mapEditing !== "undefined") {
    if (workspaceUi.categoryPaint) mapEditing.tool = "paint";
    else if (mapEditing.tool === "paint") mapEditing.tool = "inspect";
  }
  if (workspaceUi.categoryPaint && layoutEditor.enabled) setLayoutEditMode(false);
  el.categoryPaintInput.checked = workspaceUi.categoryPaint;
  el.stopCategoryPaintButton.hidden = typeof mapEditing !== "undefined" ? mapEditing.tool === "inspect" : !workspaceUi.categoryPaint;
  el.mapSvg.setAttribute("data-paint", String(workspaceUi.categoryPaint));
}

function assignPlaceCategory(code, id) {
  if (!code || !featureByCode(code) || (id && !state.categoryGroups.some((group) => group.id === id))) return false;
  if (id) state.placeCategories[code] = id;
  else delete state.placeCategories[code];
  if (typeof queueProjectSession === "function") queueProjectSession();
  return true;
}

function bindCategoryControls() {
  for (const id of ["mapModeSelect", "categoryControls", "categoryGroupSelect", "categoryNameInput", "categoryColorInput", "addCategoryButton", "removeCategoryButton", "categoryPaintInput", "categoryPaintHelp", "categoryStatus", "statisticsColors", "statisticsClassification", "statisticsLegendGroups", "selectedCategoryControls", "selectedCategorySelect", "assignCategoryButton", "clearCategoryButton", "stopCategoryPaintButton", "legendShowMissingText", "missingColorLabel"]) el[id] = document.getElementById(id);
  el.mapModeSelect.addEventListener("change", () => {
    state.mapMode = el.mapModeSelect.value === "categories" ? "categories" : "statistics";
    setCategoryPaint(false);
    render();
  });
  el.categoryGroupSelect.addEventListener("change", () => { workspaceUi.activeCategoryId = el.categoryGroupSelect.value; render(); });
  for (const [id, key] of [["categoryNameInput", "name"], ["categoryColorInput", "color"]]) el[id].addEventListener("change", () => {
    const group = state.categoryGroups.find((item) => item.id === workspaceUi.activeCategoryId);
    const value = el[id].value.trim();
    if (group && (key === "name" ? Boolean(value) : /^#[0-9a-f]{6}$/i.test(value))) group[key] = key === "name" ? value.slice(0, 160) : value.toLowerCase();
    render();
    if (group) el[id].value = group[key];
  });
  el.addCategoryButton.addEventListener("click", () => {
    if (state.categoryGroups.length >= 32) return;
    let number = 1;
    while (state.categoryGroups.some((group) => group.id === `group-${number}`)) number++;
    const group = { id: `group-${number}`, name: `Group ${number}`, color: "#466db2" };
    state.categoryGroups.push(group);
    workspaceUi.activeCategoryId = group.id;
    render();
    el.categoryNameInput.focus();
  });
  el.removeCategoryButton.addEventListener("click", () => {
    const id = workspaceUi.activeCategoryId;
    state.categoryGroups = state.categoryGroups.filter((group) => group.id !== id);
    for (const [code, category] of Object.entries(state.placeCategories)) if (category === id) delete state.placeCategories[code];
    setCategoryPaint(false);
    render();
    el.categoryGroupSelect.focus();
  });
  el.categoryPaintInput.addEventListener("change", () => { setCategoryPaint(el.categoryPaintInput.checked); render(); });
  el.stopCategoryPaintButton.addEventListener("click", () => {
    if (typeof setMapEditingTool === "function") setMapEditingTool("inspect");
    else setCategoryPaint(false);
    render();
    (el.mapToolSelect || el.fitMapButton)?.focus?.();
  });
  el.assignCategoryButton.addEventListener("click", () => {
    if (assignPlaceCategory(state.selectedCode, el.selectedCategorySelect.value)) { render(); el.editStatus.textContent = "Category assigned. Statistics are unchanged."; }
  });
  el.clearCategoryButton.addEventListener("click", () => {
    if (assignPlaceCategory(state.selectedCode, null)) { render(); el.editStatus.textContent = "Category removed. This place is unassigned; statistics are unchanged."; }
  });
}

function syncCategoryControls(features) {
  if (!el.mapModeSelect) return;
  const categories = state.mapMode === "categories";
  el.mapModeSelect.value = state.mapMode;
  el.categoryControls.hidden = !categories;
  for (const id of ["statisticsColors", "statisticsClassification", "statisticsLegendGroups"]) el[id].hidden = categories;
  el.selectedCategoryControls.hidden = !categories;
  el.legendShowMissingText.textContent = categories ? "Show unassigned places in legend" : "Show places without a statistic in legend";
  el.missingColorLabel.textContent = categories ? "Unassigned-place color" : "Missing-data color";
  const options = state.categoryGroups.map((group) => `<option value="${group.id}">${escapeHtml(group.name)}</option>`).join("");
  if (!state.categoryGroups.some((group) => group.id === workspaceUi.activeCategoryId)) workspaceUi.activeCategoryId = state.categoryGroups[0]?.id || "";
  el.categoryGroupSelect.innerHTML = options;
  el.categoryGroupSelect.value = workspaceUi.activeCategoryId;
  const active = state.categoryGroups.find((group) => group.id === workspaceUi.activeCategoryId);
  if (document.activeElement !== el.categoryNameInput) el.categoryNameInput.value = active?.name || "";
  if (document.activeElement !== el.categoryColorInput) el.categoryColorInput.value = active?.color || "#466db2";
  for (const id of ["categoryNameInput", "categoryColorInput", "categoryGroupSelect", "removeCategoryButton", "categoryPaintInput"]) el[id].disabled = !active;
  el.addCategoryButton.disabled = state.categoryGroups.length >= 32;
  el.selectedCategorySelect.innerHTML = options;
  el.selectedCategorySelect.value = categoryForPlace(state.selectedCode)?.id || workspaceUi.activeCategoryId;
  el.assignCategoryButton.disabled = !active || !state.selectedCode;
  el.clearCategoryButton.disabled = !categoryForPlace(state.selectedCode);
  el.selectedCategorySelect.disabled = !active || !state.selectedCode;
  if (!active || !categories) workspaceUi.categoryPaint = false;
  setCategoryPaint(workspaceUi.categoryPaint);
  const assigned = new Set(features.filter((feature) => categoryForPlace(feature.code)).map((feature) => feature.code)).size;
  el.categoryStatus.textContent = `${assigned.toLocaleString()} ${assigned === 1 ? "place" : "places"} assigned in this area. ${workspaceUi.categoryPaint ? `Painting with ${active.name}. Escape stops painting.` : "Painting off · click a place to inspect it."}`;
  for (const option of el.labelModeSelect.querySelectorAll("option")) {
    if (option.value === "value") option.textContent = categories ? "Categories" : "Statistics";
    if (option.value === "both") option.textContent = categories ? "Names and categories" : "Names and statistics";
  }
}

function bindWorkspaceEvents() {
  for (const id of ["controlsPanel", "panelHeading", "closeControlsButton", "taskTabs", "placeEditor", "panelBackdrop",
    "backToControlsButton", "openExportButton", "projectNameInput", "areaFilterInput", "areaHelp", "searchStatus", "mapStatus",
    "widerAreaButton", "boundaryDetailsButton", "boundaryDialog", "closeBoundaryDialogButton", "dataColumns",
    "dataKindNotice", "importReviewDetails", "palettePreview", "classificationHelp", "thresholdsField", "binsField", "exportFormatSelect", "exportFormatHelp", "batchFormatHelp", "batchScopesSelect", "batchExportButton",
    "downloadMapButton", "exportSizeSelect", "customExportSize", "replaceDataDialog", "replaceDialogText",
    "cancelReplaceButton", "saveBeforeReplaceButton", "confirmReplaceButton"]) el[id] = document.getElementById(id);
  for (const id of ["startChoices", "rateField", "labelSizeField", "legendDetails", "styleTemplateSelect"]) el[id] = document.getElementById(id);
  document.getElementById("startPopulationButton").addEventListener("click", () => showPopulation("perKm2"));
  document.getElementById("startImportButton").addEventListener("click", () => { workspaceUi.startDismissed = true; el.startChoices.hidden = true; setActivePanel("data", { focus: true }); });
  document.getElementById("startCategoriesButton").addEventListener("click", () => { state.mapMode = "categories"; render(); setActivePanel("appearance", { focus: true }); });
  document.getElementById("closeStartButton").addEventListener("click", () => { workspaceUi.startDismissed = true; el.startChoices.hidden = true; el.fitMapButton.focus(); });
  el.styleTemplateSelect.addEventListener("change", () => {
    Object.assign(state, JSON.parse(JSON.stringify(STYLE_TEMPLATES[el.styleTemplateSelect.value] || {})));
    if (typeof updatePagePreview === "function") updatePagePreview();
    el.styleTemplateSelect.value = "";
    render();
  });
  bindThemePreference();
  bindCategoryControls();
  if (typeof bindMapEditingControls === "function") bindMapEditingControls();
  if (typeof bindProjectSession === "function") bindProjectSession();

  document.querySelectorAll("[data-panel], [data-open-panel]").forEach((button) => {
    button.addEventListener("click", () => setActivePanel(button.dataset.panel || button.dataset.openPanel, { focus: !button.dataset.panel }));
  });
  el.taskTabs.addEventListener("keydown", (event) => {
    if (document.querySelector?.("dialog[open]")) return;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = [...el.taskTabs.querySelectorAll("[data-panel]")];
    const current = tabs.findIndex((tab) => tab === document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    setActivePanel(tabs[next].dataset.panel);
    tabs[next].focus();
  });
  el.openExportButton.addEventListener("click", () => setActivePanel("export", { focus: true }));
  el.closeControlsButton.addEventListener("click", closeWorkspacePanel);
  el.panelBackdrop.addEventListener("click", closeWorkspacePanel);
  el.backToControlsButton.addEventListener("click", () => setActivePanel(workspaceUi.activePanel, { focus: true }));
  el.projectNameInput.addEventListener("input", () => {
    state.projectName = el.projectNameInput.value;
    el.mapTitle.textContent = state.projectName || "Untitled map";
  });
  el.areaFilterInput.addEventListener("input", filterAreaOptions);
  el.widerAreaButton.addEventListener("click", () => {
    state.scopeId = scopeParentId(getScope()) || "PH";
    state.selectedCode = null;
    el.areaFilterInput.value = "";
    render();
    el.fitMapButton.focus();
  });
  el.boundaryDetailsButton.addEventListener("click", () => el.boundaryDialog.showModal());
  el.closeBoundaryDialogButton.addEventListener("click", () => el.boundaryDialog.close());
  el.cancelReplaceButton.addEventListener("click", () => el.replaceDataDialog.close("cancel"));
  el.confirmReplaceButton.addEventListener("click", () => el.replaceDataDialog.close("replace"));
  el.saveBeforeReplaceButton.addEventListener("click", () => { saveProject(); el.replaceDataDialog.close("replace"); });
  el.downloadMapButton.addEventListener("click", () => typeof downloadCurrentMap === "function" ? downloadCurrentMap() : el.exportFormatSelect.value === "svg" ? exportSvg() : exportPng());
  el.exportFormatSelect.addEventListener("change", syncExportFormatControls);
  el.exportSizeSelect.addEventListener("change", () => {
    const size = PAGE_SIZES[el.exportSizeSelect.value];
    if (size) [state.exportWidth, state.exportHeight] = size;
    el.customExportSize.hidden = Boolean(size);
    el.exportWidthInput.value = state.exportWidth;
    el.exportHeightInput.value = state.exportHeight;
    if (typeof updatePagePreview === "function") updatePagePreview();
  });
  for (const id of ["selectedPlaceValue", "selectedPlaceLabel"]) el[id].addEventListener("input", () => {
    if (state.selectedCode) workspaceUi.drafts.set(state.selectedCode, { value: el.selectedPlaceValue.value, label: el.selectedPlaceLabel.value });
    el.editStatus.textContent = "Unapplied changes. Choose Apply changes to update the map.";
  });
  document.addEventListener("keydown", (event) => {
    if (document.querySelector?.("dialog[open]")) return;
    // An open styled dropdown handles its own keys; older browsers never deliver them here.
    if (window.CSS?.supports?.("selector(:open)") && document.querySelector("select:open")) return;
    if (el.boundaryDialog.open || el.replaceDataDialog.open || el.recoveryDialog?.open || el.newProjectDialog?.open) return;
    const isFocusableControl = (node) => Boolean(node && !node.hidden && !node.disabled && node.isConnected !== false
      && node.getAttribute?.("hidden") == null && node.getAttribute?.("aria-hidden") !== "true"
      && !node.closest?.("[hidden]") && !node.closest?.("[inert]") && !node.closest?.('[aria-hidden="true"]')
      && (typeof node.getClientRects !== "function" || node.getClientRects().length > 0));
    if (event.key === "Escape" && (workspaceUi.categoryPaint || (typeof mapEditing !== "undefined" && mapEditing.tool !== "inspect"))) {
      event.preventDefault();
      const active = document.activeElement;
      const fromStopButton = active === el.stopCategoryPaintButton;
      const focusedCode = active?.closest?.(".map-feature")?.getAttribute?.("data-code");
      if (typeof setMapEditingTool === "function") setMapEditingTool("inspect"); else setCategoryPaint(false);
      render();
      if (fromStopButton) (el.mapToolSelect || el.fitMapButton)?.focus?.();
      else if (focusedCode) {
        const featureNodes = [...(el.mapSvg?.querySelectorAll?.(".map-feature") || [])];
        const replacement = featureNodes.find((node) => node.getAttribute?.("data-code") === focusedCode && node.getAttribute?.("role") && isFocusableControl(node));
        if (replacement) {
          for (const node of featureNodes) if (node !== replacement && node.getAttribute?.("tabindex") === "0") node.setAttribute("tabindex", "-1");
          replacement.setAttribute("tabindex", "0");
          replacement.focus?.();
        }
      }
      return;
    }
    if (event.key === "Escape" && layoutEditor.enabled) {
      event.preventDefault();
      const active = document.activeElement;
      const needsFallback = !active || active === document.body || active.isConnected === false || Boolean(active.closest?.("[data-layout-item]"));
      setLayoutEditMode(false);
      if (!layoutEditor.enabled && needsFallback && (!document.activeElement || document.activeElement === document.body || document.activeElement === active || document.activeElement.isConnected === false)) {
        const fallback = [el.arrangeMapButton, el.fitMapButton].find(isFocusableControl)
          || [...(el.mapSvg?.querySelectorAll?.(".map-feature") || [])].find((node) => node.getAttribute?.("role") && node.getAttribute?.("tabindex") === "0" && isFocusableControl(node));
        fallback?.focus?.();
      }
      return;
    }
    if (event.key === "Escape" && workspaceUi.isOpen && window.matchMedia("(max-width: 900px)").matches) {
      event.preventDefault(); closeWorkspacePanel();
    } else if (event.key === "Escape" && workspaceUi.editorOpen) {
      setActivePanel(workspaceUi.activePanel, { focus: true });
    } else if (event.key === "Tab" && workspaceUi.isOpen && window.matchMedia("(max-width: 900px)").matches) {
      const targets = [...el.controlsPanel.querySelectorAll("button, input, select, textarea, summary, [tabindex='0']")]
        .filter((node) => !node.disabled && !node.hidden && node.getClientRects().length);
      if (!targets.length) return;
      if (event.shiftKey && document.activeElement === targets[0]) { event.preventDefault(); targets.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === targets.at(-1)) { event.preventDefault(); targets[0].focus(); }
    }
  });
  window.matchMedia("(max-width: 900px)").addEventListener("change", updateWorkspacePanel);
  bindCustomizationControls();
  if (typeof bindPresentationControls === "function") bindPresentationControls();
  if (typeof bindLookControls === "function") bindLookControls();
  if (typeof bindPointControls === "function") bindPointControls();
  if (typeof bindLayouts === "function") bindLayouts();
  if (typeof bindSettings === "function") { bindAreaMixer(); bindBasemap(); bindSettings(); bindMotion(); }
  updateWorkspacePanel();
}

function bindThemePreference() {
  const storageKey = "philippine-demographic-mapper.theme", choices = ["system", "light", "dark"];
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  el.themeSelect = document.getElementById("themeSelect");
  let preference = "system";
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (choices.includes(saved)) preference = saved;
  } catch {}
  const apply = () => {
    document.documentElement.dataset.theme = preference === "system" ? system.matches ? "dark" : "light" : preference;
    el.themeSelect.value = preference;
  };
  el.themeSelect.addEventListener("change", () => {
    if (!choices.includes(el.themeSelect.value)) return;
    preference = el.themeSelect.value;
    if (typeof spreadTheme === "function") spreadTheme(apply); else apply();
    try { window.localStorage.setItem(storageKey, preference); } catch {}
  });
  system.addEventListener("change", () => { if (preference === "system") apply(); });
  apply();
}

const PALETTE_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const PALETTE_MAX_COLORS = 32;

function parsePaletteHexInput(value, { minColors = 2, maxColors = PALETTE_MAX_COLORS } = {}) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) {
    return { ok: false, error: minColors === 1 ? "Paste 1 to 32 hex colors (such as #fde0c2)." : `Paste ${minColors} to ${maxColors} hex colors (such as #fde0c2, #fd8d3c, #8c2d04).` };
  }
  if (raw.length > 10000) {
    return { ok: false, error: `Input is too long. Paste up to ${maxColors} 6-digit hex colors.` };
  }
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  if (!tokens.length) {
    return { ok: false, error: minColors === 1 ? "Paste 1 to 32 hex colors (such as #fde0c2)." : `Paste ${minColors} to ${maxColors} hex colors (such as #fde0c2, #fd8d3c, #8c2d04).` };
  }
  const colors = [];
  for (const token of tokens) {
    if (!PALETTE_COLOR_PATTERN.test(token)) {
      const sample = token.length > 24 ? `${token.slice(0, 21)}…` : token;
      return { ok: false, error: `Invalid color “${sample}”. Use 6-digit hex colors such as #fde0c2.` };
    }
    colors.push(token.toLowerCase());
  }
  if (colors.length > maxColors) {
    return { ok: false, error: `Too many colors (${colors.length}). Use up to ${maxColors} hex colors.` };
  }
  if (colors.length < minColors) {
    return { ok: false, error: `Enter at least ${minColors} hex ${minColors === 1 ? "color" : "colors"} for this color grouping.` };
  }
  return { ok: true, colors };
}

function formatPaletteHexText(colors) {
  return (Array.isArray(colors) ? colors : []).filter((color) => typeof color === "string" && PALETTE_COLOR_PATTERN.test(color)).map((color) => color.toLowerCase()).join(", ");
}

function setPaletteWorkflowStatus(message, kind = "") {
  if (!el.paletteWorkflowStatus) return;
  el.paletteWorkflowStatus.textContent = message;
  if (kind) el.paletteWorkflowStatus.dataset.state = kind;
  else delete el.paletteWorkflowStatus.dataset.state;
}

async function copyPaletteHex() {
  const rawColors = customizationScale?.colors?.length ? customizationScale.colors : typeof buildScale === "function" ? buildScale([], new Map()).colors : [];
  const text = formatPaletteHexText(rawColors);
  if (!text) {
    setPaletteWorkflowStatus("No palette colors to copy.", "error");
    return false;
  }
  const count = text.split(", ").length;
  const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : null;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    setPaletteWorkflowStatus("Could not copy to clipboard. Select and copy the hex codes above.", "error");
    return false;
  }
  try {
    await clipboard.writeText(text);
    setPaletteWorkflowStatus(`Copied ${count} hex ${count === 1 ? "color" : "colors"} to clipboard.`, "success");
    return true;
  } catch {
    setPaletteWorkflowStatus("Could not copy to clipboard. Select and copy the hex codes above.", "error");
    return false;
  }
}

function applyPastedPalette() {
  if (state.classification === "custom" && typeof parseThresholds === "function" && parseThresholds(state.customThresholds).length >= PALETTE_MAX_COLORS) {
    el.palettePasteInput?.setAttribute("aria-invalid", "true");
    setPaletteWorkflowStatus("Reduce custom break values to 31 or fewer to apply a custom palette.", "error");
    return false;
  }
  const minColors = state.classification === "highlight" ? 1 : 2;
  const parsed = parsePaletteHexInput(el.palettePasteInput?.value ?? "", { minColors, maxColors: PALETTE_MAX_COLORS });
  if (!parsed.ok) {
    el.palettePasteInput?.setAttribute("aria-invalid", "true");
    setPaletteWorkflowStatus(parsed.error, "error");
    return false;
  }
  el.palettePasteInput?.removeAttribute("aria-invalid");
  if (typeof flushProjectSession === "function") flushProjectSession();
  state.customColors = state.reverseColors ? [...parsed.colors].reverse() : [...parsed.colors];
  render();
  if (typeof queueProjectSession === "function") queueProjectSession();
  const count = parsed.colors.length, noun = count === 1 ? "color" : "colors";
  if (state.classification === "highlight" && count > 1) {
    setPaletteWorkflowStatus(`Applied ${count} custom ${noun}. Highlight mode uses the first color (${parsed.colors[0]}). Undo restores the previous palette.`, "success");
  } else if (state.reverseColors) {
    setPaletteWorkflowStatus(`Applied ${count} custom ${noun} (reverse direction kept). Undo restores the previous palette.`, "success");
  } else {
    setPaletteWorkflowStatus(`Applied ${count} custom ${noun}. Undo restores the previous palette.`, "success");
  }
  return true;
}

function bindCustomizationControls() {
  const fields = [
    ["reverseColorsInput", "reverseColors", "boolean"],
    ["legendTitleInput", "legendTitle", "text"],
    ["legendScaleInput", "legendScale", "number", 0.6, 2],
    ["legendTextColorInput", "legendTextColor", "color"],
    ["legendBackgroundColorInput", "legendBackgroundColor", "color"],
    ["legendBackgroundOpacityInput", "legendBackgroundOpacity", "number", 0, 1],
    ["legendShowMissingInput", "legendShowMissing", "boolean"],
    ["legendMissingLabelInput", "legendMissingLabel", "text"],
    ["layoutTextColorInput", "layoutTextColor", "color"],
    ["layoutTextScaleInput", "layoutTextScale", "number", 0.5, 2]
  ];
  const ids = [...fields.map(([id]) => id), "legendScaleOutput", "legendOpacityOutput", "legendMissingOptions",
    "legendClassControls", "classControlsStatus", "resetClassStylesButton", "layoutTextScaleOutput", "layoutItemSelect",
    "layoutXInput", "layoutYInput", "layoutPresetSelect", "applyLayoutPresetButton", "resetLayoutButton", "layoutPositionHelp",
    "arrangeMapButton", "layoutEditStatus",
    "paletteHexStrip", "copyPaletteButton", "palettePasteInput", "palettePasteHelp", "applyPaletteButton", "paletteWorkflowStatus"];
  ids.forEach((id) => { el[id] = document.getElementById(id); });
  fields.forEach(([id, key, type, min, max]) => {
    el[id].addEventListener("change", () => {
      let value = type === "boolean" ? el[id].checked : el[id].value;
      if (type === "number") {
        if (!Number.isFinite(Number(value))) return;
        value = clamp(Number(value), min, max);
      } else if (type === "text") value = value.trim().slice(0, 160);
      else if (type === "color" && !/^#[0-9a-f]{6}$/i.test(value)) return;
      state[key] = value;
      render();
    });
  });
  el.legendClassControls.addEventListener("change", (event) => {
    const colorIndex = event.target.dataset.classColor;
    const labelIndex = event.target.dataset.classLabel;
    const index = Number(colorIndex ?? labelIndex);
    if (!customizationScale || customizationScale.colors.length > 32 || !Number.isInteger(index) || index < 0 || index >= customizationScale.colors.length) return;
    if (colorIndex !== undefined) {
      if (!/^#[0-9a-f]{6}$/i.test(event.target.value)) return;
      const colors = [...customizationScale.colors];
      colors[index] = event.target.value;
      state.customColors = state.reverseColors ? colors.reverse() : colors;
    } else if (labelIndex !== undefined) {
      state.legendLabels = [...(state.legendLabels || [])];
      state.legendLabels[index] = event.target.value.trim().slice(0, 160);
    } else return;
    render();
  });
  el.resetClassStylesButton.addEventListener("click", () => {
    state.customColors = [];
    state.legendLabels = [];
    el.palettePasteInput?.removeAttribute("aria-invalid");
    setPaletteWorkflowStatus("Palette reset to the selected preset.", "success");
    render();
  });
  el.copyPaletteButton.addEventListener("click", copyPaletteHex);
  el.applyPaletteButton.addEventListener("click", () => { applyPastedPalette(); });
  el.palettePasteInput.addEventListener("input", () => { el.palettePasteInput.removeAttribute("aria-invalid"); });
  el.layoutItemSelect.addEventListener("change", () => {
    selectLayoutItem(el.layoutItemSelect.value);
    syncLayoutControls();
  });
  for (const id of ["layoutXInput", "layoutYInput"]) el[id].addEventListener("change", () => {
    const x = el.layoutXInput.value.trim(), y = el.layoutYInput.value.trim();
    if (!x || !y || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) { syncLayoutControls(true); return; }
    moveLayoutItem(layoutEditor.selected, { x: clamp(Number(x), 0, 100) / 100, y: clamp(Number(y), 0, 100) / 100 });
    syncLayoutControls(true);
  });
  el.applyLayoutPresetButton.addEventListener("click", () => {
    setLayoutPreset(layoutEditor.selected, el.layoutPresetSelect.value);
    syncLayoutControls(true);
  });
  el.resetLayoutButton.addEventListener("click", () => { resetLayoutPositions(); syncLayoutControls(true); });
  el.arrangeMapButton.addEventListener("click", () => {
    setLayoutEditMode(!layoutEditor.enabled);
    syncLayoutControls();
  });
}

function renderCustomizationControls(features, join) {
  customizationScale = buildScale(features, join.valueByCode);
  const values = {
    legendTitleInput: state.legendTitle || "", legendScaleInput: state.legendScale,
    legendTextColorInput: state.legendTextColor, legendBackgroundColorInput: state.legendBackgroundColor,
    legendBackgroundOpacityInput: state.legendBackgroundOpacity, legendMissingLabelInput: state.legendMissingLabel,
    layoutTextColorInput: state.layoutTextColor, layoutTextScaleInput: state.layoutTextScale
  };
  Object.entries(values).forEach(([id, value]) => { if (document.activeElement !== el[id]) el[id].value = value; });
  el.reverseColorsInput.checked = Boolean(state.reverseColors);
  el.legendShowMissingInput.checked = state.legendShowMissing !== false;
  el.legendMissingOptions.hidden = !el.legendShowMissingInput.checked || state.mapMode === "categories";
  el.legendScaleOutput.textContent = `${Number(state.legendScale).toFixed(1)}×`;
  el.legendOpacityOutput.textContent = `${Math.round(state.legendBackgroundOpacity * 100)}%`;
  el.layoutTextScaleOutput.textContent = `${Number(state.layoutTextScale).toFixed(1)}×`;
  const statisticName = state.statisticLabel.trim();
  el.legendTitleInput.placeholder = `Automatic: ${state.mapMode === "categories" ? "Categories" : !statisticName || statisticName.toLowerCase() === "value" ? "Statistic" : statisticName}`;
  el.palettePreview.replaceChildren(...customizationScale.colors.map((color) => {
    const swatch = document.createElementNS("http://www.w3.org/1999/xhtml", "span");
    swatch.setAttribute("style", `background-color:${color}`);
    return swatch;
  }));
  if (el.paletteHexStrip) {
    const validColors = customizationScale.colors.filter((color) => typeof color === "string" && PALETTE_COLOR_PATTERN.test(color)).map((color) => color.toLowerCase());
    el.paletteHexStrip.replaceChildren(...validColors.map((color) => {
      const chip = document.createElementNS("http://www.w3.org/1999/xhtml", "span");
      chip.setAttribute("class", "palette-hex-chip");
      chip.setAttribute("role", "listitem");
      const swatch = document.createElementNS("http://www.w3.org/1999/xhtml", "span");
      swatch.setAttribute("class", "palette-hex-swatch");
      swatch.setAttribute("aria-hidden", "true");
      swatch.setAttribute("style", `background-color:${color}`);
      const code = document.createElementNS("http://www.w3.org/1999/xhtml", "span");
      code.setAttribute("class", "palette-hex-code");
      code.textContent = color;
      chip.appendChild(swatch);
      chip.appendChild(code);
      return chip;
    }));
  }
  if (el.copyPaletteButton) {
    el.copyPaletteButton.disabled = !customizationScale.colors.some((color) => typeof color === "string" && PALETTE_COLOR_PATTERN.test(color));
  }
  if (el.palettePasteHelp) {
    const tooManyBreaks = state.classification === "custom" && typeof parseThresholds === "function" && parseThresholds(state.customThresholds).length >= PALETTE_MAX_COLORS;
    el.palettePasteHelp.textContent = tooManyBreaks
      ? "Reduce custom break values to 31 or fewer to apply pasted palette colors."
      : state.classification === "highlight"
        ? "Use 6-digit hex colors separated by commas or spaces (1 to 32; highlight mode uses the first). Nothing changes until you click Apply palette."
        : "Use 6-digit hex colors separated by commas or spaces (2 to 32). Nothing changes until you click Apply palette.";
  }
  // ponytail: edit up to 32 classes here; paginate this form if larger scales need individual controls.
  const editable = customizationScale.colors.length <= 32;
  el.classControlsStatus.textContent = editable
    ? features.some((feature) => Number.isFinite(join.valueByCode.get(feature.code)))
      ? "Group colors also change the map. Empty labels use the calculated ranges."
      : "Choose group colors now. Automatic range labels appear after you add statistics."
    : "Reduce custom break values to 32 color groups or fewer to edit individual entries.";
  if (!document.activeElement?.closest("#legendClassControls")) {
    const entries = legendEntries(customizationScale, features, join).filter((entry) => entry.index >= 0);
    el.legendClassControls.innerHTML = editable ? customizationScale.colors.map((color, index) => {
      const entry = entries.find((item) => item.index === index);
      const automatic = entry?.autoLabel || entry?.label || `Group ${index + 1}`;
      return `<div class="legend-class-row">
        <label class="field color-field"><span>Group ${index + 1} color</span><input type="color" data-class-color="${index}" value="${escapeAttr(color)}"></label>
        <label class="field"><span>Group ${index + 1} label</span><input type="text" data-class-label="${index}" maxlength="160" value="${escapeAttr(state.legendLabels?.[index] || "")}" placeholder="${escapeAttr(automatic)}"></label>
      </div>`;
    }).join("") : "";
  }
  el.resetClassStylesButton.disabled = !(state.customColors?.length || state.legendLabels?.some((label) => typeof label === "string" && label.trim()));
}

function syncLayoutControls(forcePosition = false) {
  if (!el.arrangeMapButton) return;
  const enabled = layoutEditor.enabled;
  const id = layoutEditor.selected;
  const names = { legend: "legend", title: "title", subtitle: "subtitle", source: "source note" };
  if (typeof isDesignItem === "function" && isDesignItem(id)) names[id] = designItemName(id);
  el.arrangeMapButton.setAttribute("aria-pressed", String(enabled));
  el.arrangeMapButton.hidden = layoutEditor.design;
  el.arrangeMapButton.textContent = enabled ? "Finish arranging" : "Arrange map";
  el.mapStage.dataset.layoutEdit = String(enabled);
  el.layoutEditStatus.hidden = !enabled;
  el.layoutEditStatus.textContent = layoutEditor.picking ? "Click the place the callout should point to." : layoutEditor.design && !names[id] ? "Click an item to select it, or drag the map to move it." : enabled ? `Drag legend or text. Arrow keys move the selected ${names[id]}; Shift moves farther.${layoutEditor.design ? " Hold Alt to turn off snapping." : " Escape finishes. Map panning is paused."}` : "";
  if (names[id] && ["legend", "title", "subtitle", "source"].includes(id)) el.layoutItemSelect.value = id;
  const group = el.mapSvg.querySelector(`[data-layout-item="${id}"]`);
  const stored = state.layoutPositions?.[id];
  const x = group ? Number(group.dataset.layoutX) : stored?.x;
  const y = group ? Number(group.dataset.layoutY) : stored?.y;
  if (forcePosition || document.activeElement !== el.layoutXInput) el.layoutXInput.value = Number.isFinite(x) ? String(Math.round(x * 1000) / 10) : "0";
  if (forcePosition || document.activeElement !== el.layoutYInput) el.layoutYInput.value = Number.isFinite(y) ? String(Math.round(y * 1000) / 10) : "0";
  for (const key of ["layoutXInput", "layoutYInput", "layoutPresetSelect", "applyLayoutPresetButton"]) el[key].disabled = !group;
  el.layoutPositionHelp.textContent = group
    ? `Positions use the ${names[id]}'s top-left corner. Choose Arrange map to drag it, or enter percentages.`
    : `Show the ${names[id]} on the map before positioning it. Check the legend toggle or add export text.`;
  el.resetLayoutButton.disabled = !Object.keys(state.layoutPositions || {}).length;
}

function dismissStartChoices() {
  workspaceUi.startDismissed = true;
  if (el.startChoices) el.startChoices.hidden = true;
}

function setActivePanel(name, { open = true, focus = false } = {}) {
  if (!["places", "data", "appearance", "design", "export"].includes(name)) return;
  if (open && name !== "places") dismissStartChoices();
  if (!workspaceUi.isOpen) workspaceUi.returnFocus = document.activeElement;
  if (name === "appearance" && typeof inspectorActive === "function" && inspectorActive()) {
    // Studio always shows the style beside the map, so asking for it only puts the place card away.
    workspaceUi.editorOpen = false; updateWorkspacePanel();
    if (focus) document.querySelector("#panel-appearance select, #panel-appearance button")?.focus();
    return;
  }
  if (name !== workspaceUi.activePanel && el.pagePreviewInput) {
    // Exports copy the visible frame, so the export panel shows the map at the page's own shape.
    workspaceUi.pagePreview = el.pagePreviewInput.checked = typeof layoutShowsPage === "function" ? layoutShowsPage(name) : name === "export" || name === "design";
    updatePagePreview();
  }
  workspaceUi.activePanel = name;
  workspaceUi.editorOpen = false;
  workspaceUi.isOpen = open;
  updateWorkspacePanel();
  if (typeof setDesignMode === "function") setDesignMode(name === "design");
  if (focus) el.controlsPanel.querySelector(`#panel-${name} input, #panel-${name} select, #panel-${name} button`)?.focus();
}

function showPlaceEditor() {
  if (workspaceUi.focusMap && !window.matchMedia("(max-width: 900px)").matches && typeof setMapFocus === "function") setMapFocus(false);
  if (!workspaceUi.isOpen) workspaceUi.returnFocus = document.activeElement;
  workspaceUi.editorOpen = true;
  workspaceUi.isOpen = true;
  updateWorkspacePanel();
  // Keep map selection usable by keyboard; move focus out of the SVG before it is redrawn.
  // On small screens, focusing the field would open the on-screen keyboard over the details.
  (window.matchMedia("(max-width: 900px)").matches ? el.backToControlsButton : el.selectedPlaceValue).focus();
}

function closeWorkspacePanel() {
  workspaceUi.isOpen = false;
  updateWorkspacePanel();
  const fallback = document.querySelector(`.mobile-taskbar [data-open-panel="${workspaceUi.activePanel}"]`);
  const previous = workspaceUi.returnFocus;
  (previous?.isConnected && previous.getClientRects().length && !previous.closest("[inert]") ? previous : fallback)?.focus();
}

function updateWorkspacePanel() {
  const mobile = window.matchMedia("(max-width: 900px)").matches;
  const modal = mobile && workspaceUi.isOpen;
  el.controlsPanel.dataset.open = String(workspaceUi.isOpen);
  el.controlsPanel.setAttribute("role", modal ? "dialog" : "complementary");
  el.controlsPanel.setAttribute("aria-labelledby", "panelHeading");
  if (modal) el.controlsPanel.setAttribute("aria-modal", "true"); else el.controlsPanel.removeAttribute("aria-modal");
  el.controlsPanel.inert = (mobile && !workspaceUi.isOpen) || (!mobile && workspaceUi.focusMap);
  for (const node of document.querySelectorAll(".appbar, .workspace, .mobile-taskbar")) {
    if (modal) {
      if (!workspaceBackgroundInert.has(node)) workspaceBackgroundInert.set(node, Boolean(node.inert));
      node.inert = true;
    } else if (workspaceBackgroundInert.has(node)) {
      node.inert = workspaceBackgroundInert.get(node);
      workspaceBackgroundInert.delete(node);
    }
  }
  el.panelBackdrop.hidden = !modal;
  el.placeEditor.hidden = !workspaceUi.editorOpen;
  el.panelHeading.textContent = workspaceUi.editorOpen && !(typeof inspectorActive === "function" && inspectorActive()) ? "Edit place" : ({ places: "Places", data: "Data", appearance: "Style", design: "Design", export: "Export" })[workspaceUi.activePanel];
  document.querySelectorAll("[data-panel]").forEach((tab) => {
    const beside = typeof inspectorActive === "function" && inspectorActive();
    const active = (beside || !workspaceUi.editorOpen) && tab.dataset.panel === workspaceUi.activePanel;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = tab.dataset.panel === workspaceUi.activePanel ? 0 : -1;
    document.getElementById(`panel-${tab.dataset.panel}`).hidden = beside && tab.dataset.panel === "appearance" ? workspaceUi.editorOpen : !active;
  });
  if (typeof syncLayoutPanels === "function") syncLayoutPanels();
  document.querySelectorAll("[data-open-panel]").forEach((button) => {
    button.setAttribute("aria-expanded", String(modal && button.dataset.openPanel === workspaceUi.activePanel));
  });
}

function resetWorkspaceEdits() {
  if (typeof resetMapEditing === "function") resetMapEditing();
  workspaceUi.categoryPaint = false;
  workspaceUi.activeCategoryId = state.categoryGroups[0]?.id || "";
  workspaceUi.drafts.clear();
  workspaceUi.observedSelection = null;
  workspaceUi.editorOpen = false;
}

function joinHasCsvValue(code) { return code && state.importedRows.some((row) => normalizeCode(row[state.keyColumn]) === code); }

function confirmDataReplacement({ project = false } = {}) {
  const projectWork = project && Object.keys(PROJECT_STATE_DEFAULTS).some((key) => key !== "camera" && JSON.stringify(state[key]) !== JSON.stringify(PROJECT_STATE_DEFAULTS[key]));
  if (!state.importedRows.length && !Object.keys(state.placeOverrides).length && !workspaceUi.drafts.size && !projectWork) return Promise.resolve(true);
  el.replaceDialogText.textContent = project
    ? "This replaces your current map, including categories, statistics, layout and place edits. Save your project first to keep applied edits; unfinished fields are not saved."
    : "This replaces your imported statistics and place edits. Categories are kept. Save your project first to keep applied edits; unfinished fields are not saved.";
  return new Promise((resolve) => {
    el.replaceDataDialog.addEventListener("close", () => resolve(el.replaceDataDialog.returnValue === "replace"), { once: true });
    el.replaceDataDialog.returnValue = "cancel";
    el.replaceDataDialog.showModal();
  });
}

function getAreaOptionsIndex() {
  const scopes = getScopes(), features = state.boundarySource === "generated" ? generatedAdminFeatures : ADMIN_FEATURES;
  if (areaOptionsIndex?.scopes === scopes && areaOptionsIndex.features === features) return areaOptionsIndex;
  const byCode = new Map(), scopeByCode = new Map(scopes.map((scope) => [`${scope.type}:${scope.code}`, scope]));
  for (const feature of features) if (!byCode.has(feature.code)) byCode.set(feature.code, feature);
  const parents = new Map();
  for (const scope of scopes) {
    const feature = byCode.get(scope.code);
    const province = scope.type === "city" && feature?.provinceCode && !["highly_urbanized_city", "independent_component_city"].includes(feature.adminType)
      ? scopeByCode.get(`province:${feature.provinceCode}`) : null;
    parents.set(scope.id, scope.type === "country" ? null : scope.type === "region" ? "PH"
      : province?.id || scopeByCode.get(`region:${feature?.regionCode}`)?.id || "PH");
  }
  areaOptionsIndex = { scopes, features, parents, entries: scopes.map((scope) => ({ scope, query: `${scope.name} ${scope.code || ""}`.toLowerCase() })) };
  return areaOptionsIndex;
}

function scopeParentId(scope) { return getAreaOptionsIndex().parents.get(scope.id) ?? null; }

function filterAreaOptions() {
  const index = getAreaOptionsIndex(), scope = getScope(), query = el.areaFilterInput.value.trim().toLowerCase();
  if (index.lastScope === scope && index.lastQuery === query) return;
  const parent = index.parents.get(scope.id);
  const options = index.entries.filter(({ scope: item, query: text }) => item.id === "PH" || item.id === scope.id || item.id === parent ||
    (query ? text.includes(query) : scope.parts ? scope.parts.includes(item) : index.parents.get(item.id) === scope.id)).map(({ scope: item }) => item);
  // ponytail: cap search suggestions at 80; place search and parent navigation reach the remaining areas.
  const matches = options.filter((item) => item.id !== "PH" && item.id !== scope.id && item.id !== parent).slice(0, 80);
  const shown = options.filter((item) => item.id === "PH" || item.id === scope.id || item.id === parent).concat(matches);
  if (el.areaHelp) el.areaHelp.textContent = query && !index.entries.some((item) => item.query.includes(query))
    ? "No matching areas. Try another name or use Search places."
    : options.length > shown.length ? "Showing the first 80 matching areas. Narrow the search to find more."
      : "Area limits which places appear. Map level chooses the boundaries shown.";
  el.scopeSelect.innerHTML = shown.map((item) => `<option value="${escapeAttr(item.id)}">${escapeHtml(item.type === "country" ? item.name : `${levelLabel(item.type)} · ${item.name}`)}</option>`).join("");
  if (typeof groupId === "function" && state.boundarySource === "generated") {
    const extra = [...Object.keys(AREA_GROUPS).map((name) => [groupId(AREA_GROUPS[name]), name]), ...(scope.parts && !groupName(scope.id) ? [[scope.id, scope.name]] : [])];
    el.scopeSelect.querySelector("option")?.insertAdjacentHTML("afterend", extra.map(([id, name]) => `<option value="${escapeAttr(id)}">${escapeHtml(name)}</option>`).join(""));
  }
  el.scopeSelect.value = scope.id;
  index.lastScope = scope;
  index.lastQuery = query;
}

function syncExportFormatControls() {
  if (!el.exportFormatSelect) return;
  const format = el.exportFormatSelect.value || "png", html = format === "html";
  el.downloadMapButton.textContent = `Download ${html ? "web page" : format.toUpperCase()}`;
  if (el.exportFormatHelp) el.exportFormatHelp.textContent = ({
    png: `Best for slides, docs and sharing. Background is currently ${state.transparent ? "transparent" : "solid"} (depends on your map settings).`,
    jpeg: "Best for smaller photo-style files and web uploads. Always uses a solid background color.",
    svg: "Best for print, reports and design tools. Vector shapes and text scale sharply at any size.",
    html: "Best for sharing hover details, zoom and a data table in one file. Opens offline in any browser; exports one map at a time."
  })[format] || "";
  if (el.batchFormatHelp) el.batchFormatHelp.textContent = html
    ? "Not available for Interactive web page. Choose PNG, JPEG or SVG above to download an area ZIP; web pages export one map at a time."
    : `Uses ${format === "svg" ? "SVG" : format.toUpperCase()} selected above. One map per area, saved in a single ZIP.`;
  if (typeof syncExportBusyState === "function") syncExportBusyState();
  else if (el.batchExportButton && el.batchScopesSelect) el.batchExportButton.disabled = html || !el.batchScopesSelect.children.length;
}

function renderWorkspace(join, features) {
  syncCategoryControls(features);
  if (document.activeElement !== el.projectNameInput) el.projectNameInput.value = state.projectName;
  updateBoundaryDetailStatus();
  if (typeof syncProjectWorkspace === "function") syncProjectWorkspace();
  el.dataColumns.hidden = !state.columns.length;
  el.importReviewDetails.hidden = !state.columns.length;
  el.dataKindNotice.textContent = /illustrative|sample values/i.test(state.sourceNote)
    ? "Illustrative sample numbers, not population observations. Applied place edits take priority."
    : state.builtInData && typeof builtInDataset === "function" ? statisticsFailed ? "The official numbers could not be loaded. Check your connection and choose them again." : `${builtInDataset()?.note || ""} Place edits take priority.`
    : state.columns.length ? "Statistics and optional annotations from your CSV. Applied place edits take priority; missing is not zero."
      : "Start with the built-in 2024 population, or add your own statistics. Missing is not zero.";
  el.thresholdsField.hidden = state.classification !== "custom";
  el.binsField.hidden = !["equal", "quantile", "natural"].includes(state.classification);
  el.classificationHelp.textContent = ({ equal: "Split the value range into equally sized intervals. One very large value can push most places into a single color.", quantile: "Put a similar number of places in each color group.", natural: "Group similar values by minimizing within-group variation (Jenks). Equal values stay together.",
    continuous: "Blend colors gradually from low to high values.", highlight: "Highlight places that have a statistic.", custom: "Enter the values where one color group ends and the next begins." })[state.classification];
  renderCustomizationControls(features, join);
  if (customizationScale.twoSided) el.classificationHelp.textContent = "Two-sided colors use equal steps with zero in the middle.";
  const started = state.builtInData || state.columns.length || state.mapMode === "categories" || Object.keys(state.placeOverrides).length || Object.keys(state.placeCategories).length;
  el.startChoices.hidden = workspaceUi.startDismissed || Boolean(started) || state.generatedBoundaryStatus !== "ready";
  el.rateField.hidden = state.mapMode === "categories";
  el.labelSizeField.hidden = state.labelMode === "none";
  el.legendDetails.hidden = !state.showMapLegend;
  syncExportFormatControls();
  const size = Object.entries(PAGE_SIZES).find(([, [width, height]]) => width === state.exportWidth && height === state.exportHeight)?.[0] || "custom";
  if (el.exportSizeSelect.value !== "custom" || size === "custom") el.exportSizeSelect.value = size;
  el.customExportSize.hidden = el.exportSizeSelect.value !== "custom";
  el.widerAreaButton.hidden = state.scopeId === "PH";
  el.clearSelectionButton.hidden = !state.selectedCode;
  const unavailable = state.boundarySource === "generated" && (state.generatedBoundaryStatus === "error" || (state.level === "barangay" && failedBarangayScopes.has(barangayScopeKey())));
  const loading = state.boundarySource === "generated" && (state.generatedBoundaryStatus === "loading" || (state.level === "barangay" && loadingBarangayScopes.has(barangayScopeKey())));
  el.mapStage.setAttribute("aria-busy", String(loading));
  el.mapStatus.textContent = loading ? "Loading boundaries…" : unavailable ? "Boundaries unavailable. Open boundary details to retry."
    : !features.length ? "No mapped places in this area. Choose a wider area or check boundary details."
    : state.mapMode === "categories" ? `${new Set(features.map((feature) => feature.code)).size.toLocaleString()} places · ${el.categoryStatus.textContent}`
    : `${new Set(features.map((feature) => feature.code)).size.toLocaleString()} places · ${join.valueByCode.size ? `${join.valueByCode.size.toLocaleString()} with statistics` : "No statistics shown. Import a CSV or edit a place."}`;
  if (workspaceUi.observedSelection !== state.selectedCode) {
    workspaceUi.observedSelection = state.selectedCode;
    if (state.selectedCode) showPlaceEditor(); else workspaceUi.editorOpen = false;
  }
  updateWorkspacePanel();
  syncLayoutControls();
  if (typeof syncMapEditingControls === "function") syncMapEditingControls(features);
  if (typeof syncPresentationControls === "function") syncPresentationControls(features, join);
  if (typeof syncLookControls === "function") syncLookControls(features);
  if (typeof syncPointControls === "function") syncPointControls();
  if (typeof syncLayouts === "function") syncLayouts(join, features);
}

function updateBoundaryDetailStatus() {
  if (!el.sourceStatus) return;
  el.sourceStatus.textContent = state.boundarySource === "generated"
    ? `Places: ${state.boundaryMetadata.snapshot ? new Date(`${state.boundaryMetadata.snapshot}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }) : "dated source"} · Borders are approximate` : "Demonstration shapes · Not real boundaries";
  if (state.boundarySource !== "generated" || state.level !== "barangay") return;
  const key = barangayScopeKey(), detail = generatedBarangayDetailStatus.get(key);
  const progress = generatedBarangayDetailProgress.get(key), viewport = viewportBoundaryDetailStatus();
  el.sourceStatus.textContent += detail === "loading" ? ` · Loading detail${progress ? ` ${progress.completed}/${progress.total}` : ""}…`
    : detail === "original" ? " · Detailed borders"
    : detail === "fallback" ? " · Detail unavailable; overview shown"
    : viewport.total ? ` · ${viewport.loaded === viewport.total ? "Detailed borders" : `Partial detail ${viewport.loaded}/${viewport.total}`}${viewport.loading ? " · Loading…" : viewport.failed ? " · Some detail unavailable" : ""}`
    : " · Overview borders";
}
