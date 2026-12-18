"use strict";

// Design items are layout items like the title and legend, so dragging, arrow keys, saving and exporting already work for them.
const DESIGN_TYPES = { text: "Text", number: "Big number", list: "Top places", facts: "Fact box", box: "Rectangle", circle: "Circle", line: "Line", picture: "Picture", callout: "Callout", map: "Small map" };
const DESIGN_LIMIT = 40, PICTURE_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const DESIGN_DEFAULTS = { text: { text: "Your text", size: 22, color: "#20231f", font: "" }, number: { source: "total", text: "", size: 40, color: "#1f7a6d", font: "" }, list: { source: "top", text: "", size: 12, count: 5, color: "#1f7a6d" },
  facts: { text: "", size: 12, color: "#1f7a6d" }, box: { width: 200, height: 90, color: "#dfe9e6" }, circle: { width: 90, height: 90, color: "#f2b632" }, line: { width: 200, height: 3, color: "#20231f" }, picture: { width: 160, height: 120 },
  callout: { place: "", text: "", size: 11, color: "#1f7a6d" }, map: { source: "data:population2020", text: "", width: 120, shared: false } };

function validateDesignItems(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set(), items = [];
  let pictures = 0;
  for (const raw of value.slice(0, DESIGN_LIMIT)) {
    if (!raw || typeof raw !== "object" || !Object.hasOwn(DESIGN_TYPES, raw.type) || !/^item-[1-9]\d{0,5}$/.test(raw.id) || ids.has(raw.id)) continue;
    const item = { id: raw.id, type: raw.type, ...DESIGN_DEFAULTS[raw.type] };
    if (typeof raw.text === "string" && "text" in item) item.text = raw.text.slice(0, 1000);
    if (typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color)) item.color = raw.color.toLowerCase();
    if (item.type === "map" ? typeof raw.source === "string" && SOURCE_PATTERN.test(raw.source) : ["total", "highest", "lowest", "middle", "top", "bottom"].includes(raw.source) && "source" in item) item.source = raw.source;
    if ("font" in item && typeof raw.font === "string" && Object.hasOwn(MAP_FONTS, raw.font)) item.font = raw.font;
    if ("place" in item && /^(?:\d{10}|NAMRIA_[A-Za-z0-9_]{1,60})$/.test(raw.place)) item.place = raw.place;
    if ("shared" in item) item.shared = raw.shared === true;
    if (Number.isFinite(raw.rotation) && raw.rotation) item.rotation = clamp(Math.round(raw.rotation), -180, 180);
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
  const font = mapFontFamily(item.font), estimate = (text, size) => String(text).length * size * 0.58 * mapFont(item.font).wide;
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
  if (item.type === "map") return drawSmallMap(item, group, text);
  if (item.type === "callout") {
    const feature = renderedPlace(item.place), value = renderedValues.get(item.place), unit = activeMetricDetails().unit;
    const detail = state.mapMode === "categories" ? categoryForPlace(item.place)?.name || "Unassigned" : Number.isFinite(value) ? `${statisticText(value)}${unit && unit !== "%" ? ` ${unit}` : ""}` : "No statistic";
    const lines = [...(item.text || feature?.name || "Place not on this map").split(/\r?\n/), ...(feature ? [detail] : [])];
    const boxWidth = Math.max(...lines.map((line) => estimate(line, size))) + size * 1.4, boxHeight = lines.length * size * 1.3 + size * 0.9;
    shape("rect", { x: 0, y: 0, width: boxWidth, height: boxHeight, rx: size * 0.4, fill: state.backgroundColor, stroke: color, "stroke-width": 1.2 });
    lines.forEach((line, index) => text(line, size * 0.7, size * (1.35 + index * 1.3), size, ink, { "font-weight": index === lines.length - 1 && feature ? 800 : 500 }));
    return { width: boxWidth, height: boxHeight };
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

const placesByCode = new WeakMap();
function renderedPlace(code) {
  if (!placesByCode.has(renderedFeatures)) placesByCode.set(renderedFeatures, new Map(renderedFeatures.map((feature) => [feature.code, feature])));
  return placesByCode.get(renderedFeatures).get(code);
}

// Small maps do not need every bend of the coast: corners snap to a fine grid that neighbours share, which keeps files small.
const smallShapes = new WeakMap();
function smallShape(feature, grid) {
  if (smallShapes.get(feature)?.grid === grid) return smallShapes.get(feature).path;
  const path = feature.polygons.map((ring) => {
    const points = ring.map((point) => `${Math.round(point.x / grid)} ${Math.round(point.y / grid)}`).filter((point, index, all) => point !== all[(index || all.length) - 1]);
    return points.length > 2 ? `M${points.join("L")}Z` : "";
  }).join("");
  smallShapes.set(feature, { grid, path });
  return path;
}

function drawSmallMap(item, group, text) {
  const { width } = item, size = width * 0.075, ink = state.layoutTextColor, features = mapScene ? mapScene.features : renderedFeatures;
  const titles = wrapLayoutText(item.text || sourceLabel(item.source), Math.max(6, Math.floor(width / (size * 0.6 * mapFont().wide)))), top = titles.length * size * 1.25 + size * 0.4;
  titles.forEach((line, index) => text(line, 0, size * (1 + index * 1.25), size, ink, { "font-weight": 700 }));
  const join = features.length <= 3000 ? joinForSource(item.source) : null, values = join ? features.map((feature) => join.valueByCode.get(feature.code)).filter(Number.isFinite) : [];
  if (!values.length) {
    text(features.length > 3000 ? "Too many places for a small map" : statisticsRequest ? "Loading…" : "No numbers at this map level", 0, top + size, size * 0.85, ink);
    return { width, height: top + size * 1.6 };
  }
  const bounds = boundsFromFeatures(features), height = width * clamp(bounds.height / bounds.width, 0.4, 2), scale = Math.min(width / bounds.width, height / bounds.height), grid = Math.max(bounds.width, bounds.height) / 900;
  const shared = mapItemShared(item), thresholds = item.source.startsWith("data:") && builtInDataset(item.source.slice(5))?.thresholds;
  const colors = shared ? renderedScale : withState({ customColors: [], bins: 7, ...(thresholds ? { classification: "custom", customThresholds: thresholds, palette: "change" } : { classification: "quantile" }) }, () => buildScale(features, join.valueByCode));
  const fills = new Map();
  for (const feature of features) {
    const value = join.valueByCode.get(feature.code), fill = Number.isFinite(value) ? colors.colorForValue(value) : state.missingColor;
    fills.set(fill, (fills.get(fill) || "") + smallShape(feature, grid));
  }
  const land = createSvgElement("g", { transform: `translate(${(width - bounds.width * scale) / 2 - bounds.minX * scale} ${top - bounds.minY * scale}) scale(${scale * grid})`, stroke: state.borderColor, "stroke-width": 0.12 / (scale * grid), "stroke-linejoin": "round" });
  for (const [fill, d] of fills) land.appendChild(createSvgElement("path", { d, fill, "fill-rule": "evenodd" }));
  group.appendChild(land);
  if (shared) return { width, height: top + height };
  // A map with its own colors carries its own key.
  const keyTop = top + height + size * 0.5, step = width / colors.colors.length, low = values.reduce((a, b) => Math.min(a, b)), high = values.reduce((a, b) => Math.max(a, b)), ends = thresholds ? [`${thresholds.split(",")[0]} or less`, `Over${thresholds.slice(thresholds.lastIndexOf(",") + 1)}`] : [formatNumber(low, 1), formatNumber(high, 1)];
  colors.colors.forEach((fill, index) => group.appendChild(createSvgElement("rect", { x: index * step, y: keyTop, width: step, height: size * 0.6, fill })));
  text(ends[0], 0, keyTop + size * 1.6, size * 0.8, ink); text(ends[1], width, keyTop + size * 1.6, size * 0.8, ink, { "text-anchor": "end" });
  return { width, height: keyTop + size * 1.8 };
}

function renderDesignItems(viewBox, target) {
  if (state.designItems.some((item) => item.type === "callout")) target.insertBefore(createSvgElement("g", { class: "callout-lines", "pointer-events": "none" }), target.firstChild);
  // Sizes are fractions of the page, so a design looks the same on a phone, a large screen and in exports.
  const unit = viewBox[2] / 400;
  state.designItems.forEach((item, index) => {
    const group = createSvgElement("g", {}), inner = createSvgElement("g", { transform: `scale(${unit})` });
    const size = drawDesignItem(item, inner);
    group.appendChild(inner);
    addLayoutItem(item.id, group, viewBox, target, { width: size.width * unit, height: size.height * unit }, { x: 0.08 + index % 5 * 0.04, y: 0.2 + index % 5 * 0.05 });
  });
  updateCalloutLines();
  showItemHandles();
}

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
    lines.appendChild(createSvgElement("line", { x1: left + Number(box.getAttribute("data-layout-x")) * width + metrics.width / 2, y1: top + Number(box.getAttribute("data-layout-y")) * height + metrics.height / 2, x2: end.x, y2: end.y, stroke: item.color, "stroke-width": unit * 1.2 }));
    lines.appendChild(createSvgElement("circle", { cx: end.x, cy: end.y, r: unit * 2.6, fill: item.color, stroke: "#ffffff", "stroke-width": unit * 0.7 }));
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

// Handles sit inside the selected item, so they turn and move with it.
function showItemHandles() {
  el.mapSvg.querySelectorAll("[data-handle]").forEach((node) => node.remove());
  const box = layoutEditor.design && isDesignItem(layoutEditor.selected) && el.mapSvg.querySelector(`[data-layout-item="${layoutEditor.selected}"]`), metrics = box && layoutItemMetrics.get(box);
  if (!metrics) return;
  const pixel = metrics.viewBox[2] / Math.max(1, el.mapSvg.getBoundingClientRect().width) / metrics.fit, { x, y, width, height } = metrics.box;
  for (const [name, cx, cy] of [["resize", x + width, y + height], ["rotate", x + width / 2, y - 20 * pixel]]) {
    const handle = createSvgElement("g", { "data-handle": name, "data-editor-only": "true" });
    if (name === "rotate") handle.appendChild(createSvgElement("line", { x1: cx, y1: cy, x2: cx, y2: y, stroke: "#2563b0", "stroke-width": 1.5 * pixel }));
    handle.appendChild(createSvgElement("circle", { cx, cy, r: 14 * pixel, fill: "transparent" }));
    handle.appendChild(createSvgElement(name === "rotate" ? "circle" : "rect", { ...(name === "rotate" ? { cx, cy, r: 6 * pixel } : { x: cx - 5 * pixel, y: cy - 5 * pixel, width: 10 * pixel, height: 10 * pixel }), fill: "#ffffff", stroke: "#2563b0", "stroke-width": 2 * pixel }));
    box.appendChild(handle);
  }
}

// Changes an item's size while the corner opposite the handle stays where it is, whatever its angle.
function resizeDesignItem(item, start, scaleX, scaleY) {
  const both = Math.max(scaleX, scaleY), { values, metrics, at } = start;
  if ("size" in item) item.size = clamp(Math.round(values.size * both * 10) / 10, 6, 160);
  else if (item.type === "map" || item.type === "picture") { item.width = clamp(Math.round(values.width * both), 12, 1500); if (values.height) item.height = Math.max(1, Math.round(values.height * item.width / values.width)); }
  else { item.width = clamp(Math.round(values.width * scaleX), 4, 1500); item.height = clamp(Math.round(values.height * scaleY), 1, 1500); }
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
    const handle = event.button === 0 && event.target.closest?.("[data-handle]"), box = handle && handle.closest("[data-layout-item]"), item = box && state.designItems.find((entry) => entry.id === box.getAttribute("data-layout-item"));
    if (!item || gesture) return Boolean(gesture);
    const metrics = layoutItemMetrics.get(box), rect = el.mapSvg.getBoundingClientRect(), pixels = rect.width / metrics.viewBox[2], at = { x: Number(box.getAttribute("data-layout-x")), y: Number(box.getAttribute("data-layout-y")) };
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
      resizeDesignItem(item, gesture, Math.max(0.05, 1 + (dx * Math.cos(angle) - dy * Math.sin(angle)) / metrics.width), Math.max(0.05, 1 + (dx * Math.sin(angle) + dy * Math.cos(angle)) / metrics.height));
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

// Pulls a dragged item onto the page margins and center, or in line with another item, and shows which line it used.
function snapLayoutPosition(id, position) {
  const rect = el.mapSvg.getBoundingClientRect(), boxes = [...el.mapSvg.querySelectorAll("[data-layout-item]")].map((node) => {
    const metrics = layoutItemMetrics.get(node), own = node.getAttribute("data-layout-item") === id, width = metrics.width / metrics.viewBox[2], height = metrics.height / metrics.viewBox[3];
    const [x, y] = own ? [position.x, position.y] : [Number(node.getAttribute("data-layout-x")), Number(node.getAttribute("data-layout-y"))];
    // A turned item lines up by its center only, since its sides are no longer straight.
    return { own, x: metrics.rotation ? [x + width / 2] : [x, x + width / 2, x + width], y: metrics.rotation ? [y + height / 2] : [y, y + height / 2, y + height] };
  });
  const own = boxes.find((box) => box.own), others = boxes.filter((box) => !box.own);
  if (!own) return position;
  const across = closestSnap(own.x, [0.05, 0.5, 0.95, ...others.flatMap((box) => box.x)], 6 / rect.width), down = closestSnap(own.y, [0.05, 0.5, 0.95, ...others.flatMap((box) => box.y)], 6 / rect.height);
  clearSnapGuides();
  const layout = el.mapSvg.querySelector(".map-layout"), [x, y, width, height] = mapLayoutViewBox, line = (attributes) => layout.appendChild(createSvgElement("line", { class: "snap-guide", "data-editor-only": "true", "pointer-events": "none", stroke: "#d6336c", "stroke-width": width / rect.width, ...attributes }));
  if (across) line({ x1: x + across.at * width, x2: x + across.at * width, y1: y, y2: y + height });
  if (down) line({ x1: x, x2: x + width, y1: y + down.at * height, y2: y + down.at * height });
  return { x: position.x + (across?.shift || 0), y: position.y + (down?.shift || 0) };
}
function clearSnapGuides() { el.mapSvg.querySelectorAll(".snap-guide").forEach((node) => node.remove()); }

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

// "frame" is the part of the page the map fills: left, top, right, bottom.
const DESIGN_LAYOUTS = {
  infographic: { style: "infographic", font: "montserrat", frame: [0.46, 0.31, 0.97, 0.92], legend: { x: 0.05, y: 0.36 },
    items: [["number", { source: "total", size: 34 }, { x: 0.05, y: 0.13 }], ["facts", { size: 8 }, { x: 0.05, y: 0.76 }], ["list", { source: "top", size: 8 }, { x: 0.56, y: 0.1 }]] },
  poster: { style: "poster", font: "bebas", textScale: 1.25, frame: [0.4, 0.31, 0.97, 0.92], legend: { x: 0.05, y: 0.36 },
    items: [["number", { source: "highest", color: "#f2b632" }, { x: 0.05, y: 0.13 }], ["list", { source: "top", size: 9, color: "#f2b632" }, { x: 0.56, y: 0.08 }]] },
  social: { style: "sea", width: 1600, height: 1600, font: "montserrat", frame: [0.42, 0.25, 0.97, 0.92], legend: { x: 0.05, y: 0.42 },
    items: [["number", { source: "highest", size: 30, color: "#0b4f6c" }, { x: 0.05, y: 0.14 }], ["list", { source: "top", count: 3, size: 8, color: "#0b4f6c" }, { x: 0.56, y: 0.04 }]] },
  report: { style: "report", width: 2400, height: 1800, frame: [0.2, 0.12, 0.63, 0.9], legend: { x: 0.04, y: 0.2 },
    items: [["list", { source: "top", size: 6.5, color: "#35566b" }, { x: 0.66, y: 0.14 }], ["facts", { size: 7, color: "#e8eef1" }, { x: 0.66, y: 0.56 }]] },
  compare: { style: "report", width: 2400, height: 1800, frame: [0.52, 0.14, 0.96, 0.9], legend: { x: 0.05, y: 0.7 }, legendColumns: 2, items: [] }
};

async function applyDesignLayout(name) {
  const layout = DESIGN_LAYOUTS[name];
  if (!layout) return;
  // A page about numbers needs some: an empty map starts from the 2024 census.
  if (!state.builtInData && !state.importedRows.length && !Object.keys(state.placeOverrides).length && state.mapMode !== "categories") await showPopulation("perKm2");
  const compare = name === "compare" ? compareSources() : [];
  if (name === "compare" && (!compare.length || state.mapMode === "categories")) { el.designStatus.textContent = "Comparing needs numbers for more than one year. Choose population or poverty in Data, or import a file with another number column."; return; }
  Object.assign(state, JSON.parse(JSON.stringify(STYLE_TEMPLATES[layout.style])), { exportWidth: layout.width || 1600, exportHeight: layout.height || 2000, designItems: [], layoutPositions: { legend: layout.legend }, showLayoutText: true, mapFont: layout.font || "system", layoutTextScale: layout.textScale || 1, legendColumns: layout.legendColumns || 1 });
  // Circles cannot share the main map's colors, so a comparison shows totals as a rate per area.
  if (name === "compare" && state.symbol === "bubbles") Object.assign(state, { symbol: "fill", ...(builtInDataset()?.count ? { rate: "perKm2" } : {}) });
  for (const [type, values, position] of layout.items) addDesignItem(type, values, position);
  compare.forEach((source, index) => addDesignItem("map", { source, shared: sharesColors(source), width: compare.length > 1 ? 88 : 96 }, { x: compare.length > 1 ? 0.04 + index * 0.25 : 0.12, y: 0.13 }));
  mapViewBox = null;
  updatePagePreview(); render();
  frameMap(layout.frame); syncDesignControls(true);
  el.designStatus.textContent = "Layout applied. Drag anything to move it. Undo brings the earlier design back.";
}

function frameMap([left, top, right, bottom]) {
  const rect = el.mapSvg.getBoundingClientRect();
  if (!renderedFeatures.length || !(rect.width > 0 && rect.height > 0)) return;
  const bounds = boundsFromFeatures(renderedFeatures), aspect = rect.width / rect.height, width = Math.max(bounds.width / (right - left), bounds.height * aspect / (bottom - top)), height = width / aspect;
  mapViewBox = [bounds.minX + bounds.width / 2 - width * (left + right) / 2, bounds.minY + bounds.height / 2 - height * (top + bottom) / 2, width, height];
  render();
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
  for (const id of ["designStatus", "designEditor", "designTextField", "designTextInput", "designSourceField", "designSourceSelect", "designSizeField", "designSizeInput", "designWidthField", "designWidthInput", "designHeightField", "designHeightInput", "designColorField", "designColorInput", "designItemList", "designPictureInput", "designFontField", "designFontSelect", "designPlaceField", "designPlaceSelect", "designPickButton", "designSharedField", "designSharedInput", "designRotationInput"]) el[id] = document.getElementById(id);
  document.getElementById("designLayouts").addEventListener("click", (event) => { if (event.target.dataset.layout) applyDesignLayout(event.target.dataset.layout); });
  document.getElementById("designAdd").addEventListener("click", (event) => { if (event.target.dataset.add && addDesignItem(event.target.dataset.add, newItemValues(event.target.dataset.add))) { render(); syncDesignControls(true); } });
  el.designFontSelect.innerHTML = `<option value="">Same as the map</option>${Object.entries(MAP_FONTS).map(([id, font]) => `<option value="${id}">${escapeHtml(font.label)}</option>`).join("")}`;
  const selectedItem = () => state.designItems.find((entry) => entry.id === layoutEditor.selected);
  el.designRotationInput.addEventListener("input", () => { const item = selectedItem(), turn = Number(el.designRotationInput.value); if (item && el.designRotationInput.value !== "" && Math.abs(turn) <= 180) { item.rotation = Math.round(turn); renderNavigationLayout(); } });
  el.designSharedInput.addEventListener("change", () => { const item = selectedItem(); if (item) { item.shared = el.designSharedInput.checked; render(); } });
  el.designPlaceSelect.addEventListener("change", () => { const item = selectedItem(); if (item) { item.place = el.designPlaceSelect.value; renderNavigationLayout(); } });
  el.designPickButton.addEventListener("click", () => { layoutEditor.picking = layoutEditor.selected; if (window.matchMedia("(max-width: 900px)").matches) closeWorkspacePanel(); syncLayoutControls(); });
  bindItemHandles();
  el.designPictureInput.addEventListener("change", async () => {
    const file = el.designPictureInput.files[0];
    if (!file) return;
    try { if (addDesignItem("picture", await readPicture(file))) { render(); syncDesignControls(true); } } catch (error) { el.designStatus.textContent = error.message; }
    el.designPictureInput.value = "";
  });
  for (const [id, key] of [["designTextInput", "text"], ["designSourceSelect", "source"], ["designSizeInput", "size"], ["designWidthInput", "width"], ["designHeightInput", "height"], ["designColorInput", "color"], ["designFontSelect", "font"]]) el[id].addEventListener("input", () => {
    const item = state.designItems.find((entry) => entry.id === layoutEditor.selected), value = el[id].value;
    if (!item) return;
    if (["size", "width", "height"].includes(key)) { if (!(Number(value) > 0)) return; item[key] = clamp(Number(value), key === "height" ? 1 : 4, key === "size" ? 160 : 1500); } else item[key] = value;
    if (key === "font") loadScreenFonts();
    if (item.type === "map" && key === "source") { item.shared = sharesColors(value); render(); } else renderNavigationLayout();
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

function newItemValues(type) {
  if (type === "text") return { color: state.layoutTextColor };
  if (type === "callout") return { place: renderedPlace(state.selectedCode) ? state.selectedCode : rankedPlaces()[0]?.code || renderedFeatures[0]?.code || "" };
  const source = type === "map" && (compareSources()[0] || "data:population2020");
  return source ? { source, shared: sharesColors(source) } : {};
}

function setDesignMode(enabled) {
  if (!el.designItemList || layoutEditor.design === enabled) return;
  layoutEditor.design = layoutEditor.enabled = enabled;
  layoutEditor.picking = null;
  if (enabled) { setMapEditingTool("inspect"); hideTooltip(); }
  renderNavigationLayout(); syncLayoutControls(); syncDesignControls();
}

function syncDesignControls(force = false) {
  if (!el.designItemList) return;
  const item = state.designItems.find((entry) => entry.id === layoutEditor.selected);
  el.designEditor.hidden = !item;
  showItemHandles();
  if (item) for (const [field, input, key] of [["designTextField", "designTextInput", "text"], ["designSourceField", "designSourceSelect", "source"], ["designSizeField", "designSizeInput", "size"], ["designWidthField", "designWidthInput", "width"], ["designHeightField", "designHeightInput", "height"], ["designColorField", "designColorInput", "color"], ["designFontField", "designFontSelect", "font"], ["designPlaceField", "designPlaceSelect", "place"]]) {
    el[field].hidden = !(key in item);
    if (key === "place" && item.type === "callout") {
      // ponytail: the list stops at 3,000 places; on larger maps the place is picked by clicking.
      const places = renderedFeatures.length <= 3000 ? [...new Map(renderedFeatures.map((feature) => [feature.code, feature])).values()].sort((a, b) => a.name.localeCompare(b.name)) : [renderedPlace(item.place)].filter(Boolean), listKey = `${places.length}:${places[0]?.code}`;
      if (el[input].dataset.key !== listKey) { el[input].dataset.key = listKey; el[input].innerHTML = places.map((feature) => `<option value="${escapeAttr(feature.code)}">${escapeHtml(feature.name)}${["region", "province"].includes(feature.level) || !feature.provinceName ? "" : `, ${escapeHtml(feature.provinceName)}`}</option>`).join(""); }
    }
    if (key === "source" && item.type === "map") el[input].innerHTML = sourceOptions().map((source) => `<option value="${escapeAttr(source)}">${escapeHtml(sourceLabel(source))}</option>`).join("");
    else if (key === "source") el[input].innerHTML = (item.type === "list" ? [["top", "Highest places"], ["bottom", "Lowest places"]] : [["total", "Total"], ["highest", "Highest place"], ["lowest", "Lowest place"], ["middle", "Middle place"]]).map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
    if (key in item && (force || document.activeElement !== el[input])) el[input].value = item[key];
  }
  if (item) {
    el.designSharedField.hidden = item.type !== "map"; el.designSharedInput.checked = Boolean(item.shared); el.designSharedInput.disabled = state.symbol === "bubbles" || state.mapMode === "categories";
    if (force || document.activeElement !== el.designRotationInput) el.designRotationInput.value = item.rotation || 0;
  }
  el.designTextInput.placeholder = item && item.type !== "text" ? "Automatic heading" : "";
  el.designItemList.innerHTML = state.designItems.map((entry) => `<button type="button" data-item="${entry.id}" aria-pressed="${entry === item}">${escapeHtml(DESIGN_TYPES[entry.type])}${entry.text ? `: ${escapeHtml(entry.text.slice(0, 24))}` : ""}</button>`).join("");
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
  syncDesignControls();
}

// The quickest way to the map local staff ask for most: one city or town, by barangay.
function bindCityStart() {
  const dialog = document.getElementById("cityStartDialog"), input = document.getElementById("cityStartInput"), status = document.getElementById("cityStartStatus"), list = document.getElementById("cityStartOptions");
  const cities = () => getAdminFeatures().filter((feature) => feature.level === "city" && /^\d{10}$/.test(feature.code)).map((feature) => ({ code: feature.code, name: feature.name, label: [feature.name, feature.provinceName && feature.provinceName !== feature.name ? feature.provinceName : feature.regionName].filter(Boolean).join(", ") }));
  document.getElementById("startCityButton").addEventListener("click", () => {
    list.replaceChildren(...cities().map(({ label }) => { const option = document.createElement("option"); option.value = label; return option; }));
    input.value = ""; status.textContent = ""; dialog.showModal();
  });
  document.getElementById("cancelCityStartButton").addEventListener("click", () => dialog.close());
  document.getElementById("cityStartForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const wanted = input.value.trim().toLowerCase(), all = cities();
    const exact = all.filter(({ label, name }) => label.toLowerCase() === wanted || name.toLowerCase() === wanted), found = exact.length ? exact : all.filter(({ label }) => wanted && label.toLowerCase().includes(wanted));
    if (found.length !== 1) { status.textContent = !found.length ? "No city or municipality has that name. Pick one from the list." : `${found.length} places match, such as ${found.slice(0, 3).map(({ label }) => label).join("; ")}. Pick one from the list.`; return; }
    dialog.close();
    Object.assign(state, { scopeId: `CITY-${found[0].code}`, level: "barangay", selectedCode: null });
    await showPopulation("perKm2");
    state.layoutTitle = `${found[0].name}: population density, 2024`; state.projectName = `${found[0].name} population density 2024`;
    render();
  });
}
