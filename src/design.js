"use strict";

// The page editor. Design items are layout items like the title and legend, so dragging, arrow keys, saving and exporting already work for them.

// Lines run from a callout to its place and are placed again whenever either of them moves.
function updateCalloutLines() {
  const lines = el.mapSvg.querySelector(".callout-lines");
  if (!lines || !mapLayoutViewBox) return;
  const [left, top, width, height] = mapLayoutViewBox, [x, y, boxWidth, boxHeight] = mapViewBox;
  lines.replaceChildren();
  for (const item of state.designItems) {
    const feature = item.type === "callout" && renderedPlace(item.place), box = feature && el.mapSvg.querySelector(`[data-layout-item="${item.id}"]`), metrics = box && layoutItemMetrics.get(box);
    if (!metrics) continue;
    const cache = cachedFeatureGeometry(feature);
    if (!Object.hasOwn(cache, "labelPoint")) cache.labelPoint = labelPointForFeature(feature);
    const across = (cache.labelPoint?.x - x) / boxWidth, down = (cache.labelPoint?.y - y) / boxHeight;
    if (!(across >= 0 && across <= 1 && down >= 0 && down <= 1)) continue;
    const end = { x: left + across * width, y: top + down * height }, unit = width / 400;
    lines.appendChild(createSvgElement("line", { x1: left + Number(box.getAttribute("data-layout-x")) * width + metrics.width / 2, y1: top + Number(box.getAttribute("data-layout-y")) * height + metrics.height / 2, x2: end.x, y2: end.y, stroke: item.color, "stroke-width": unit * 1.2, opacity: item.opacity }));
    lines.appendChild(createSvgElement("circle", { cx: end.x, cy: end.y, r: unit * 2.6, fill: item.color, stroke: "#ffffff", "stroke-width": unit * 0.7, opacity: item.opacity }));
  }
}

function pickCalloutPlace(feature) {
  const item = state.designItems.find((entry) => entry.id === layoutEditor.picking);
  if (!item || !feature) return false;
  layoutEditor.picking = null;
  item.place = feature.code;
  renderNavigationLayout(); selectLayoutItem(item.id);
  return true;
}

function isDesignItem(id) { return state.designItems?.some((item) => item.id === id); }
function designItemName(id) { const item = state.designItems.find((entry) => entry.id === id); return item ? (item.type === "shape" ? SHAPE_NAMES[item.shape] : item.type === "icon" ? `${ICON_NAMES[item.icon]} icon` : ITEM_TYPES[item.type].name).toLowerCase() : id; }
function selectedLayoutIds() { return [...new Set([layoutEditor.selected, ...layoutEditor.also])].filter(Boolean); }
function selectedItems() { const ids = selectedLayoutIds(); return state.designItems.filter((item) => ids.includes(item.id)); }
function groupMembers(id) { const group = state.designItems.find((item) => item.id === id)?.group; return group ? state.designItems.filter((item) => item.group === group && item.id !== id && !item.locked && !item.hidden).map((item) => item.id) : []; }

function showSelection() {
  const ids = selectedLayoutIds();
  el.mapSvg.querySelectorAll("[data-layout-item]").forEach((node) => node.classList.toggle("is-layout-selected", ids.includes(node.getAttribute("data-layout-item"))));
  syncLayoutControls(); syncDesignControls(true);
}

// Shift and a click adds an item to the selection, or takes it out again.
function toggleLayoutSelection(id) {
  const ids = selectedLayoutIds(), members = [id, ...groupMembers(id)], next = ids.includes(id) ? ids.filter((entry) => !members.includes(entry)) : [...ids, ...members];
  layoutEditor.selected = next[0] || ""; layoutEditor.also = next.slice(1);
  showSelection();
}

// Moves everything selected together, keeping the distances between items.
function moveSelection(id, position, starts) {
  const from = starts[id], dx = position.x - from.x, dy = position.y - from.y;
  for (const [other, start] of Object.entries(starts)) {
    const node = other !== id && el.mapSvg.querySelector(`[data-layout-item="${other}"]`), next = node && positionLayoutItem(node, { x: start.x + dx, y: start.y + dy });
    if (next) state.layoutPositions[other] = next;
  }
  moveLayoutItem(id, position);
}
function movableIds() { return selectedLayoutIds().filter((id) => !state.designItems.find((item) => item.id === id)?.locked); }
function layoutStarts(ids) {
  return Object.fromEntries(ids.map((id) => [id, el.mapSvg.querySelector(`[data-layout-item="${id}"]`)]).filter(([, node]) => node).map(([id, node]) => [id, { x: Number(node.getAttribute("data-layout-x")), y: Number(node.getAttribute("data-layout-y")) }]));
}

// Which handles an item has: "resize" keeps its shape or pulls both ways, "wide" and "tall" pull one side.
const HANDLES = { text: ["wide"], line: ["wide"], shape: ["wide", "tall"], picture: ["wide", "tall"], chart: ["wide", "tall"] };

