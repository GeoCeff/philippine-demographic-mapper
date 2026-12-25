"use strict";

// Three ways to arrange the same editor. Every control exists once and moves between them, so a map, its file and its exports never depend on the layout.
// Studio: tools on the left, style and the chosen place on the right. Guided: one step after another. Atlas: the map fills the window.
const LAYOUT_NAMES = ["studio", "guided", "atlas"], LAYOUT_STEPS = ["data", "places", "appearance", "design", "export"], STEP_NAMES = { data: "Data", places: "Places", appearance: "Style", design: "Design", export: "Export" };
const layoutUi = { name: "studio", table: null, step: 0, listed: "" };
const PLACE_LIST_LIMIT = 100;

function wideScreen() { return !window.matchMedia("(max-width: 900px)").matches; }
function inspectorActive() { return layoutUi.name === "studio" && window.matchMedia("(min-width: 1180px)").matches; }
// Studio and Guided frame the map as the page it will become. Atlas does so only while designing and exporting.
function layoutShowsPage(panel) { return ["design", "export"].includes(panel) || (wideScreen() && layoutUi.name !== "atlas"); }
function tableShown() { return wideScreen() && workspaceUi.activePanel === "data" && (layoutUi.table ?? layoutUi.name === "guided"); }

function arrangeLayout() {
  const byId = (id) => document.getElementById(id), wide = wideScreen(), guided = wide && layoutUi.name === "guided", scroll = byId("panelScroll"), tabs = el.taskTabs;
  const put = (node, parent, before = null) => { if (node.parentElement !== parent || (before && node.nextElementSibling !== before)) parent.insertBefore(node, before); };
  document.documentElement.dataset.layout = layoutUi.name;
  el.layoutSelect.value = layoutUi.name;
  if (inspectorActive()) { put(byId("panel-appearance"), byId("inspectorPanel")); put(el.placeEditor, byId("inspectorPanel")); if (workspaceUi.activePanel === "appearance") workspaceUi.activePanel = "places"; }
  else { put(byId("panel-appearance"), scroll, byId("panel-design")); put(el.placeEditor, scroll); }
  byId("inspectorPanel").hidden = !inspectorActive();
  byId("tab-appearance").hidden = inspectorActive();
  // The steps run across the top bar, and numbers come first.
  if (guided) put(tabs, document.querySelector(".appbar"), document.querySelector(".project-actions")); else put(tabs, document.querySelector(".panel-header"), el.closeControlsButton);
  if (guided) put(byId("tab-data"), tabs, byId("tab-places")); else put(byId("tab-places"), tabs, byId("tab-data"));
  workspaceUi.pagePreview = el.pagePreviewInput.checked = layoutShowsPage(workspaceUi.activePanel);
}

// Runs whenever the open panel changes.
function syncLayoutPanels() {
  if (!el.layoutSelect) return;
  const byId = (id) => document.getElementById(id), shown = tableShown(), view = byId("tableView"), body = byId("dataTableBody"), home = shown ? view : byId("dataTableDetails");
  view.hidden = !shown;
  if (body.parentElement !== home) { home.appendChild(body); renderLinkedDataTable(); }
  byId("dataTableDetails").hidden = shown;
  el.mapCanvas.inert = document.querySelector(".map-toolbar").inert = shown;
  el.openTableButton.hidden = !wideScreen();
  el.openTableButton.textContent = shown ? "Show the map" : "Show the full data table";
  const step = LAYOUT_STEPS.indexOf(workspaceUi.activePanel), bar = byId("stepBar");
  if (step !== layoutUi.step) { byId("panelScroll").style.setProperty("--from", `${step < layoutUi.step ? -14 : 14}px`); layoutUi.step = step; }
  bar.hidden = !(wideScreen() && layoutUi.name === "guided") || workspaceUi.editorOpen;
  el.stepBackButton.disabled = step <= 0;
  el.stepNextButton.hidden = step >= LAYOUT_STEPS.length - 1;
  el.stepNextButton.textContent = `Next: ${STEP_NAMES[LAYOUT_STEPS[step + 1]] || ""}`;
  LAYOUT_STEPS.forEach((name, index) => byId(`tab-${name}`).classList.toggle("is-done", index < step));
}

