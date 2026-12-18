"use strict";

// Design items are layout items like the title and legend, so dragging, arrow keys, saving and exporting already work for them.
const DESIGN_TYPES = { text: "Text", number: "Big number", list: "Top places", facts: "Fact box", box: "Rectangle", circle: "Circle", line: "Line", picture: "Picture" };
const DESIGN_LIMIT = 40, PICTURE_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const DESIGN_DEFAULTS = { text: { text: "Your text", size: 22, color: "#20231f" }, number: { source: "total", text: "", size: 40, color: "#1f7a6d" }, list: { source: "top", text: "", size: 12, count: 5, color: "#1f7a6d" },
  facts: { text: "", size: 12, color: "#1f7a6d" }, box: { width: 200, height: 90, color: "#dfe9e6" }, circle: { width: 90, height: 90, color: "#f2b632" }, line: { width: 200, height: 3, color: "#20231f" }, picture: { width: 160, height: 120 } };

function validateDesignItems(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set(), items = [];
  let pictures = 0;
  for (const raw of value.slice(0, DESIGN_LIMIT)) {
    if (!raw || typeof raw !== "object" || !Object.hasOwn(DESIGN_TYPES, raw.type) || !/^item-[1-9]\d{0,5}$/.test(raw.id) || ids.has(raw.id)) continue;
    const item = { id: raw.id, type: raw.type, ...DESIGN_DEFAULTS[raw.type] };
    if (typeof raw.text === "string" && "text" in item) item.text = raw.text.slice(0, 1000);
    if (typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color)) item.color = raw.color.toLowerCase();
    if (["total", "highest", "lowest", "middle", "top", "bottom"].includes(raw.source) && "source" in item) item.source = raw.source;
    for (const [key, min, max] of [["size", 6, 160], ["width", 4, 1500], ["height", 1, 1500], ["count", 1, 15]]) if (key in item && Number.isFinite(raw[key])) item[key] = clamp(raw[key], min, max);
    if (item.type === "picture") {
      if (typeof raw.picture !== "string" || raw.picture.length > 1_500_000 || !PICTURE_PATTERN.test(raw.picture) || (pictures += raw.picture.length) > 6_000_000) continue;
      item.picture = raw.picture;
    }
    ids.add(item.id); items.push(item);
  }
  return items;
}

function designInk(color) { return relativeLuminance(hexToChannels(color)) > 0.4 ? "#20231f" : "#ffffff"; }