// Handles have their own layer above everything, so items behind the map can be resized too.
function showItemHandles() {
  el.mapSvg.querySelectorAll(".item-handles").forEach((node) => node.remove());
  const item = layoutEditor.design && !layoutEditor.also.length && state.designItems.find((entry) => entry.id === layoutEditor.selected && !entry.locked), box = item && el.mapSvg.querySelector(`[data-layout-item="${item.id}"]`), metrics = box && layoutItemMetrics.get(box);
  if (!metrics) return;
  const pixel = metrics.viewBox[2] / Math.max(1, el.mapSvg.getBoundingClientRect().width) / metrics.fit, { x, y, width, height } = metrics.box, layer = createSvgElement("g", { class: "item-handles", "data-editor-only": "true", transform: box.getAttribute("transform") });
  const spots = { resize: [x + width, y + height], rotate: [x + width / 2, y - 20 * pixel], wide: [x + width, y + height / 2], tall: [x + width / 2, y + height] };
  // Handles on a small item shrink or go, so its middle can always be dragged.
  const reach = clamp(Math.min(width, height) * 0.35, 6 * pixel, 14 * pixel);
  for (const name of ["rotate", ...(HANDLES[item.type] || []).filter((side) => item.type === "line" || (side === "wide" ? height : width) > 34 * pixel && (side === "wide" ? width : height) > 40 * pixel), ...(item.type === "line" ? [] : ["resize"])]) {
    const [cx, cy] = spots[name], handle = createSvgElement("g", { "data-handle": name, "data-for": item.id });
    if (name === "rotate") handle.appendChild(createSvgElement("line", { x1: cx, y1: cy, x2: cx, y2: y, stroke: "#2563b0", "stroke-width": 1.5 * pixel }));
    handle.appendChild(createSvgElement("circle", { cx, cy, r: name === "rotate" ? 14 * pixel : reach, fill: "transparent" }));
    const [w, h] = name === "wide" ? [6, 14] : name === "tall" ? [14, 6] : [10, 10];
    handle.appendChild(createSvgElement(name === "rotate" ? "circle" : "rect", { ...(name === "rotate" ? { cx, cy, r: 6 * pixel } : { x: cx - w / 2 * pixel, y: cy - h / 2 * pixel, width: w * pixel, height: h * pixel, rx: name === "resize" ? 0 : 3 * pixel }), fill: "#ffffff", stroke: "#2563b0", "stroke-width": 2 * pixel }));
    layer.appendChild(handle);
  }
  el.mapSvg.querySelector(".map-layout")?.appendChild(layer);
}

// Changes an item's size while the corner opposite the handle stays where it is, whatever its angle.
function resizeDesignItem(item, start, scaleX, scaleY, handle = "resize", keepShape = false) {
  const { values, metrics, at } = start, whole = (value, low) => clamp(Math.round(value), low, 1500), free = handle === "resize" && ["shape", "chart"].includes(item.type) && !keepShape, both = handle === "resize" && !free ? Math.max(scaleX, scaleY) : 0;
  if (item.type === "text" && handle === "wide") item.wrap = whole((values.wrap || metrics.width / metrics.unit) * scaleX, 10);
  else if ("size" in item && !("width" in item)) { const ratio = clamp(Math.round(values.size * both * 10) / 10, 4, 200) / values.size; item.size = values.size * ratio; if (values.wrap) item.wrap = whole(values.wrap * ratio, 10); }
  else {
    if (both) { item.width = whole(values.width * both, 4); if (values.height && item.type !== "line") item.height = Math.max(1, Math.round(values.height * item.width / values.width)); }
    else { if (handle !== "tall") item.width = whole(values.width * scaleX, 4); if (handle !== "wide") item.height = whole(values.height * scaleY, 1); }
  }
  renderNavigationLayout();
  const next = layoutItemMetrics.get(el.mapSvg.querySelector(`[data-layout-item="${item.id}"]`)), [, , width, height] = metrics.viewBox, angle = metrics.rotation * Math.PI / 180;
  const growX = (next.width - metrics.width) / 2, growY = (next.height - metrics.height) / 2;
  moveLayoutItem(item.id, { x: at.x + (growX * Math.cos(angle) - growY * Math.sin(angle) - growX) / width, y: at.y + (growX * Math.sin(angle) + growY * Math.cos(angle) - growY) / height });
}

