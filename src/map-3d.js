"use strict";

// The angled map stays ordinary vector shapes: each place is turned, tilted and lifted, with the walls that face the reader drawn under its top.
const VIEW_3D_LIMIT = 2000;
const raisedFeatures = new WeakMap();
// The flat shapes behind the current 3D map and how to place a point on it; null when the map is flat.
let mapScene = null;

function build3dFeatures(features, join) {
  mapScene = null;
  if (state.view3d === "flat" || !features.length || features.length > VIEW_3D_LIMIT) return features;
  const bounds = boundsFromFeatures(features), angle = state.view3dTurn * Math.PI / 180, tilt = state.view3dTilt * Math.PI / 180;
  const cx = bounds.minX + bounds.width / 2, cy = bounds.minY + bounds.height / 2, cos = Math.cos(angle), sin = Math.sin(angle), flatten = Math.sin(tilt);
  const project = (point) => { const x = point.x - cx, y = point.y - cy; return { x: cx + x * cos - y * sin, y: cy + (x * sin + y * cos) * flatten }; };
  const full = Math.min(bounds.width, bounds.height) * 0.14 * state.view3dHeight * Math.cos(tilt), byValue = state.view3d === "value" && state.mapMode !== "categories";
  const values = byValue ? features.map((feature) => join.valueByCode.get(feature.code)).filter(Number.isFinite) : [];
  const low = values.reduce((min, value) => Math.min(min, value), 0), span = values.reduce((max, value) => Math.max(max, value), 0) - low;
  mapScene = { features, project };
  return features.map((feature) => {
    const value = join.valueByCode.get(feature.code), height = !byValue ? full * 0.4 : full * (Number.isFinite(value) && span > 0 ? 0.06 + 0.9 * Math.sqrt((value - low) / span) : 0.06);
    const key = [cx, cy, angle, tilt, height].join(), cached = raisedFeatures.get(feature);
    if (cached?.key === key) return cached.feature;
    const groups = feature.polygonGroups || feature.polygons.map((ring) => [ring]), areas = groups.map((group) => Math.abs(labelRingArea(group[0]))), largest = Math.max(...areas);
    const parts = groups.map((group, index) => {
      // Tiny islets stay low: at full height they become needles that hide the map.
      const lift = areas[index] < largest * 0.03 ? Math.min(height, full * 0.06) : height, base = group.map((ring) => ring.map(project));
      return { main: areas[index] === largest, depth: base[0].reduce((sum, point) => sum + point.y, 0) / base[0].length, walls: base.map((ring, hole) => wallPath(ring, lift, hole > 0)).join(""), rings: base.map((ring) => ring.map((point) => ({ x: point.x, y: point.y - lift }))) };
    });
    const raised = { ...feature, parts, polygonGroups: parts.map((part) => part.rings), polygons: parts.flatMap((part) => part.rings) };
    raisedFeatures.set(feature, { key, height, feature: raised });
    return raised;
  });
}

// Edges facing the reader all run the same way across the screen, so each run of them is one simple strip.
function wallPath(ring, height, hole = false) {
  if (!(height > 0)) return "";
  const front = (labelRingArea(ring) > 0) !== hole, faces = ring.map((point, index) => { const next = ring[(index + 1) % ring.length]; return front ? next.x < point.x : next.x > point.x; });
  const start = faces.findIndex((face, index) => face && !faces[(index || ring.length) - 1]);
  if (start < 0) return "";
  const line = (run, lift) => run.map((point) => `${Number(point.x.toFixed(3))} ${Number((point.y - lift).toFixed(3))}`).join("L"), at = (index) => ring[(start + index) % ring.length];
  let path = "";
  for (let step = 0; step < ring.length; step++) {
    if (!faces[(start + step) % ring.length]) continue;
    const run = [at(step)];
    for (; step < ring.length && faces[(start + step) % ring.length]; step++) run.push(at(step + 1));
    path += `M${line(run, 0)}L${line(run.reverse(), height)}Z`;
  }
  return path;
}

function wallColor(feature, fill) { return mixHex(/^#[0-9a-f]{6}$/i.test(fill) ? fill : categoryForPlace(feature.code)?.color || state.missingColor, "#101418", 0.42); }

// Back to front, so nearer places cover the ones behind them.
function raisedParts(features) { return features.flatMap((feature, record) => feature.parts.map((part) => ({ feature, record, part }))).sort((a, b) => a.part.depth - b.part.depth); }

// Neighbouring places never share a color while a free one is left.
const NEIGHBOR_COLORS = ["#1f3b73", "#f07b4f", "#9b59c9", "#2b9fb8", "#e84a6f", "#f2b632", "#4c9a6a", "#6b7a8f"];
function neighborColors(features) {
  const corners = new Map(), touching = new Map(features.map((feature) => [feature.code, new Set()]));
  for (const feature of features) for (const ring of feature.polygons) for (const point of ring) {
    const key = `${point.x.toFixed(4)},${point.y.toFixed(4)}`;
    if (!corners.has(key)) corners.set(key, new Set());
    corners.get(key).add(feature.code);
  }
  for (const codes of corners.values()) if (codes.size > 1) for (const a of codes) for (const b of codes) if (a !== b) touching.get(a).add(b);
  const assigned = new Map(), used = NEIGHBOR_COLORS.map(() => 0);
  for (const code of [...touching.keys()].sort((a, b) => touching.get(b).size - touching.get(a).size)) {
    const taken = new Set([...touching.get(code)].map((other) => assigned.get(other))), free = NEIGHBOR_COLORS.map((_, index) => index).filter((index) => !taken.has(index));
    const choice = free.sort((a, b) => used[a] - used[b])[0] ?? 0;
    assigned.set(code, choice); used[choice]++;
  }
  return assigned;
}

function colorNeighbors() {
  const assigned = neighborColors(getVisibleFeatures());
  Object.assign(state, { mapMode: "categories", showMapLegend: false, categoryGroups: NEIGHBOR_COLORS.map((color, index) => ({ id: `group-${index + 1}`, name: `Color ${index + 1}`, color })),
    placeCategories: Object.fromEntries([...assigned].map(([code, index]) => [code, `group-${index + 1}`])) });
  workspaceUi.activeCategoryId = "group-1";
  render();
}