// Draws one item in screen pixels and returns its size; the caller scales it to the map.
function drawDesignItem(item, group) {
  const font = "Segoe UI, Arial, sans-serif", estimate = (text, size) => String(text).length * size * 0.58;
  const text = (content, x, y, size, fill, extra = {}) => { const node = createSvgElement("text", { x, y, "font-size": size, "font-family": font, fill, ...extra }); node.textContent = content; group.appendChild(node); };
  const shape = (tag, attributes) => group.appendChild(createSvgElement(tag, attributes));
  const { size, color, width, height } = item, ink = state.layoutTextColor;
  if (item.type === "box" || item.type === "line") { shape("rect", { x: 0, y: 0, width, height, rx: item.type === "box" ? 8 : 0, fill: color }); return { width, height }; }
  if (item.type === "circle") { shape("ellipse", { cx: width / 2, cy: height / 2, rx: width / 2, ry: height / 2, fill: color }); return { width, height }; }
  if (item.type === "picture") { shape("image", { href: item.picture, x: 0, y: 0, width, height, preserveAspectRatio: "xMidYMid meet" }); return { width, height }; }
  if (item.type === "text") {
    const lines = item.text.split(/\r?\n/);
    lines.forEach((line, index) => text(line, 0, size * (1 + index * 1.25), size, color, { "font-weight": 700 }));
    return { width: Math.max(size, ...lines.map((line) => estimate(line, size))), height: lines.length * size * 1.25 };
  }
  const ranked = state.mapMode === "categories" ? [] : rankedPlaces();
  if (item.type === "number") {
    const facts = new Map(quickFacts(ranked)), pick = item.source === "highest" || (item.source === "total" && !facts.has("Total")) ? ranked[0] : item.source === "lowest" ? ranked.at(-1) : null;
    const value = pick ? statisticText(pick.value) : facts.get(item.source === "middle" ? "Middle place" : "Total") || "No data";
    const label = item.text || (pick ? `${item.source === "lowest" ? "Lowest" : "Highest"}: ${pick.name}` : item.source === "total" ? `Total ${state.statisticLabel.toLowerCase()}` : "Middle place");
    text(value, 0, size, size, color, { "font-weight": 800 }); text(label, 0, size * 1.45, size * 0.34, ink);
    return { width: Math.max(estimate(value, size), estimate(label, size * 0.34)), height: size * 1.6 };
  }
  const list = item.type === "list", rows = list ? (item.source === "bottom" ? ranked.slice(-item.count).reverse() : ranked.slice(0, item.count)).map((place) => [place.name, statisticText(place.value), place.value]) : quickFacts(ranked);
  const title = item.text || (list ? `${item.source === "bottom" ? "Lowest" : "Highest"}: ${state.statisticLabel}` : "Quick facts"), body = rows.length ? rows : [["No numbers on the map yet", ""]];
  const boxWidth = Math.max(size * 18, estimate(title, size * 1.15) + size * 2, ...body.map(([name, value]) => estimate(name, size) + estimate(value, size) + size * 4)), rowHeight = size * (list ? 2.1 : 1.7), boxHeight = size * 3.2 + body.length * rowHeight;
  shape("rect", { x: 0, y: 0, width: boxWidth, height: boxHeight, rx: size * 0.6, fill: list ? state.legendBackgroundColor : color, "fill-opacity": list ? state.legendBackgroundOpacity : 1 });
  const onBox = list ? state.legendTextColor : designInk(color), largest = Math.max(1e-9, ...rows.map((row) => Math.abs(row[2] || 0)));
  text(title, size, size * 1.9, size * 1.15, onBox, { "font-weight": 800 });
  body.forEach(([name, value, amount], index) => {
    const y = size * 3.4 + index * rowHeight;
    text(name, size, y, size, onBox); text(value, boxWidth - size, y, size, onBox, { "text-anchor": "end", "font-weight": 700 });
    if (list && Number.isFinite(amount)) shape("rect", { x: size, y: y + size * 0.4, width: (boxWidth - size * 2) * Math.abs(amount) / largest, height: size * 0.35, rx: size * 0.15, fill: color });
  });
  return { width: boxWidth, height: boxHeight };
}

function renderDesignItems(viewBox, target) {
  // Sizes are fractions of the page, so a design looks the same on a phone, a large screen and in exports.
  const unit = viewBox[2] / 400;
  state.designItems.forEach((item, index) => {
    const group = createSvgElement("g", {}), inner = createSvgElement("g", { transform: `scale(${unit})` });
    const size = drawDesignItem(item, inner);
    group.appendChild(inner);
    addLayoutItem(item.id, group, viewBox, target, { width: size.width * unit, height: size.height * unit }, { x: 0.08 + index % 5 * 0.04, y: 0.2 + index % 5 * 0.05 });
  });
}

function isDesignItem(id) { return state.designItems?.some((item) => item.id === id); }
function designItemName(id) { const item = state.designItems.find((entry) => entry.id === id); return item ? DESIGN_TYPES[item.type].toLowerCase() : id; }

function addDesignItem(type, values = {}, position = null) {
  if (state.designItems.length >= DESIGN_LIMIT) { el.designStatus.textContent = `A map can hold ${DESIGN_LIMIT} items.`; return null; }
  const id = `item-${Math.max(0, ...state.designItems.map((item) => Number(item.id.slice(5)))) + 1}`;
  state.designItems.push({ id, type, ...DESIGN_DEFAULTS[type], ...values });
  if (position) state.layoutPositions[id] = position;
  layoutEditor.selected = id;
  return id;
}

function removeDesignItem(id) {
  state.designItems = state.designItems.filter((item) => item.id !== id);
  delete state.layoutPositions[id];
  layoutEditor.selected = state.designItems.at(-1)?.id || "legend";
  render(); syncDesignControls(true);
}

const DESIGN_LAYOUTS = {
  infographic: { style: "infographic", items: [["number", { source: "total" }, { x: 0.05, y: 0.13 }], ["facts", { size: 9 }, { x: 0.05, y: 0.76 }], ["list", { source: "top", size: 8 }, { x: 0.56, y: 0.1 }]], legend: { x: 0.05, y: 0.36 } },
  poster: { style: "poster", items: [["number", { source: "highest", color: "#f2b632" }, { x: 0.05, y: 0.13 }], ["list", { source: "top", size: 8, color: "#f2b632" }, { x: 0.56, y: 0.1 }]], legend: { x: 0.05, y: 0.36 } },
  social: { style: "sea", width: 1600, height: 1600, items: [["number", { source: "highest", size: 34, color: "#0b4f6c" }, { x: 0.05, y: 0.14 }], ["list", { source: "top", count: 3, size: 8, color: "#0b4f6c" }, { x: 0.56, y: 0.04 }]], legend: { x: 0.05, y: 0.42 } }
};