function bindItemHandles() {
  let gesture = null;
  // These run before the map's own handlers, and stop them only while a handle is held.
  const listen = (type, work) => el.mapSvg.addEventListener(type, (event) => { if (work(event)) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  listen("pointerdown", (event) => {
    const handle = event.button === 0 && event.target.closest?.("[data-handle]"), id = handle && handle.getAttribute("data-for"), item = id && state.designItems.find((entry) => entry.id === id), box = item && el.mapSvg.querySelector(`[data-layout-item="${id}"]`);
    if (!box || gesture) return Boolean(gesture);
    const metrics = { ...layoutItemMetrics.get(box) }, rect = el.mapSvg.getBoundingClientRect(), pixels = rect.width / metrics.viewBox[2], at = { x: Number(box.getAttribute("data-layout-x")), y: Number(box.getAttribute("data-layout-y")) };
    metrics.unit = metrics.viewBox[2] / 400;
    gesture = { id: event.pointerId, kind: handle.getAttribute("data-handle"), item, values: { ...item }, metrics, at, pixels, x: event.clientX, y: event.clientY,
      center: { x: rect.left + at.x * rect.width + metrics.width * pixels / 2, y: rect.top + at.y * rect.height + metrics.height * pixels / 2 } };
    el.mapSvg.setPointerCapture(event.pointerId);
    return true;
  });
  listen("pointermove", (event) => {
    if (!gesture || event.pointerId !== gesture.id) return Boolean(gesture);
    const { item, metrics, center, pixels } = gesture;
    if (gesture.kind === "rotate") {
      const angle = Math.atan2(event.clientY - center.y, event.clientX - center.x) * 180 / Math.PI + 90, near = Math.round(angle / 15) * 15, turn = event.shiftKey || (!event.altKey && Math.abs(angle - near) < 4) ? near : Math.round(angle);
      item.rotation = turn > 180 ? turn - 360 : turn;
      renderNavigationLayout(); syncDesignControls(true);
    } else {
      const angle = -metrics.rotation * Math.PI / 180, dx = (event.clientX - gesture.x) / pixels, dy = (event.clientY - gesture.y) / pixels;
      resizeDesignItem(item, gesture, Math.max(0.05, 1 + (dx * Math.cos(angle) - dy * Math.sin(angle)) / metrics.width), Math.max(0.05, 1 + (dx * Math.sin(angle) + dy * Math.cos(angle)) / metrics.height), gesture.kind, event.shiftKey);
    }
    return true;
  });
  for (const type of ["pointerup", "pointercancel"]) listen(type, (event) => {
    if (!gesture || event.pointerId !== gesture.id) return Boolean(gesture);
    if (type === "pointercancel") { Object.assign(gesture.item, gesture.values); state.layoutPositions[gesture.item.id] = gesture.at; renderNavigationLayout(); }
    gesture = null;
    if (el.mapSvg.hasPointerCapture(event.pointerId)) el.mapSvg.releasePointerCapture(event.pointerId);
    syncDesignControls(true); queueProjectSession();
    return true;
  });
}

// The closest pair of edge and target within reach, if any.
function closestSnap(edges, targets, reach) {
  let best = null;
  for (const edge of edges) for (const target of targets) if (Math.abs(target - edge) <= reach && (!best || Math.abs(target - edge) < Math.abs(best.shift))) best = { shift: target - edge, at: target };
  return best;
}

// Where each item is on the page, as fractions of it.
function layoutBoxes(ids = null) {
  return [...el.mapSvg.querySelectorAll("[data-layout-item]")].map((node) => { const metrics = layoutItemMetrics.get(node); return { id: node.getAttribute("data-layout-item"), x: Number(node.getAttribute("data-layout-x")), y: Number(node.getAttribute("data-layout-y")), width: metrics.width / metrics.viewBox[2], height: metrics.height / metrics.viewBox[3], turned: Boolean(metrics.rotation) }; }).filter((box) => !ids || ids.includes(box.id));
}

// Pulls a dragged item onto the page edges, margins and center, or in line with another item, and shows which line it used.
function snapLayoutPosition(id, position) {
  const rect = el.mapSvg.getBoundingClientRect(), moving = selectedLayoutIds(), boxes = layoutBoxes(), own = boxes.find((box) => box.id === id), others = boxes.filter((box) => box.id !== id && !moving.includes(box.id));
  if (!own) return position;
  // A turned item lines up by its center only, since its sides are no longer straight.
  const lines = (box, at, size) => box.turned ? [box[at] + box[size] / 2] : [box[at], box[at] + box[size] / 2, box[at] + box[size]], placed = { ...own, ...position }, page = [0, 0.05, 0.5, 0.95, 1];
  const across = closestSnap(lines(placed, "x", "width"), [...page, ...others.flatMap((box) => lines(box, "x", "width"))], 6 / rect.width), down = closestSnap(lines(placed, "y", "height"), [...page, ...others.flatMap((box) => lines(box, "y", "height"))], 6 / rect.height);
  clearSnapGuides();
  const layout = el.mapSvg.querySelector(".map-layout"), [x, y, width, height] = mapLayoutViewBox, line = (attributes) => layout.appendChild(createSvgElement("line", { class: "snap-guide", "data-editor-only": "true", "pointer-events": "none", stroke: "#d6336c", "stroke-width": width / rect.width, ...attributes }));
  if (across) line({ x1: x + across.at * width, x2: x + across.at * width, y1: y, y2: y + height });
  if (down) line({ x1: x, x2: x + width, y1: y + down.at * height, y2: y + down.at * height });
  return { x: position.x + (across?.shift || 0), y: position.y + (down?.shift || 0) };
}
function clearSnapGuides() { el.mapSvg.querySelectorAll(".snap-guide").forEach((node) => node.remove()); }

// New places for boxes lined up with each other, or with the page when there is only one.
function alignBoxes(boxes, how) {
  const sideways = ["left", "center", "right", "across"].includes(how), at = sideways ? "x" : "y", size = sideways ? "width" : "height", alone = boxes.length === 1;
  const start = alone ? 0 : Math.min(...boxes.map((box) => box[at])), end = alone ? 1 : Math.max(...boxes.map((box) => box[at] + box[size]));
  if (how === "across" || how === "down") {
    const ordered = [...boxes].sort((a, b) => a[at] + a[size] / 2 - b[at] - b[size] / 2), gap = (end - start - boxes.reduce((sum, box) => sum + box[size], 0)) / Math.max(1, boxes.length - 1);
    let next = start;
    return ordered.map((box) => { const moved = { ...box, [at]: next }; next += box[size] + gap; return moved; });
  }
  return boxes.map((box) => ({ ...box, [at]: ["left", "top"].includes(how) ? start : ["right", "bottom"].includes(how) ? end - box[size] : (start + end - box[size]) / 2 }));
}
function alignSelection(how) {
  const boxes = layoutBoxes(selectedLayoutIds());
  if (!boxes.length || (["across", "down"].includes(how) && boxes.length < 3)) return;
  for (const { id, x, y } of alignBoxes(boxes, how)) state.layoutPositions[id] = { x, y };
  renderNavigationLayout(); showSelection();
}

// Finishes the undo step in progress, so each action can be undone by itself.
function commitStep() { flushProjectSession(); }

function nextItemId() { return Math.max(0, ...state.designItems.map((item) => Number(item.id.slice(5)))) + 1; }
function addDesignItem(type, values = {}, position = null) {
  if (state.designItems.length >= ITEM_LIMIT) { el.designStatus.textContent = `A map can hold ${ITEM_LIMIT} items.`; return null; }
  const id = `item-${nextItemId()}`;
  state.designItems.push({ id, type, ...itemDefaults(type), ...values });
  if (position) state.layoutPositions[id] = position;
  layoutEditor.selected = id; layoutEditor.also = [];
  return id;
}

function newItemValues(type) {
  const ink = state.layoutTextColor, accent = state.designItems.findLast((item) => ["number", "list", "facts", "ring"].includes(item.type))?.color, place = renderedPlace(state.selectedCode) ? state.selectedCode : rankedPlaces()[0]?.code || renderedFeatures[0]?.code || "";
  if (["text", "line", "scale", "north"].includes(type)) return { color: ink };
  if (type === "callout") return { place, ...(accent ? { color: accent } : {}) };
  if (type === "ring" || type === "pictogram") return { place, from: itemPercent({ from: "place", place }) ? "place" : "custom", ...(accent ? { color: accent } : {}) };
  const source = type === "map" && (compareSources()[0] || "data:population2020");
  return source ? { source, shared: sharesColors(source) } : accent && type !== "shape" && "color" in ITEM_TYPES[type] ? { color: accent } : {};
}

function removeSelected() {
  const gone = selectedItems().filter((item) => !item.locked).map((item) => item.id);
  if (!gone.length) return;
  state.designItems = state.designItems.filter((item) => !gone.includes(item.id));
  for (const id of gone) delete state.layoutPositions[id];
  layoutEditor.selected = ""; layoutEditor.also = [];
  render(); syncDesignControls(true);
}

let copiedItems = [];
function copySelected() { const at = layoutStarts(selectedLayoutIds()); copiedItems = selectedItems().map((item) => ({ item: { ...item }, at: at[item.id] || { x: 0.1, y: 0.1 } })); return copiedItems.length; }
function pasteItems() {
  const added = [], groups = new Map();
  for (const entry of copiedItems) {
    const { id, type, group, ...values } = entry.item;
    entry.at = { x: entry.at.x + 0.03, y: entry.at.y + 0.02 };
    if (group && !groups.has(group)) groups.set(group, freeGroup(groups.size));
    const added1 = addDesignItem(type, { ...values, locked: false, group: groups.get(group) || "" }, { ...entry.at });
    if (added1) added.push(added1);
  }
  if (!added.length) return;
  layoutEditor.selected = added[0]; layoutEditor.also = added.slice(1);
  render(); showSelection();
}
function freeGroup(extra = 0) { return `g${Math.max(0, ...state.designItems.map((item) => Number(item.group.slice(1)) || 0)) + 1 + extra}`; }

// Moves the selected items in the stack by one step, or all the way with ±Infinity.
function reorderSelected(amount) {
  const ids = selectedItems().map((item) => item.id), list = state.designItems;
  if (!ids.length) return;
  if (!Number.isFinite(amount)) { const moved = list.filter((item) => ids.includes(item.id)), rest = list.filter((item) => !ids.includes(item.id)); state.designItems = amount > 0 ? [...rest, ...moved] : [...moved, ...rest]; }
  else for (const index of amount > 0 ? [...list.keys()].reverse() : list.keys()) { const other = list[index + amount]; if (other && ids.includes(list[index].id) && !ids.includes(other.id)) [list[index], list[index + amount]] = [other, list[index]]; }
  renderNavigationLayout(); syncDesignControls(true);
}

const DESIGN_ACTIONS = {
  front: () => reorderSelected(Infinity), forward: () => reorderSelected(1), backward: () => reorderSelected(-1), back: () => reorderSelected(-Infinity),
  duplicate: () => { const kept = copiedItems; if (copySelected()) pasteItems(); copiedItems = kept; }, remove: removeSelected,
  group: () => { const items = selectedItems(); if (items.length > 1) { const group = freeGroup(); items.forEach((item) => { item.group = group; }); syncDesignControls(true); } },
  ungroup: () => { selectedItems().forEach((item) => { item.group = ""; }); syncDesignControls(true); },
  lock: () => { const items = selectedItems(), locked = !items.every((item) => item.locked); items.forEach((item) => { item.locked = locked; }); renderNavigationLayout(); syncDesignControls(true); },
  fill: () => { for (const item of selectedItems()) if ("height" in item && item.type !== "line") { const [, , width, height] = mapLayoutViewBox; Object.assign(item, { width: 400, height: Math.round(400 * height / width), rotation: 0 }); state.layoutPositions[item.id] = { x: 0, y: 0 }; } renderNavigationLayout(); syncDesignControls(true); }
};

async function readPicture(file, limit = 900) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 20_000_000) throw new Error("Choose a PNG, JPEG or WebP picture smaller than 20 MB.");
  const bitmap = await createImageBitmap(file), scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const picture = canvas.toDataURL("image/webp", 0.88);
  if (picture.length > PICTURE_LIMIT || !PICTURE_PATTERN.test(picture)) throw new Error("This picture is too detailed. Try a smaller one.");
  return { picture, width: 160, height: Math.round(160 * canvas.height / canvas.width) };
}