function changeLayout(name) {
  if (!LAYOUT_NAMES.includes(name)) return;
  layoutUi.name = name; layoutUi.table = null;
  arrangeLayout(); updateWorkspacePanel(); updatePagePreview(); syncSea();
}

// Around the map, Atlas continues the sea of the map itself.
function syncSea() {
  const { pageColor2, pageAngle } = state.page;
  if (basemapActive()) { el.mapStage.style.setProperty("--sea", BASEMAPS[state.page.basemap].tone); return; }
  el.mapStage.style.setProperty("--sea", state.transparent ? "var(--soft)" : pageColor2 ? `linear-gradient(${pageAngle + 90}deg, ${state.backgroundColor}, ${pageColor2})` : state.backgroundColor);
}

function renderPlaceList(join = renderedJoin, features = renderedFeatures) {
  if (!el.placeList || !join) return;
  const categories = state.mapMode === "categories", rawQuery = el.geographySearchInput.value, codeQuery = rawQuery.trim().toLowerCase(), query = normalizeGeographySearchKey(rawQuery), ranked = categories ? [] : rankedPlaces(features, join.valueByCode), byCode = new Map(features.map((feature) => [feature.code, feature])), seen = new Set(ranked.map((place) => place.code));
  const all = [...ranked.map(({ code }) => byCode.get(code)), ...[...byCode.values()].filter(({ code }) => !seen.has(code))];
  const found = codeQuery ? all.filter((feature) => matchesGeographySearch(feature, codeQuery, query)) : all, top = ranked.reduce((most, { value }) => Math.max(most, Math.abs(value)), 0);
  el.placeListSection.hidden = !features.length;
  document.getElementById("placeListTitle").textContent = codeQuery ? `${found.length.toLocaleString()} ${found.length === 1 ? "match" : "matches"}` : ranked.length ? "Highest first" : "Places";
  document.getElementById("placeListUnit").textContent = ranked.length ? activeMetricDetails().unit || "" : "";
  el.placeList.innerHTML = found.slice(0, PLACE_LIST_LIMIT).map((feature) => {
    const value = join.valueByCode.get(feature.code), known = Number.isFinite(value), group = categories && categoryForPlace(feature.code), parent = shortPlaceName(placeParents(feature).at(-1)?.[1], feature.regionCode), color = categories ? group?.color || state.missingColor : renderedScale ? getFeatureFill(feature, value, renderedScale) : state.missingColor;
    return `<li><button type="button" data-place="${escapeAttr(feature.code)}"${feature.code === state.selectedCode ? ' aria-current="true"' : ""}><i class="place-swatch" style="background:${escapeAttr(color)}"></i><span class="place-name">${escapeHtml(shortPlaceName(feature.name, feature.regionCode))}${parent ? `<small>${escapeHtml(parent)}</small>` : ""}</span><span class="place-number">${categories ? escapeHtml(group?.name || "") : known ? formatNumber(value) : ranked.length ? "No data" : ""}</span>${known && !categories ? `<i class="place-bar"><i style="width:${top ? Math.max(1, Math.abs(value) / top * 100) : 0}%;background:${escapeAttr(color)}"></i></i>` : ""}</button></li>`;
  }).join("");
  // New numbers or another area: the rows arrive again. Selecting and searching leave them still.
  const listed = [state.statisticLabel, state.rate, state.level, state.scopeId, state.mapMode].join();
  if (listed !== layoutUi.listed) { layoutUi.listed = listed; el.placeList.classList.add("is-fresh"); setTimeout(() => el.placeList.classList.remove("is-fresh"), 900); }
  document.getElementById("placeListNote").textContent = !found.length ? "No place on this map has that name. Pick a suggestion to look in other areas." : found.length > PLACE_LIST_LIMIT ? `Showing ${PLACE_LIST_LIMIT} of ${found.length.toLocaleString()}. Search to find the others.` : "";
}