function applyDesignLayout(name) {
  const layout = DESIGN_LAYOUTS[name];
  if (!layout) return;
  Object.assign(state, JSON.parse(JSON.stringify(STYLE_TEMPLATES[layout.style])), { exportWidth: layout.width || 1600, exportHeight: layout.height || 2000, designItems: [], layoutPositions: { legend: layout.legend }, showLayoutText: true });
  for (const [type, values, position] of layout.items) addDesignItem(type, values, position);
  mapViewBox = null;
  updatePagePreview(); render();
  // Leave the top and left of the page free for the headline and legend.
  const [x, y, width, height] = mapViewBox;
  mapViewBox = [x - width * 0.13, y - height * 0.15, width * 1.15, height * 1.15];
  render(); syncDesignControls(true);
  el.designStatus.textContent = "Layout applied. Drag anything to move it. Undo brings the earlier design back.";
}

async function readPicture(file) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20_000_000) throw new Error("Choose a PNG, JPEG or WebP picture smaller than 20 MB.");
  const bitmap = await createImageBitmap(file), scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const picture = canvas.toDataURL("image/webp", 0.88);
  if (picture.length > 1_500_000 || !PICTURE_PATTERN.test(picture)) throw new Error("This picture is too detailed. Try a smaller one.");
  return { picture, width: 160, height: Math.round(160 * canvas.height / canvas.width) };
}

function bindDesignControls() {
  for (const id of ["designStatus", "designEditor", "designTextField", "designTextInput", "designSourceField", "designSourceSelect", "designSizeField", "designSizeInput", "designWidthField", "designWidthInput", "designHeightField", "designHeightInput", "designColorField", "designColorInput", "designItemList", "designPictureInput"]) el[id] = document.getElementById(id);
  document.getElementById("designLayouts").addEventListener("click", (event) => { if (event.target.dataset.layout) applyDesignLayout(event.target.dataset.layout); });
  document.getElementById("designAdd").addEventListener("click", (event) => { if (event.target.dataset.add && addDesignItem(event.target.dataset.add)) { render(); syncDesignControls(true); } });
  el.designPictureInput.addEventListener("change", async () => {
    const file = el.designPictureInput.files[0];
    if (!file) return;
    try { if (addDesignItem("picture", await readPicture(file))) { render(); syncDesignControls(true); } } catch (error) { el.designStatus.textContent = error.message; }
    el.designPictureInput.value = "";
  });
  for (const [id, key] of [["designTextInput", "text"], ["designSourceSelect", "source"], ["designSizeInput", "size"], ["designWidthInput", "width"], ["designHeightInput", "height"], ["designColorInput", "color"]]) el[id].addEventListener("input", () => {
    const item = state.designItems.find((entry) => entry.id === layoutEditor.selected), value = el[id].value;
    if (!item) return;
    if (["size", "width", "height"].includes(key)) { if (!(Number(value) > 0)) return; item[key] = clamp(Number(value), key === "height" ? 1 : 4, key === "size" ? 160 : 1500); } else item[key] = value;
    renderNavigationLayout();
  });
  const order = (amount) => {
    const index = state.designItems.findIndex((item) => item.id === layoutEditor.selected), next = index + amount;
    if (index < 0 || next < 0 || next >= state.designItems.length) return;
    [state.designItems[index], state.designItems[next]] = [state.designItems[next], state.designItems[index]];
    renderNavigationLayout(); syncDesignControls();
  };
  document.getElementById("designForwardButton").addEventListener("click", () => order(1));
  document.getElementById("designBackwardButton").addEventListener("click", () => order(-1));
  document.getElementById("designRemoveButton").addEventListener("click", () => removeDesignItem(layoutEditor.selected));
  document.getElementById("designCopyButton").addEventListener("click", () => {
    const { id, type, ...values } = state.designItems.find((item) => item.id === layoutEditor.selected) || {}, at = state.layoutPositions[id];
    if (id && addDesignItem(type, values, at ? { x: at.x + 0.03, y: at.y + 0.03 } : null)) { render(); syncDesignControls(true); }
  });
  el.designItemList.addEventListener("click", (event) => { if (event.target.dataset.item) selectLayoutItem(event.target.dataset.item); });
  el.mapSvg.addEventListener("keydown", (event) => { if (layoutEditor.enabled && ["Delete", "Backspace"].includes(event.key) && isDesignItem(layoutEditor.selected)) { event.preventDefault(); removeDesignItem(layoutEditor.selected); queueProjectSession(); } });
}