// One control for one option. "scope" keeps ids unique between the item editor and the page settings.
function optionControl(key, rule, scope) {
  const id = `${scope}-${key}`, label = `<span>${escapeHtml(rule.label)}</span>`, field = (inner, type = "") => `<label class="field${type}" data-field="${key}">${label}${inner}</label>`;
  const choices = (options) => Object.entries(options).map(([value, name]) => `<option value="${escapeAttr(value)}">${escapeHtml(name)}</option>`).join("");
  switch (rule.kind) {
    case "number": return rule.slider ? `<label class="field range-field" data-field="${key}"><span>${escapeHtml(rule.label)} <output></output></span><input id="${id}" data-option="${key}" type="range" min="${rule.min}" max="${rule.max}" step="${rule.step}"></label>` : field(`<input id="${id}" data-option="${key}" type="number" min="${rule.min}" max="${rule.max}" step="${rule.step || "any"}">`);
    case "text": return field(`<textarea id="${id}" data-option="${key}" rows="2" maxlength="${rule.max}"></textarea>`);
    case "color": return field(`<input id="${id}" data-option="${key}" type="color">`, " color-field");
    case "optional": return `<div class="optional-color" data-field="${key}"><label class="toggle"><input id="${id}-on" data-option="${key}" data-switch type="checkbox">${label}</label><input id="${id}" data-option="${key}" type="color" aria-label="${escapeAttr(rule.label)} color"></div>`;
    case "toggle": return `<label class="toggle" data-field="${key}"><input id="${id}" data-option="${key}" type="checkbox">${label}</label>`;
    case "choice": return field(`<select id="${id}" data-option="${key}">${choices(rule.options)}</select>`);
    case "font": return field(`<select id="${id}" data-option="${key}"><option value="">Same as the map</option>${choices(Object.fromEntries(Object.entries(MAP_FONTS).map(([font, { label: name }]) => [font, name])))}</select>`);
    case "shape": case "icon": return `<div class="field" data-field="${key}">${label}<div class="picture-choices" role="group" aria-label="${escapeAttr(rule.label)}">${Object.entries(rule.kind === "shape" ? SHAPE_NAMES : ICON_NAMES).map(([value, name]) => `<button type="button" data-option="${key}" data-value="${value}" title="${escapeAttr(name)}" aria-label="${escapeAttr(name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${rule.kind === "shape" ? shapePath(value, 24, ["pill", "ribbon", "arrow"].includes(value) ? 12 : value === "rect" ? 18 : 24, 2) : ICONS[value][1]}"/></svg></button>`).join("")}</div></div>`;
    case "place": return `<div class="field-group" data-field="${key}"><label class="field">${label}<select id="${id}" data-option="${key}"></select></label>${scope === "item" ? '<button type="button" data-pick>Choose on the map</button>' : ""}</div>`;
    case "source": return field(`<select id="${id}" data-option="${key}"></select>`);
    case "picture": return `<div class="export-grid" data-field="${key}"><label class="file-upload"><span>${escapeHtml(rule.label)}</span><input type="file" data-picture="${key}" accept="image/png,image/jpeg,image/webp" aria-label="${escapeAttr(rule.label)}"></label><button type="button" data-remove-picture="${key}">Remove picture</button></div>`;
    default: return "";
  }
}