function paintChoice(button, name, picture) {
  const label = document.createElement("span");
  // "Portrait · 1600 × 2000" becomes a name with a smaller line below it.
  const [title, detail] = name.split(" · ");
  label.textContent = title; button.type = "button";
  if (detail) { const small = document.createElement("small"); small.textContent = detail; label.append(small); }
  button.append(picture, label);
  return button;
}
// Pictures in place of a list of names. The list itself stays as the one control the rest of the app reads and sets.
const pictureLists = [];
function syncPictureLists() { for (const [group, select] of pictureLists) markChoice(group, select.value); }
function pictureList(select, className, pictureOf) {
  const group = document.createElement("div"), title = select.closest("label").querySelector("span").textContent;
  group.className = className; group.setAttribute("role", "group"); group.setAttribute("aria-label", title);
  for (const option of select.options) {
    if (!option.value) continue;
    const button = paintChoice(document.createElement("button"), option.textContent, pictureOf(option.value));
    button.dataset.choice = option.value;
    group.append(button);
  }
  group.addEventListener("click", (event) => { const button = event.target.closest("[data-choice]"); if (!button) return; commitStep(); select.value = button.dataset.choice; select.dispatchEvent(new Event("change")); });
  const heading = document.createElement("div"), caption = document.createElement("span");
  heading.className = "field"; caption.textContent = title; caption.setAttribute("aria-hidden", "true"); heading.append(caption, group);
  select.closest("label").hidden = true; select.closest("label").after(heading);
  pictureLists.push([group, select]); select.addEventListener("change", () => markChoice(group, select.value));
  return group;
}
function drawBlocks(blocks, look) {
  const svg = createSvgElement("svg", { viewBox: "0 0 80 50", "aria-hidden": "true" });
  for (const [x, y, width, height] of blocks) svg.append(createSvgElement("rect", { x, y, width, height, ...look }));
  return svg;
}
function markChoice(group, chosen) { for (const button of group.children) button.setAttribute("aria-pressed", String(button.dataset.choice === chosen)); }

