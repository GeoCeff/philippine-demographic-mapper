"use strict";

// Places with coordinates, such as schools or clinics, read from a CSV and drawn over the map.
const POINT_LIMIT = 5000;
let placedPoints = null;

function validPoint(point) { return Number.isFinite(point?.lat) && Number.isFinite(point.lon) && point.lat > 4 && point.lat < 22 && point.lon > 114 && point.lon < 127; }

function readPoints(text) {
  const { rows, columns } = parseCsv(text.replace(/^\uFEFF/, "")), find = (pattern) => columns.find((column) => pattern.test(column));
  const lat = find(/^(lat|latitude|y)$/i), lon = find(/^(lon|lng|long|longitude|x)$/i), name = find(/^name$/i) || find(/name|school|facility|title|label/i);
  if (!lat || !lon) throw new Error("The file needs a latitude column and a longitude column.");
  const all = rows.map((row) => ({ lat: parseValue(row[lat]), lon: parseValue(row[lon]), name: String(row[name] ?? "").trim().slice(0, 120) })), points = all.filter(validPoint);
  if (!points.length) throw new Error("No row has coordinates inside the Philippines. Check that latitude and longitude are not swapped.");
  return { points: points.slice(0, POINT_LIMIT), skipped: all.length - points.length, dropped: Math.max(0, points.length - POINT_LIMIT) };
}

// Positions change only with the points or the shapes, so zooming reuses them.
function placePoints() {
  if (placedPoints?.points === state.points && placedPoints.features === renderedFeatures) return placedPoints;
  const scene = renderedFeatures[0]?.parts ? mapScene : null, focused = getScope().type !== "country", features = scene ? scene.features : renderedFeatures;
  const placed = [];
  for (const point of state.points) {
    const flat = projectBoundaryCoordinate([point.lon, point.lat]);
    const inside = scene || focused ? features.find((feature) => { const { bounds } = cachedFeatureGeometry(feature); return flat.x >= bounds.minX && flat.x <= bounds.maxX && flat.y >= bounds.minY && flat.y <= bounds.maxY && mapFeatureContains(feature, flat); }) : true;
    if (focused && !inside) continue;
    const at = scene ? scene.project(flat) : flat;
    placed.push({ x: at.x, y: at.y - (scene && inside ? raisedFeatures.get(inside)?.height || 0 : 0), name: point.name });
  }
  return placedPoints = { points: state.points, features: renderedFeatures, placed };
}

function pointRadius(viewBox) { return 4 * layoutUnitsPerPixel(viewBox) * state.pointSize; }

function renderPoints(viewBox, target) {
  if (!state.points.length) return;
  const radius = pointRadius(viewBox), size = 11 * layoutUnitsPerPixel(viewBox), boxes = [], right = viewBox[0] + viewBox[2], bottom = viewBox[1] + viewBox[3];
  const group = createSvgElement("g", { class: "map-points", fill: state.pointColor, stroke: "#ffffff", "stroke-width": radius * 0.28 });
  const visible = placePoints().placed.filter(({ x, y }) => x >= viewBox[0] && x <= right && y >= viewBox[1] && y <= bottom);
  for (const { x, y, name } of visible) {
    const circle = createSvgElement("circle", { cx: x, cy: y, r: radius });
    if (name) { const title = createSvgElement("title", {}); title.textContent = name; circle.appendChild(title); }
    group.appendChild(circle);
  }
  // ponytail: at most 300 names, skipping any that would overlap; zoom in to see the others.
  if (state.pointLabels) for (const { x, y, name } of visible) {
    const box = { x: x + radius * 1.6, y: y - size / 2, width: name.length * size * 0.56, height: size * 1.2 };
    if (!name || boxes.length >= 300 || boxes.some((other) => box.x < other.x + other.width && box.x + box.width > other.x && box.y < other.y + other.height && box.y + box.height > other.y)) continue;
    boxes.push(box);
    const label = createSvgElement("text", { x: box.x, y: y + size * 0.35, "font-size": size, "font-family": mapFontFamily(), "font-weight": 600, fill: state.layoutTextColor, stroke: state.backgroundColor, "stroke-width": size * 0.22, "paint-order": "stroke", "stroke-linejoin": "round", "pointer-events": "none" });
    label.textContent = name; group.appendChild(label);
  }
  target.appendChild(group);
}

function bindPointControls() {
  for (const id of ["pointsInput", "pointsStatus", "pointsOptions", "pointsLabelInput", "pointColorInput", "pointSizeInput", "pointLabelsInput"]) el[id] = document.getElementById(id);
  el.pointsInput.addEventListener("change", async () => {
    const file = el.pointsInput.files[0];
    if (!file) return;
    try {
      if (file.size > 5_000_000) throw new Error("Choose a file smaller than 5 MB.");
      const { points, skipped, dropped } = readPoints(await file.text());
      state.points = points;
      state.pointsLabel = file.name.replace(/\.[^.]*$/, "").replace(/[_-]+/g, " ").slice(0, 60);
      render();
      el.pointsStatus.textContent = [`${points.length.toLocaleString()} points added.`, skipped && `${skipped.toLocaleString()} rows without usable coordinates were skipped.`, dropped && `Only the first ${POINT_LIMIT.toLocaleString()} are kept.`].filter(Boolean).join(" ");
    } catch (error) { el.pointsStatus.textContent = error.message; }
    el.pointsInput.value = "";
  });
  for (const [id, key] of [["pointsLabelInput", "pointsLabel"], ["pointColorInput", "pointColor"]]) el[id].addEventListener("input", () => { state[key] = el[id].value; render(); });
  el.pointSizeInput.addEventListener("input", () => { state.pointSize = clamp(Number(el.pointSizeInput.value), 0.5, 3); render(); });
  el.pointLabelsInput.addEventListener("change", () => { state.pointLabels = el.pointLabelsInput.checked; render(); });
  document.getElementById("clearPointsButton").addEventListener("click", () => { state.points = []; render(); el.pointsStatus.textContent = "Points removed. Undo brings them back."; el.pointsInput.focus(); });
}

function syncPointControls() {
  if (!el.pointsInput) return;
  el.pointsOptions.hidden = !state.points.length;
  for (const [id, key] of [["pointsLabelInput", "pointsLabel"], ["pointColorInput", "pointColor"], ["pointSizeInput", "pointSize"]]) if (document.activeElement !== el[id]) el[id].value = state[key];
  el.pointLabelsInput.checked = state.pointLabels;
  const outside = state.points.length && renderedFeatures.length ? state.points.length - placePoints().placed.length : 0;
  if (state.points.length) el.pointsStatus.textContent = `${state.points.length.toLocaleString()} points.${outside ? ` ${outside.toLocaleString()} are outside this area and not shown.` : ""}`;
}