function showOption(root, key, rule, value, force) {
  const holder = root.querySelector(`[data-field="${key}"]`);
  if (!holder) return;
  if (rule.kind === "shape" || rule.kind === "icon") { holder.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.value === value))); return; }
  if (rule.kind === "picture") { holder.querySelector("[data-remove-picture]").disabled = !value; return; }
  if (rule.kind === "optional") {
    const [on, input] = holder.querySelectorAll("input");
    on.checked = Boolean(value); input.hidden = !value; input.value = value || rule.fallback;
    return;
  }
  const input = holder.querySelector("[data-option]");
  if (rule.kind === "toggle") input.checked = value;
  else if (force || document.activeElement !== input) input.value = value;
  const output = holder.querySelector("output");
  if (output) output.textContent = formatNumber(Number(value), 2);
}

// What a control says now, checked by the same rule that checks saved files. Undefined means "not a usable value yet".
function readOption(node, rule, current) {
  if (node.dataset.value !== undefined) return cleanOption(rule, node.dataset.value, current);
  if ("switch" in node.dataset) return node.checked ? rule.fallback : "";
  if (rule.kind === "toggle") return node.checked;
  if (rule.kind === "number") return node.value === "" || !Number.isFinite(Number(node.value)) || Number(node.value) < rule.min || Number(node.value) > rule.max ? undefined : Number(node.value);
  return rule.kind === "source" ? node.value : cleanOption(rule, node.value, current);
}

function changeItemOption(key, node) {
  const items = selectedItems(), rule = ITEM_OPTIONS[key];
  let redraw = false;
  for (const item of items) {
    if (!(key in item)) continue;
    const value = readOption(node, rule, item[key]);
    if (value === undefined) return;
    item[key] = value;
    if (item.type === "map" && (key === "source" || key === "shared")) { redraw = true; if (key === "source") item.shared = sharesColors(value); }
  }
  if (key === "font") loadScreenFonts();
  if (redraw) render(); else renderNavigationLayout();
  syncDesignControls();
}

function changePageOption(key, value) {
  if (value === undefined) return;
  state.page = { ...state.page, [key]: value };
  // A new title position only shows once the title is no longer where it was dragged.
  if (key === "titleAlign") delete state.layoutPositions.title;
  render();
}

function bindOptions(root, change) {
  root.addEventListener("input", (event) => { const { option } = event.target.dataset; if (option) change(option, event.target); });
  root.addEventListener("click", (event) => { const button = event.target.closest("button[data-value]"); if (button) change(button.dataset.option, button); });
}

const openParts = new Set(["Content", "Text", "Color"]);
function buildItemEditor(keys) {
  const parts = new Map();
  for (const key of Object.keys(ITEM_OPTIONS)) if (keys.includes(key)) { const { part } = ITEM_OPTIONS[key]; parts.set(part, (parts.get(part) || "") + optionControl(key, ITEM_OPTIONS[key], "item")); }
  el.designOptions.innerHTML = [...parts].map(([part, controls]) => `<details class="more-options" data-part="${part}"${openParts.has(part) ? " open" : ""}><summary>${part}</summary><div class="disclosure-content">${controls}</div></details>`).join("");
}

function fillItemLists(item) {
  const place = el.designOptions.querySelector('select[data-option="place"]'), source = el.designOptions.querySelector('select[data-option="source"]');
  if (place) {
    // ponytail: the list stops at 3,000 places; on larger maps the place is picked by clicking.
    const places = renderedFeatures.length <= 3000 ? [...new Map(renderedFeatures.map((feature) => [feature.code, feature])).values()].sort((a, b) => a.name.localeCompare(b.name)) : [renderedPlace(item.place)].filter(Boolean), listKey = `${places.length}:${places[0]?.code}`;
    if (place.dataset.key !== listKey) { place.dataset.key = listKey; place.innerHTML = places.map((feature) => `<option value="${escapeAttr(feature.code)}">${escapeHtml(feature.name)}${["region", "province"].includes(feature.level) || !feature.provinceName ? "" : `, ${escapeHtml(feature.provinceName)}`}</option>`).join(""); }
  }
  if (source) {
    const options = item.type === "map" ? sourceOptions().map((id) => [id, sourceLabel(id)]) : Object.entries(item.type === "list" ? LIST_SOURCES : NUMBER_SOURCES), listKey = JSON.stringify(options);
    if (source.dataset.key !== listKey) { source.dataset.key = listKey; source.innerHTML = options.map(([value, label]) => `<option value="${escapeAttr(value)}">${escapeHtml(label)}</option>`).join(""); }
  }
}