function setDesignMode(enabled) {
  if (!el.designItemList || layoutEditor.design === enabled) return;
  layoutEditor.design = layoutEditor.enabled = enabled;
  if (enabled) { setMapEditingTool("inspect"); hideTooltip(); }
  renderNavigationLayout(); syncLayoutControls(); syncDesignControls();
}

function syncDesignControls(force = false) {
  if (!el.designItemList) return;
  const item = state.designItems.find((entry) => entry.id === layoutEditor.selected);
  el.designEditor.hidden = !item;
  if (item) for (const [field, input, key] of [["designTextField", "designTextInput", "text"], ["designSourceField", "designSourceSelect", "source"], ["designSizeField", "designSizeInput", "size"], ["designWidthField", "designWidthInput", "width"], ["designHeightField", "designHeightInput", "height"], ["designColorField", "designColorInput", "color"]]) {
    el[field].hidden = !(key in item);
    if (key === "source") el[input].innerHTML = (item.type === "list" ? [["top", "Highest places"], ["bottom", "Lowest places"]] : [["total", "Total"], ["highest", "Highest place"], ["lowest", "Lowest place"], ["middle", "Middle place"]]).map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
    if (key in item && (force || document.activeElement !== el[input])) el[input].value = item[key];
  }
  el.designTextInput.placeholder = item && item.type !== "text" ? "Automatic heading" : "";
  el.designItemList.innerHTML = state.designItems.map((entry) => `<button type="button" data-item="${entry.id}" aria-pressed="${entry === item}">${escapeHtml(DESIGN_TYPES[entry.type])}${entry.text ? `: ${escapeHtml(entry.text.slice(0, 24))}` : ""}</button>`).join("");
}

function bindLookControls() {
  for (const id of ["builtInDataSelect", "quickFacts", "quickFactsDetails", "view3dSelect", "view3dOptions", "view3dTurnInput", "view3dTiltInput", "view3dHeightInput", "view3dStatus", "landShadowInput", "colorNeighborsButton"]) el[id] = document.getElementById(id);
  el.builtInDataSelect.addEventListener("change", () => { if (el.builtInDataSelect.value) showBuiltInData(el.builtInDataSelect.value); });
  el.view3dSelect.addEventListener("change", () => { state.view3d = el.view3dSelect.value; setMapEditingTool("inspect"); mapViewBox = null; render(); });
  for (const [id, key] of [["view3dTurnInput", "view3dTurn"], ["view3dTiltInput", "view3dTilt"], ["view3dHeightInput", "view3dHeight"]]) el[id].addEventListener("input", () => { state[key] = Number(el[id].value); mapViewBox = null; render(); });
  el.landShadowInput.addEventListener("change", () => { state.landShadow = el.landShadowInput.checked; render(); });
  el.colorNeighborsButton.addEventListener("click", colorNeighbors);
  bindDesignControls();
}

function syncLookControls(features) {
  if (!el.view3dSelect) return;
  el.builtInDataSelect.value = state.rate === "none" ? state.builtInData : "";
  el.view3dSelect.value = state.view3d; el.view3dOptions.hidden = state.view3d === "flat";
  for (const key of ["view3dTurn", "view3dTilt", "view3dHeight"]) el[`${key}Input`].value = state[key];
  el.view3dStatus.textContent = state.view3d === "flat" ? "" : features.length > VIEW_3D_LIMIT ? "Too many places for 3D, so the map is shown flat. Choose one area or a wider map level."
    : state.view3d === "raised" ? "" : state.mapMode === "categories" ? "Heights need numbers. Set Map colors to Statistics." : "Taller means a higher number, on a square-root scale. Tall places can hide others; color still shows the exact group.";
  el.landShadowInput.checked = state.landShadow; el.landShadowInput.disabled = state.view3d !== "flat" || features.length > 3000;
  el.colorNeighborsButton.disabled = !features.length || features.length > VIEW_3D_LIMIT;
  const facts = state.mapMode === "categories" ? [] : quickFacts();
  el.quickFactsDetails.hidden = !facts.length;
  el.quickFacts.innerHTML = facts.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("");
  syncDesignControls();
}