function bindLayouts() {
  for (const id of ["layoutSelect", "openTableButton", "stepBackButton", "stepNextButton", "exportSizeSelect", "designPageSizeSelect", "placeListSection", "placeList", "waterStyles"]) el[id] = document.getElementById(id);
  const storageKey = "philippine-demographic-mapper.layout";
  try { const saved = window.localStorage.getItem(storageKey); if (LAYOUT_NAMES.includes(saved)) layoutUi.name = saved; } catch {}
  el.layoutSelect.addEventListener("change", () => {
    const name = el.layoutSelect.value;
    blendChange("layout", () => changeLayout(name));
    try { window.localStorage.setItem(storageKey, name); } catch {}
  });
  for (const width of ["(max-width: 900px)", "(min-width: 1180px)"]) window.matchMedia(width).addEventListener("change", () => changeLayout(layoutUi.name));
  const go = (by) => { setActivePanel(LAYOUT_STEPS[LAYOUT_STEPS.indexOf(workspaceUi.activePanel) + by]); document.getElementById("panelScroll").scrollTop = 0; document.getElementById(`tab-${workspaceUi.activePanel}`).focus(); };
  el.stepBackButton.addEventListener("click", () => go(-1)); el.stepNextButton.addEventListener("click", () => go(1));
  el.openTableButton.addEventListener("click", () => { layoutUi.table = !tableShown(); syncLayoutPanels(); });
  el.geographySearchInput.addEventListener("input", () => renderPlaceList());
  el.placeList.addEventListener("click", (event) => {
    const code = event.target.closest("[data-place]")?.dataset.place;
    if (!code) return;
    if (code === state.selectedCode) { showPlaceEditor(); return; }
    state.selectedCode = code; render();
  });

  for (const id of Object.keys(WATER_STYLES)) {
    const { sea, page } = waterSettings(id), button = paintChoice(document.createElement("button"), WATER_STYLES[id][0], lookPreview(`water-${id}`, { sea, page, land: ["#f3ecd9", "#eadfc4", "#f3ecd9", "#efe6cf"], border: "#b9ab87" }));
    button.dataset.choice = id; el.waterStyles.append(button);
  }
  el.waterStyles.addEventListener("click", (event) => { const button = event.target.closest("[data-choice]"); if (button) applyWater(button.dataset.choice); });
  const spread = (colors) => [4, 2, 1, 3, 0].map((step) => colors[Math.round(step / 4 * (colors.length - 1))]);
  pictureList(el.styleTemplateSelect, "look-choices", (id) => { const look = STYLE_TEMPLATES[id]; return lookPreview(`style-${id}`, { sea: look.backgroundColor, page: look.page, land: spread(look.customColors.length ? look.customColors : PALETTES[look.palette].colors), border: look.borderColor, ink: look.layoutTextColor }); });
  el.paletteChoices = pictureList(el.paletteSelect, "palette-choices", (id) => { const strip = document.createElement("i"); strip.className = "palette-strip"; strip.style.background = `linear-gradient(90deg, ${PALETTES[id].colors.map((color, index, { length }) => `${color} ${index / length * 100}% ${(index + 1) / length * 100}%`).join(", ")})`; return strip; });
  for (const select of [el.designPageSizeSelect, el.exportSizeSelect]) pictureList(select, "look-choices page-choices", (id) => {
    const [width, height] = PAGE_SIZES[id] || [4, 5], scale = 40 / Math.max(width, height);
    return drawBlocks([[40 - width * scale / 2, 25 - height * scale / 2, width * scale, height * scale]], PAGE_SIZES[id] ? {} : { "stroke-dasharray": "3 2" });
  });
  pictureList(el.themeSelect, "segments", () => "");
  const bar = [0, 0, 80, 7], blocks = { studio: [bar, [0, 7, 16, 43], [64, 7, 16, 43]], guided: [bar, [0, 7, 26, 43]], atlas: [[4, 4, 22, 6], [4, 13, 22, 33], [56, 4, 20, 6]] };
  pictureList(el.layoutSelect, "look-choices layout-choices", (id) => drawBlocks(blocks[id], { rx: id === "atlas" ? 2 : 0 }));
  // Three colors of your own, blended into the groups between them.
  el.ownColors = document.getElementById("ownColors");
  el.ownColors.addEventListener("input", () => { state.customColors = [...el.ownColors.querySelectorAll("input")].map((input) => input.value); state.reverseColors = false; render(); });
  const pictures = { startPopulationButton: ["reef", "density"], startCebuButton: ["ripples", "density"], startCityButton: ["chart", "emerald"], startImportButton: ["mist", "bay"], startCategoriesButton: ["paper", "okabeIto"] };
  for (const [id, [water, palette]] of Object.entries(pictures)) { const { sea, page } = waterSettings(water); document.getElementById(id).prepend(lookPreview(`start-${id}`, { sea, page, land: spread(PALETTES[palette].colors) })); }
  arrangeLayout();
}

function syncLayouts(join, features) {
  if (!el.layoutSelect) return;
  markChoice(el.waterStyles, state.page.basemap === "none" ? currentWater() : "");
  syncPictureLists();
  markChoice(el.paletteChoices, state.customColors?.length ? "" : state.palette);
  markChoice(el.basemapChoices, state.page.basemap);
  const own = state.customColors?.length ? state.customColors : PALETTES[state.palette].colors;
  el.ownColors.querySelectorAll("input").forEach((input, index) => { if (document.activeElement !== input) input.value = own[Math.round(index / 2 * (own.length - 1))]; });
  sayBasemap(); syncAreaMixer();
  syncSea();
  renderPlaceList(join, features);
}