function syncDesignControls(force = false) {
  if (!el.designItemList) return;
  const items = selectedItems(), item = items.find((entry) => entry.id === layoutEditor.selected) || items[0], several = items.length > 1;
  // With several items selected, the options they all have change together.
  const keys = item ? Object.keys(item).filter((key) => Object.hasOwn(ITEM_OPTIONS, key) && items.every((entry) => key in entry) && !(several && (["text", "place", "width", "height", "wrap"].includes(key) || (key === "source" && items.some((entry) => entry.type !== item.type))))) : [];
  showItemHandles();
  el.designEditor.hidden = !selectedLayoutIds().length;
  el.designEditorTitle.textContent = several ? `${items.length} items selected` : item ? designItemName(item.id).replace(/^./, (letter) => letter.toUpperCase()) : ({ legend: "Legend", title: "Title", subtitle: "Subtitle", source: "Source note" })[layoutEditor.selected] || "";
  el.designEditorNote.textContent = item ? item.locked ? "Locked: unlock it to move or delete it." : "" : "Change how this looks in the Style tab.";
  const signature = keys.join();
  if (el.designOptions.dataset.keys !== signature) { el.designOptions.dataset.keys = signature; buildItemEditor(keys); force = true; }
  if (item) {
    fillItemLists(item);
    for (const key of keys) {
      const rule = ITEM_OPTIONS[key], holder = el.designOptions.querySelector(`[data-field="${key}"]`);
      holder.hidden = Boolean(rule.when && !rule.when(item));
      showOption(el.designOptions, key, rule, item[key], force);
    }
    const text = el.designOptions.querySelector('textarea[data-option="text"]'), shared = el.designOptions.querySelector('[data-option="shared"]');
    if (text) text.placeholder = item.type === "text" ? "" : "Automatic heading";
    if (shared) shared.disabled = state.symbol === "bubbles" || state.mapMode === "categories";
  }
  for (const button of el.designEditor.querySelectorAll("[data-action]")) {
    const { action } = button.dataset;
    button.hidden = !item || (action === "group" && !several) || (action === "ungroup" && !items.some((entry) => entry.group)) || (action === "fill" && !items.some((entry) => "height" in entry && entry.type !== "line"));
    if (action === "lock") button.textContent = items.length && items.every((entry) => entry.locked) ? "Unlock" : "Lock";
  }
  for (const button of el.designEditor.querySelectorAll("[data-align]")) if (["across", "down"].includes(button.dataset.align)) button.disabled = selectedLayoutIds().length < 3;
  const chosen = selectedLayoutIds();
  el.designLayersCount.textContent = state.designItems.length ? ` (${state.designItems.length})` : "";
  el.designItemList.innerHTML = [...state.designItems].reverse().map((entry) => { const name = `${designItemName(entry.id).replace(/^./, (letter) => letter.toUpperCase())}${entry.text ? `: ${entry.text.slice(0, 24)}` : ""}`; return `<div class="layer-row"><button type="button" data-item="${entry.id}" aria-pressed="${chosen.includes(entry.id)}">${escapeHtml(name)}</button><button type="button" data-hide="${entry.id}" aria-pressed="${entry.hidden}" aria-label="Hide ${escapeAttr(name)}">${entry.hidden ? "Show" : "Hide"}</button><button type="button" data-lock="${entry.id}" aria-pressed="${entry.locked}" aria-label="Lock ${escapeAttr(name)}">${entry.locked ? "Unlock" : "Lock"}</button></div>`; }).join("") || '<p class="note">Nothing added yet.</p>';
}

function syncPageControls() {
  if (!el.pageOptionGroups) return;
  for (const root of el.pageOptionGroups) for (const [key, rule] of Object.entries(PAGE_OPTIONS)) {
    if (rule.part !== root.dataset.pagePart) continue;
    root.querySelector(`[data-field="${key}"]`).hidden = Boolean(rule.when && !rule.when(state.page));
    showOption(root, key, rule, state.page[key], false);
  }
  if (document.activeElement !== el.designBackgroundInput) el.designBackgroundInput.value = state.backgroundColor;
  el.designPageSizeSelect.value = Object.entries(PAGE_SIZES).find(([, [width, height]]) => width === state.exportWidth && height === state.exportHeight)?.[0] || "custom";
}

function bindDesignControls() {
  for (const id of ["designStatus", "designEditor", "designEditorTitle", "designEditorNote", "designOptions", "designItemList", "designLayersCount", "designPictureInput", "designBackgroundInput", "designPageSizeSelect"]) el[id] = document.getElementById(id);
  document.getElementById("designAdd").innerHTML = ["Basics", "Numbers", "Map"].map((set) => `<h3>${set === "Basics" ? "Add" : set}</h3><div class="export-grid">${Object.entries(ITEM_TYPES).filter(([type, entry]) => entry.set === set && type !== "picture").map(([type, { name }]) => `<button type="button" data-add="${type}">${name}</button>`).join("")}${set === "Basics" ? '<label class="file-upload"><span>Picture</span><input id="designPictureInput" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Add a picture"></label>' : ""}</div>`).join("");
  el.designPictureInput = document.getElementById("designPictureInput");
  document.getElementById("designAdd").addEventListener("click", (event) => { const { add } = event.target.dataset; if (add) commitStep(); if (add && addDesignItem(add, newItemValues(add))) { render(); syncDesignControls(true); el.designEditor.scrollIntoView?.({ block: "nearest" }); } });
  el.designPictureInput.addEventListener("change", async () => {
    const file = el.designPictureInput.files[0];
    if (!file) return;
    try { if (addDesignItem("picture", await readPicture(file))) { render(); syncDesignControls(true); queueProjectSession(); } } catch (error) { el.designStatus.textContent = error.message; }
    el.designPictureInput.value = "";
  });
  bindOptions(el.designOptions, changeItemOption);
  el.designOptions.addEventListener("toggle", (event) => { const { part } = event.target.dataset; if (part && event.target.isConnected) openParts[event.target.open ? "add" : "delete"](part); }, true);
  el.designOptions.addEventListener("click", (event) => { if (!("pick" in event.target.dataset)) return; layoutEditor.picking = layoutEditor.selected; if (window.matchMedia("(max-width: 900px)").matches) closeWorkspacePanel(); syncLayoutControls(); });
  el.designEditor.addEventListener("click", (event) => { const { action, align } = event.target.dataset; if (action || align) commitStep(); if (action) DESIGN_ACTIONS[action](); if (align) alignSelection(align); });
  el.designItemList.addEventListener("click", (event) => {
    const { item, hide, lock } = event.target.dataset, entry = state.designItems.find(({ id }) => id === (hide || lock));
    if (item) { if (event.shiftKey) toggleLayoutSelection(item); else selectLayoutItem(item); }
    if (!entry) return;
    if (hide) entry.hidden = !entry.hidden; else entry.locked = !entry.locked;
    renderNavigationLayout(); syncDesignControls(true);
  });
  el.pageOptionGroups = [...document.querySelectorAll("[data-page-part]")];
  for (const root of el.pageOptionGroups) {
    root.innerHTML = Object.entries(PAGE_OPTIONS).filter(([, rule]) => rule.part === root.dataset.pagePart).map(([key, rule]) => optionControl(key, rule, "page")).join("");
    bindOptions(root, (key, node) => changePageOption(key, readOption(node, PAGE_OPTIONS[key], state.page[key])));
    root.addEventListener("click", (event) => { const { removePicture } = event.target.dataset; if (removePicture) changePageOption(removePicture, ""); });
    root.addEventListener("change", async (event) => {
      const { picture } = event.target.dataset, file = event.target.files?.[0];
      if (!picture || !file) return;
      try { changePageOption(picture, (await readPicture(file, 1600)).picture); queueProjectSession(); } catch (error) { el.designStatus.textContent = error.message; }
      event.target.value = "";
    });
  }
  el.designBackgroundInput.addEventListener("input", () => { state.backgroundColor = el.designBackgroundInput.value; state.transparent = false; if (typeof keepTextReadable === "function") keepTextReadable(); render(); });
  el.designPageSizeSelect.innerHTML = `${Object.entries(PAGE_SIZES).map(([id, [width, height, name]]) => `<option value="${id}">${name} · ${width} × ${height}</option>`).join("")}<option value="custom">Custom (set in Export)</option>`;
  document.getElementById("exportSizeSelect").innerHTML = el.designPageSizeSelect.innerHTML.replace("Custom (set in Export)", "Custom size");
  el.designPageSizeSelect.addEventListener("change", () => { const size = PAGE_SIZES[el.designPageSizeSelect.value]; if (!size) return; [state.exportWidth, state.exportHeight] = size; updatePagePreview(); render(); });
  bindItemHandles(); bindDesignKeys(); bindDesignPresets();
  // Double-clicking an item goes straight to its words.
  el.mapSvg.addEventListener("dblclick", (event) => { const id = layoutEditor.design && event.target.closest?.("[data-layout-item]")?.getAttribute("data-layout-item"), text = isDesignItem(id) && el.designOptions.querySelector('textarea[data-option="text"]'); if (!text) return; if (!workspaceUi.isOpen) setActivePanel("design"); text.closest("details").open = true; text.focus(); text.select(); });
}

function bindDesignKeys() {
  document.addEventListener("keydown", (event) => {
    if (!layoutEditor.design || event.defaultPrevented || event.altKey || document.querySelector("dialog[open]") || event.target.closest?.("input,textarea,select,[contenteditable]")) return;
    const key = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey;
    const work = command ? { c: () => copySelected(), x: () => { if (copySelected()) removeSelected(); }, v: pasteItems, d: DESIGN_ACTIONS.duplicate, g: event.shiftKey ? DESIGN_ACTIONS.ungroup : DESIGN_ACTIONS.group,
      a: () => { const ids = state.designItems.filter((item) => !item.hidden && !item.locked).map((item) => item.id); layoutEditor.selected = ids[0] || ""; layoutEditor.also = ids.slice(1); showSelection(); } }[key]
      : { ...Object.fromEntries([["arrowleft", -1, 0], ["arrowright", 1, 0], ["arrowup", 0, -1], ["arrowdown", 0, 1]].map(([name, x, y]) => [name, () => {
        const starts = layoutStarts(movableIds()), id = Object.keys(starts)[0], amount = event.shiftKey ? 0.05 : 0.005;
        if (id) moveSelection(id, { x: starts[id].x + x * amount, y: starts[id].y + y * amount }, starts);
      }])), delete: removeSelected, backspace: removeSelected, "]": DESIGN_ACTIONS.forward, "[": DESIGN_ACTIONS.backward, "}": DESIGN_ACTIONS.front, "{": DESIGN_ACTIONS.back }[key];
    // Copying words from the page still works as usual.
    if (!work || (command && key === "c" && String(getSelection())) || (key !== "v" && key !== "a" && !(key.startsWith("arrow") ? movableIds() : selectedItems()).length) || (key === "v" && !copiedItems.length)) return;
    event.preventDefault(); if (!key.startsWith("arrow")) commitStep(); work(); queueProjectSession();
  });
}

function setDesignMode(enabled) {
  if (!el.designItemList || layoutEditor.design === enabled) return;
  layoutEditor.design = layoutEditor.enabled = enabled;
  layoutEditor.picking = null; layoutEditor.also = [];
  if (enabled) { setMapEditingTool("inspect"); hideTooltip(); if (!isDesignItem(layoutEditor.selected)) layoutEditor.selected = ""; }
  else if (!layoutEditor.selected) layoutEditor.selected = "legend";
  renderNavigationLayout(); syncLayoutControls(); syncDesignControls();
}

function bindLookControls() {
  for (const id of ["builtInDataSelect", "quickFacts", "quickFactsDetails", "view3dSelect", "view3dOptions", "view3dTurnInput", "view3dTiltInput", "view3dHeightInput", "view3dStatus", "landShadowInput", "colorNeighborsButton", "mapFontSelect", "bubbleDataField", "bubbleDataSelect", "bubbleDataStatus"]) el[id] = document.getElementById(id);
  el.builtInDataSelect.addEventListener("change", () => { if (el.builtInDataSelect.value) showBuiltInData(el.builtInDataSelect.value); });
  el.view3dSelect.addEventListener("change", () => { state.view3d = el.view3dSelect.value; setMapEditingTool("inspect"); mapViewBox = null; render(); });
  for (const [id, key] of [["view3dTurnInput", "view3dTurn"], ["view3dTiltInput", "view3dTilt"], ["view3dHeightInput", "view3dHeight"]]) el[id].addEventListener("input", () => { state[key] = Number(el[id].value); mapViewBox = null; render(); });
  el.landShadowInput.addEventListener("change", () => { state.landShadow = el.landShadowInput.checked; render(); });
  el.colorNeighborsButton.addEventListener("click", colorNeighbors);
  el.mapFontSelect.innerHTML = Object.entries(MAP_FONTS).map(([id, font]) => `<option value="${id}">${escapeHtml(font.label)}</option>`).join("");
  el.mapFontSelect.addEventListener("change", () => { state.mapFont = el.mapFontSelect.value; render(); });
  el.bubbleDataSelect.addEventListener("change", () => { state.bubbleData = el.bubbleDataSelect.value; render(); });
  bindCityStart();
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
  el.mapFontSelect.value = state.mapFont; loadScreenFonts();
  el.bubbleDataField.hidden = state.symbol !== "both";
  if (state.symbol === "both") {
    el.bubbleDataSelect.innerHTML = sourceOptions().filter((source) => source.startsWith("column:") || !builtInDataset(source.slice(5)).change).map((source) => `<option value="${escapeAttr(source)}">${escapeHtml(sourceLabel(source))}</option>`).join("");
    el.bubbleDataSelect.value = state.bubbleData;
    const circles = joinForSource(state.bubbleData);
    el.bubbleDataStatus.textContent = circles && features.some((feature) => circles.valueByCode.get(feature.code) > 0) ? "Larger circle, larger number. Colors still show the main statistic." : statisticsRequest ? "Loading…" : "These numbers are not available at this map level. Choose others or change the map level.";
  }
  syncPageControls(); syncDesignControls();
}

// Accept ordinary names such as "Cebu City", without picking between same-name places.
function findStarterCities(cities, query) {
  const key = (value) => normalizePlaceName(value).normalize("NFD").replace(/\p{M}/gu, "");
  const wanted = key(query);
  if (!wanted) return [];
  const namesFor = ({ name, label, code }) => [name, label, code, name.replace(/^city of (.+)$/i, "$1 City")].map(key);
  const exact = cities.filter((city) => namesFor(city).includes(wanted));
  if (exact.length) return exact;
  const loose = looseNameKey(query);
  const similar = loose ? cities.filter(({ name }) => looseNameKey(name) === loose) : [];
  return similar.length ? similar : cities.filter((city) => namesFor(city).some((name) => name.includes(wanted)));
}

function openStarterCity({ code, name }) {
  return showBuiltInData("population", "perKm2", {
    scopeId: `CITY-${code}`, level: "barangay", palette: "density", showMapLegend: true, showLayoutText: true,
    sourceNote: "Population: PSA 2024 Census. Boundaries: PSA / NAMRIA via OCHA; approximate.",
    layoutTitle: `${name}: population density, 2024`, projectName: `${name} population density 2024`
  });
}

function bindCityStart() {
  const dialog = document.getElementById("cityStartDialog"), input = document.getElementById("cityStartInput"), status = document.getElementById("cityStartStatus"), list = document.getElementById("cityStartOptions");
  const cities = () => getAdminFeatures().filter((feature) => feature.level === "city" && /^\d{10}$/.test(feature.code)).map((feature) => ({ code: feature.code, name: feature.name, label: [feature.name, feature.provinceName && feature.provinceName !== feature.name ? feature.provinceName : feature.regionName].filter(Boolean).join(", ") }));
  const choose = (city) => { dialog.close(); return openStarterCity(city); };
  document.getElementById("startCebuButton").addEventListener("click", () => openStarterCity({ code: "0730600000", name: "Cebu City" }));
  document.getElementById("startCityButton").addEventListener("click", () => {
    input.value = ""; status.textContent = ""; list.replaceChildren(); dialog.showModal();
  });
  document.getElementById("cancelCityStartButton").addEventListener("click", () => dialog.close());
  input.addEventListener("input", () => {
    const found = findStarterCities(cities(), input.value);
    list.replaceChildren(...found.slice(0, 6).map((city) => {
      const item = document.createElement("li"), button = document.createElement("button");
      button.type = "button"; button.textContent = `${city.label} · ${city.code}`;
      button.addEventListener("click", () => choose(city));
      item.append(button); return item;
    }));
    status.textContent = found.length > 6 ? `${found.length} matches. Add a province or use a PSGC code to narrow them down.` : "";
  });
  document.getElementById("cityStartForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const found = findStarterCities(cities(), input.value);
    if (found.length === 1) return choose(found[0]);
    status.textContent = found.length ? "More than one place matches. Choose a result below the search box." : "No match. Try the city name, province, or PSGC code.";
  });
}
