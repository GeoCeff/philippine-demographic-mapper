"use strict";

// Draws the page: its background and frame, the look of the sea and coast, and every design item.
let textRuler = null;
function textWidth(content, size, { font = "", weight = "400", italic = false, spacing = 0 } = {}) {
  const text = String(content), extra = text.length * spacing * size;
  textRuler ??= globalThis.document?.createElement?.("canvas")?.getContext?.("2d") || false;
  if (!textRuler) return text.length * size * 0.58 * mapFont(font).wide + extra;
  textRuler.font = `${italic ? "italic " : ""}${weight} 100px ${mapFontFamily(font)}`;
  return textRuler.measureText(text).width * size / 100 + extra;
}

// Breaks text into lines no wider than the limit. A word longer than a whole line is split.
function wrapText(content, limit, measure) {
  return String(content).split(/\r?\n/).flatMap((paragraph) => {
    const lines = [""];
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      if (lines.at(-1) && measure(`${lines.at(-1)} ${word}`) > limit) lines.push("");
      while (measure(word) > limit && [...word].length > 1) {
        const letters = [...word];
        let count = letters.length;
        while (count > 1 && measure(letters.slice(0, count).join("")) > limit) count--;
        lines[lines.length - 1] = letters.slice(0, count).join(""); lines.push(""); word = letters.slice(count).join("");
      }
      lines[lines.length - 1] += (lines.at(-1) ? " " : "") + word;
    }
    return lines;
  });
}
function shortenText(content, limit, measure) { let text = String(content); if (measure(text) <= limit) return text; while (text.length > 1 && measure(`${text}…`) > limit) text = text.slice(0, -1); return `${text.trimEnd()}…`; }

function dashPattern(style, width) { return style === "dashed" ? `${width * 3 + 2} ${width * 2 + 2}` : style === "dotted" ? `0 ${width * 2 + 0.5}` : "none"; }
function designInk(color) { return relativeLuminance(hexToChannels(color)) > 0.2 ? "#20231f" : "#ffffff"; }
function gradientNode(id, from, to, angle) {
  const gradient = createSvgElement("linearGradient", { id, gradientTransform: `rotate(${angle} 0.5 0.5)` });
  gradient.appendChild(createSvgElement("stop", { offset: 0, "stop-color": from })); gradient.appendChild(createSvgElement("stop", { offset: 1, "stop-color": to }));
  return gradient;
}
function outlineOf(item) { return item.outline ? { stroke: item.outline, "stroke-width": item.outlineWidth, "stroke-dasharray": dashPattern(item.dash, item.outlineWidth), ...(item.dash === "dotted" ? { "stroke-linecap": "round" } : {}) } : {}; }

// A share from 0 to 100 and what it is a share of, or null when the map has no share for that place.
function itemPercent(item) {
  if (item.from === "custom") return { value: item.value, label: "" };
  const feature = renderedPlace(item.place), value = state.mapMode === "categories" ? NaN : renderedValues.get(item.place);
  if (!feature || !Number.isFinite(value)) return null;
  if (activeMetricDetails().unit === "%") return { value: clamp(value, 0, 100), label: `${feature.name}: ${state.statisticLabel.toLowerCase()}` };
  const ranked = rankedPlaces();
  if (quickFacts(ranked)[0]?.[0] !== "Total") return null;
  return { value: value / ranked.reduce((sum, place) => sum + place.value, 0) * 100, label: `${feature.name}: share of the total` };
}

const ITEM_DRAWINGS = {
  text(item, { add, text, paint }) {
    const { size } = item, style = { weight: item.weight, italic: item.italic, spacing: item.spacing, font: item.font }, measure = (line) => textWidth(line, size, style), content = item.caps ? item.text.toUpperCase() : item.text;
    const lines = item.wrap ? wrapText(content, item.wrap, measure) : content.split(/\r?\n/), width = item.wrap || Math.max(size, ...lines.map(measure)), height = size * (0.25 + lines.length * item.leading), pad = item.background ? item.padding : 0;
    add("rect", { x: 0, y: 0, width: width + pad * 2, height: height + pad * 2, rx: item.radius, fill: item.background || "none" });
    const x = pad + (item.align === "left" ? 0 : item.align === "center" ? width / 2 : width), fill = paint();
    lines.forEach((line, index) => text(line, x, pad + size * (1 + index * item.leading), size, fill, { weight: item.weight, ...(item.spacing ? { "letter-spacing": item.spacing * size } : {}), ...outlineOf(item), ...(item.outline ? { "paint-order": "stroke", "stroke-linejoin": "round" } : {}) }));
    return { width: width + pad * 2, height: height + pad * 2 };
  },
  shape(item, { add, paint }) {
    add("path", { d: shapePath(item.shape, item.width, item.height, item.radius), fill: paint(), "stroke-linejoin": "round", ...outlineOf(item) });
    return item;
  },
  line(item, { add }) {
    const { width, height: thick, color } = item, head = item.heads === "none" ? 0 : thick * 2 + 5, rise = Math.abs(item.bend) * width * 0.25, top = Math.max(thick, head) / 2, tall = top * 2 + rise;
    const y = top + (item.bend < 0 ? rise : 0), control = { x: width / 2, y: y + item.bend * width * 0.5 }, ends = { start: { x: 0, y }, end: { x: width, y } };
    add("rect", { x: 0, y: 0, width, height: tall, fill: "none" });
    for (const side of ["start", "end"]) {
      if (item.heads !== side && item.heads !== "both") continue;
      const tip = ends[side], away = Math.hypot(control.x - tip.x, control.y - tip.y) || 1, dx = (control.x - tip.x) / away, dy = (control.y - tip.y) / away, base = { x: tip.x + dx * head, y: tip.y + dy * head };
      add("path", { d: `M${tip.x} ${tip.y}L${base.x - dy * head / 2} ${base.y + dx * head / 2}L${base.x + dy * head / 2} ${base.y - dx * head / 2}Z`, fill: color });
      ends[side] = { x: tip.x + dx * head * 0.8, y: tip.y + dy * head * 0.8 };
    }
    add("path", { d: `M${ends.start.x} ${ends.start.y}Q${control.x} ${control.y} ${ends.end.x} ${ends.end.y}`, fill: "none", stroke: color, "stroke-width": thick, "stroke-dasharray": dashPattern(item.dash, thick), "stroke-linecap": item.dash === "dotted" ? "round" : "butt" });
    return { width, height: tall };
  },
  icon(item, { add, paint }) {
    const pad = item.background ? item.padding : 0, size = item.width + pad * 2;
    add("rect", { x: 0, y: 0, width: size, height: size, rx: item.radius / 100 * size / 2, fill: item.background || "none" });
    add("path", { d: ICONS[item.icon][1], fill: paint(), "fill-rule": "evenodd", transform: `translate(${pad} ${pad}) scale(${item.width / 24})` });
    return { width: size, height: size };
  },
  picture(item, { add, define }) {
    const { width, height } = item, d = shapePath(item.crop === "none" ? "rect" : item.crop, width, height, item.radius), cut = item.crop !== "none" || item.radius > 0;
    if (cut) { const clip = createSvgElement("clipPath", { id: `crop-${item.id}` }); clip.appendChild(createSvgElement("path", { d })); define(clip); }
    const holder = add("g", cut ? { "clip-path": `url(#crop-${item.id})` } : {});
    holder.appendChild(createSvgElement("image", { href: item.picture, x: 0, y: 0, width, height, preserveAspectRatio: `xMidYMid ${item.fit}`, ...(item.flip ? { transform: `translate(${width} 0) scale(-1 1)` } : {}) }));
    if (item.outline) add("path", { d, fill: "none", ...outlineOf(item) });
    return item;
  },
  number(item, { text, paint, ink, wide }) {
    const { size } = item, ranked = state.mapMode === "categories" ? [] : rankedPlaces(), facts = new Map(quickFacts(ranked)), pick = item.source === "highest" || (item.source === "total" && !facts.has("Total")) ? ranked[0] : item.source === "lowest" ? ranked.at(-1) : null;
    const value = pick ? statisticText(pick.value) : facts.get(item.source === "middle" ? "Middle place" : "Total") || "No data";
    const label = item.text || (pick ? `${item.source === "lowest" ? "Lowest" : "Highest"}: ${pick.name}` : item.source === "total" ? `Total ${state.statisticLabel.toLowerCase()}` : "Middle place");
    const width = Math.max(wide(value, size, item.weight), wide(label, size * 0.34)), x = item.align === "left" ? 0 : item.align === "center" ? width / 2 : width;
    text(value, x, size, size, paint(), { weight: item.weight }); text(label, x, size * 1.45, size * 0.34, ink);
    return { width, height: size * 1.6 };
  },
  list: drawFactList, facts: drawFactList,
  ring(item, { add, text, ink, wide }) {
    const percent = itemPercent(item), share = percent ? percent.value / 100 : 0, { width } = item, stroke = width * item.thickness / 100, r = (width - stroke) / 2, c = width / 2, size = width * 0.1;
    add("circle", { cx: c, cy: c, r, fill: "none", stroke: item.track, "stroke-width": stroke });
    if (share >= 0.9999) add("circle", { cx: c, cy: c, r, fill: "none", stroke: item.color, "stroke-width": stroke });
    else if (share > 0) { const angle = share * 2 * Math.PI; add("path", { d: `M${c} ${c - r}A${r} ${r} 0 ${share > 0.5 ? 1 : 0} 1 ${c + r * Math.sin(angle)} ${c - r * Math.cos(angle)}`, fill: "none", stroke: item.color, "stroke-width": stroke }); }
    const figure = percent ? `${formatNumber(percent.value, 1)}%` : "–", room = width - stroke * 2, figureSize = item.thickness > 32 ? width * 0.16 : Math.min(width * 0.24, width * 0.24 * room * 0.86 / Math.max(1, wide(figure, width * 0.24, item.weight)));
    const inside = item.thickness <= 32;
    text(figure, c, inside ? c + figureSize * 0.36 : width + figureSize, figureSize, inside ? ink : item.color, { weight: item.weight, "text-anchor": "middle" });
    const lines = wrapText(item.text || (percent ? percent.label : "This map has no share for a place. Type your own number."), width * 1.15, (line) => wide(line, size)).filter(Boolean), top = width + (inside ? 0 : figureSize * 1.2);
    lines.forEach((line, index) => text(line, c, top + size * (1.5 + index * 1.25), size, ink, { "text-anchor": "middle" }));
    return { width, height: top + size * (lines.length * 1.25 + 0.6) };
  },
  pictogram(item, { add, define, text, ink, wide }) {
    const percent = itemPercent(item), filled = (percent ? percent.value : 0) / 100 * item.count, across = Math.ceil(item.count / Math.ceil(item.count / 10)), cell = item.width / across, scale = cell * 0.88 / 24, size = Math.max(5, item.width * 0.062), [, d] = ICONS[item.icon];
    for (let index = 0; index < item.count; index++) {
      const at = `translate(${index % across * cell + cell * 0.06} ${Math.floor(index / across) * cell}) scale(${scale})`, part = clamp(filled - index, 0, 1);
      if (part < 1) add("path", { d, fill: item.track, "fill-rule": "evenodd", transform: at });
      if (part > 0 && part < 1) { const clip = createSvgElement("clipPath", { id: `part-${item.id}` }); clip.appendChild(createSvgElement("rect", { x: 0, y: 0, width: 24 * part, height: 24 })); define(clip); }
      if (part > 0) add("path", { d, fill: item.color, "fill-rule": "evenodd", transform: at, ...(part < 1 ? { "clip-path": `url(#part-${item.id})` } : {}) });
    }
    const rows = Math.ceil(item.count / across) * cell, label = item.text || (percent ? `${formatNumber(percent.value, 1)}%${percent.label ? ` · ${percent.label}` : ` · about ${formatNumber(filled, 1)} in ${item.count}`}` : "This map has no share for a place. Type your own number.");
    const lines = wrapText(label, item.width, (line) => wide(line, size));
    lines.forEach((line, index) => text(line, 0, rows + size * (1.2 + index * 1.25), size, ink));
    return { width: item.width, height: rows + size * (lines.length * 1.25 + 0.3) };
  },
  chart(item, { add, text, wide }) {
    const { width, height } = item, size = clamp(width * 0.042, 5, 14), pad = item.background ? size * 1.2 : 0, categories = state.mapMode === "categories", ink = item.ink || (item.background ? designInk(item.background) : state.layoutTextColor);
    let bars;
    if (item.chart === "groups" || categories) {
      const groups = categories ? state.categoryGroups.map((group) => ({ color: group.color, label: group.name, count: renderedFeatures.filter((feature) => categoryForPlace(feature.code)?.id === group.id).length }))
        : colorLegendEntries(renderedScale, renderedFeatures, renderedJoin).filter((entry) => entry.index >= 0).map(({ color, label }) => ({ color, label, count: renderedFeatures.filter((feature) => Number.isFinite(renderedValues.get(feature.code)) && renderedScale.colorForValue(renderedValues.get(feature.code)) === color).length }));
      bars = groups.filter((group) => group.count || !categories).map(({ color, label, count }) => ({ color, label, value: count, shown: formatNumber(count) }));
    } else bars = rankedPlaces().slice(0, item.count).map((place) => ({ color: renderedScale.colorForValue(place.value), label: place.name, value: place.value, shown: statisticText(place.value) }));
    const title = item.text || (item.chart === "groups" || categories ? "Places in each group" : `Highest: ${state.statisticLabel}`), titles = wrapText(title, width - pad * 2, (line) => wide(line, size * 1.2, "700"));
    const background = add("rect", { x: 0, y: 0, width, height: 1, rx: item.radius, fill: item.background || "none" }), top = pad + titles.length * size * 1.5 + size * 1.4, low = Math.min(0, ...bars.map((bar) => bar.value)), span = Math.max(1e-9, ...bars.map((bar) => bar.value)) - low, limit = size * 9, count = Math.max(1, bars.length), named = (bar) => shortenText(bar.label, limit, (line) => wide(line, size)), base = top + height * (span + low) / span;
    titles.forEach((line, index) => text(line, pad, pad + size * (1.2 + index * 1.5), size * 1.2, ink, { weight: "700" }));
    if (!bars.length) text("No numbers on the map yet", pad, top, size, ink);
    // Slanted names reach left of their column, so the columns start far enough in to keep them inside the item.
    const full = width - pad * 2, lead = Math.max(0, ...bars.map((bar, index) => (wide(named(bar), size) * 0.65 - (index + 0.3) * full / count) / (1 - (index + 0.3) / count))), step = (full - lead) / count, nameSize = Math.min(size, step * 0.6);
    bars.forEach((bar, index) => {
      const x = pad + lead + index * step, tall = height * Math.abs(bar.value) / span, label = named(bar), shownSize = Math.min(size, size * step * 0.96 / Math.max(1, wide(bar.shown, size)));
      add("rect", { x: x + step * 0.1, y: bar.value < 0 ? base : base - tall, width: step * 0.8, height: Math.max(0.3, tall), fill: item.mapColors ? bar.color : item.color });
      text(bar.shown, x + step / 2, (bar.value < 0 ? base : base - tall) - size * 0.35, shownSize, ink, { "text-anchor": "middle" });
      text(label, x + step / 2 + nameSize * 0.3, top + height + nameSize * 0.8, nameSize, ink, { "text-anchor": "end", transform: `rotate(-50 ${x + step / 2 + nameSize * 0.3} ${top + height + nameSize * 0.8})` });
    });
    if (bars.length) add("rect", { x: pad + lead, y: base, width: full - lead, height: 0.5, fill: ink });
    const names = Math.max(0, ...bars.map((bar) => wide(named(bar), nameSize))), total = top + height + names * 0.77 + nameSize * 1.4 + pad;
    background.setAttribute("height", total);
    return { width, height: total };
  },
  callout(item, { add, text, wide }) {
    const { size } = item, feature = renderedPlace(item.place), value = renderedValues.get(item.place), unit = activeMetricDetails().unit, background = item.background || state.backgroundColor, ink = item.ink || (item.background ? designInk(background) : state.layoutTextColor);
    const detail = state.mapMode === "categories" ? categoryForPlace(item.place)?.name || "Unassigned" : Number.isFinite(value) ? `${statisticText(value)}${unit && unit !== "%" ? ` ${unit}` : ""}` : "No statistic";
    const lines = [...(item.text || feature?.name || "Place not on this map").split(/\r?\n/), ...(feature ? [detail] : [])], weight = (index) => index === lines.length - 1 && feature ? "800" : item.weight;
    const width = Math.max(...lines.map((line, index) => wide(line, size, weight(index)))) + size * 1.4, height = lines.length * size * 1.3 + size * 0.9;
    add("rect", { x: 0, y: 0, width, height, rx: item.radius, fill: background, stroke: item.color, "stroke-width": 1.2 });
    lines.forEach((line, index) => text(line, size * 0.7, size * (1.35 + index * 1.3), size, ink, { weight: weight(index) }));
    return { width, height };
  },
  map: drawSmallMap,
  scale(item, { add, text, ink, color }) {
    // Mercator stretches with latitude, so the bar is exact at the middle of the page.
    const [, y, across, down] = mapViewBox, latitude = latitudeAt(y + down / 2), perKm = 80 / (111.32 * Math.cos(latitude * Math.PI / 180)), unit = across / 400, { size } = item;
    if (mapScene || state.boundarySource !== "generated") { text(mapScene ? "Scale bars need the flat view" : "No scale for sample shapes", 0, size, size, ink); return { width: item.width, height: size * 1.3 }; }
    const longest = item.width * unit / perKm, power = 10 ** Math.floor(Math.log10(longest)), km = [5, 2, 1].find((step) => step * power <= longest) * power, width = km * perKm / unit, thick = size * 0.5;
    add("rect", { x: 0, y: size * 1.4, width, height: thick, fill: "none", stroke: color, "stroke-width": size * 0.08 }); add("rect", { x: 0, y: size * 1.4, width: width / 2, height: thick, fill: color });
    text("0", 0, size, size, ink); text(`${formatNumber(km)} km`, width, size, size, ink, { "text-anchor": "end" });
    return { width, height: size * 1.4 + thick };
  },
  north(item, { add, text, ink, color }) {
    const { width } = item, c = width / 2, size = width * 0.34, middle = size * 1.1 + c, holder = add("g", { transform: `rotate(${mapScene ? state.view3dTurn : 0} ${c} ${middle})` }), part = (d, fill) => holder.appendChild(createSvgElement("path", { d, fill, stroke: color, "stroke-width": width * 0.03, "stroke-linejoin": "round" }));
    if (item.north === "arrow") { part(`M${c} ${middle - c}L${width * 0.86} ${middle + c}L${c} ${middle + c * 0.5}Z`, color); part(`M${c} ${middle - c}L${width * 0.14} ${middle + c}L${c} ${middle + c * 0.5}Z`, "none"); } else for (let turn = 0; turn < 4; turn++) for (const side of [-1, 1]) {
      const point = (x, y) => { const angle = turn * Math.PI / 2; return `${c + x * Math.cos(angle) - y * Math.sin(angle)} ${middle + x * Math.sin(angle) + y * Math.cos(angle)}`; };
      part(`M${point(0, -c)}L${point(side * c * 0.22, -c * 0.22)}L${point(0, 0)}Z`, side > 0 ? color : "none");
    }
    const letter = createSvgElement("text", { x: c, y: size * 0.85, "font-size": size, "font-family": mapFontFamily(item.font), "font-weight": item.weight, fill: ink, "text-anchor": "middle" }); letter.textContent = "N"; holder.appendChild(letter);
    return { width, height: middle + c };
  }
};

function latitudeAt(y) {
  // The boundary projection is linear in Mercator latitude, so two known points give its inverse.
  const at = (degrees) => projectBoundaryCoordinate([120, degrees]).y, mercator = (degrees) => Math.log(Math.tan(Math.PI / 4 + degrees * Math.PI / 360)), low = mercator(5), high = mercator(20);
  return clamp((2 * Math.atan(Math.exp(low + (y - at(5)) / (at(20) - at(5)) * (high - low))) - Math.PI / 2) * 180 / Math.PI, -80, 80);
}

function drawFactList(item, { add, text, paint, wide }) {
  const { size, color } = item, list = item.type === "list", ranked = state.mapMode === "categories" ? [] : rankedPlaces(), bottom = item.source === "bottom";
  const rows = list ? (bottom ? ranked.slice(-item.count).reverse() : ranked.slice(0, item.count)).map((place, index) => [`${item.ranks ? `${bottom ? ranked.length - index : index + 1}. ` : ""}${place.name}`, statisticText(place.value), place.value]) : quickFacts(ranked);
  const title = item.text || (list ? `${bottom ? "Lowest" : "Highest"}: ${state.statisticLabel}` : "Quick facts"), body = rows.length ? rows : [["No numbers on the map yet", ""]], bars = list && item.bars;
  const width = Math.max(size * 18, wide(title, size * 1.15, "800") + size * 2, ...body.map(([name, value]) => wide(name, size, item.weight) + wide(value, size, "700") + size * 4)), rowHeight = size * (bars ? 2.1 : 1.7), height = size * 3.2 + body.length * rowHeight;
  add("rect", { x: 0, y: 0, width, height, rx: item.radius, fill: list ? item.background || state.legendBackgroundColor : paint(), "fill-opacity": list && !item.background ? state.legendBackgroundOpacity : 1, ...outlineOf(item) });
  const ink = item.ink || (!list ? designInk(color) : item.background ? designInk(item.background) : state.legendTextColor), largest = Math.max(1e-9, ...rows.map((row) => Math.abs(row[2] || 0)));
  text(title, size, size * 1.9, size * 1.15, ink, { weight: "800" });
  body.forEach(([name, value, amount], index) => {
    const y = size * 3.4 + index * rowHeight;
    text(name, size, y, size, ink); text(value, width - size, y, size, ink, { "text-anchor": "end", weight: "700" });
    if (bars && Number.isFinite(amount)) add("rect", { x: size, y: y + size * 0.4, width: (width - size * 2) * Math.abs(amount) / largest, height: size * 0.35, rx: size * 0.15, fill: color });
  });
  return { width, height };
}

// Draws one item in page units and returns its size; the caller scales it to the map.
function drawDesignItem(item, group) {
  const add = (tag, attributes) => group.appendChild(createSvgElement(tag, attributes)), anchor = { left: "start", center: "middle", right: "end" }[item.align];
  const pen = {
    add, color: item.color, ink: item.ink || state.layoutTextColor,
    define: (node) => { const defs = createSvgElement("defs", {}); defs.appendChild(node); group.appendChild(defs); },
    wide: (content, size, weight = item.weight) => textWidth(content, size, { font: item.font, weight }),
    text: (content, x, y, size, fill, { weight = item.type === "number" || item.type === "ring" ? "400" : item.weight, ...extra } = {}) => { const node = add("text", { x, y, "font-size": size, "font-family": mapFontFamily(item.font), "font-weight": weight, fill, ...(anchor && anchor !== "start" ? { "text-anchor": anchor } : {}), ...(item.italic ? { "font-style": "italic" } : {}), ...extra }); node.textContent = content; return node; },
    paint: () => { if (!item.color2) return item.color; pen.define(gradientNode(`paint-${item.id}`, item.color, item.color2, item.angle)); return `url(#paint-${item.id})`; }
  };
  const { width, height } = ITEM_DRAWINGS[item.type](item, pen);
  if (item.opacity < 1) group.setAttribute("opacity", item.opacity);
  if (item.shadow !== "none") {
    const [move, blur, strength] = { soft: [2.5, 3, 0.45], solid: [3, 0, 1], glow: [0, 5, 0.95] }[item.shadow], filter = createSvgElement("filter", { id: `shadow-${item.id}`, filterUnits: "userSpaceOnUse", x: -30, y: -30, width: width + 60, height: height + 60 });
    filter.appendChild(createSvgElement("feDropShadow", { dx: move, dy: move, stdDeviation: blur, "flood-color": item.shadowColor, "flood-opacity": strength })); pen.define(filter);
    group.setAttribute("filter", `url(#shadow-${item.id})`);
  }
  return { width, height };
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

function drawSmallMap(item, { add, text, ink, wide }) {
  const { width } = item, size = width * 0.075, features = mapScene ? mapScene.features : renderedFeatures, plain = { weight: "400" };
  const titles = wrapText(item.text || sourceLabel(item.source), width, (line) => wide(line, size)), top = titles.length * size * 1.25 + size * 0.4;
  titles.forEach((line, index) => text(line, 0, size * (1 + index * 1.25), size, ink));
  const join = features.length <= 3000 ? joinForSource(item.source) : null, values = join ? features.map((feature) => join.valueByCode.get(feature.code)).filter(Number.isFinite) : [];
  if (!values.length) {
    text(features.length > 3000 ? "Too many places for a small map" : statisticsRequest ? "Loading…" : "No numbers at this map level", 0, top + size, size * 0.85, ink, plain);
    return { width, height: top + size * 1.6 };
  }
  const bounds = boundsFromFeatures(features), height = width * clamp(bounds.height / bounds.width, 0.4, 2), scale = Math.min(width / bounds.width, height / bounds.height), grid = Math.max(bounds.width, bounds.height) / 900;
  const shared = mapItemShared(item), thresholds = item.source.startsWith("data:") && builtInDataset(item.source.slice(5))?.thresholds;
  const colors = shared ? renderedScale : withState({ bins: 7, ...(thresholds ? { customColors: [], classification: "custom", customThresholds: thresholds, palette: "change" } : { classification: "quantile" }) }, () => buildScale(features, join.valueByCode));
  const fills = new Map();
  for (const feature of features) {
    const value = join.valueByCode.get(feature.code), fill = Number.isFinite(value) ? colors.colorForValue(value) : state.missingColor;
    fills.set(fill, (fills.get(fill) || "") + smallShape(feature, grid));
  }
  const land = add("g", { transform: `translate(${(width - bounds.width * scale) / 2 - bounds.minX * scale} ${top - bounds.minY * scale}) scale(${scale * grid})`, stroke: state.borderColor, "stroke-width": 0.12 / (scale * grid), "stroke-linejoin": "round" });
  for (const [fill, d] of fills) land.appendChild(createSvgElement("path", { d, fill, "fill-rule": "evenodd" }));
  if (shared) return { width, height: top + height };
  // A map with its own colors carries its own key.
  const keyTop = top + height + size * 0.5, step = width / colors.colors.length, low = values.reduce((a, b) => Math.min(a, b)), high = values.reduce((a, b) => Math.max(a, b)), ends = thresholds ? [`${thresholds.split(",")[0]} or less`, `Over${thresholds.slice(thresholds.lastIndexOf(",") + 1)}`] : [formatNumber(low, 1), formatNumber(high, 1)];
  colors.colors.forEach((fill, index) => add("rect", { x: index * step, y: keyTop, width: step, height: size * 0.6, fill }));
  text(ends[0], 0, keyTop + size * 1.6, size * 0.8, ink, plain); text(ends[1], width, keyTop + size * 1.6, size * 0.8, ink, { ...plain, "text-anchor": "end" });
  return { width, height: keyTop + size * 1.8 };
}

function renderDesignItems(viewBox, target, behind = target) {
  if (state.designItems.some((item) => item.type === "callout" && !item.hidden)) target.insertBefore(createSvgElement("g", { class: "callout-lines", "pointer-events": "none" }), target.firstChild);
  // Sizes are fractions of the page, so a design looks the same on a phone, a large screen and in exports.
  const unit = viewBox[2] / 400;
  state.designItems.forEach((item, index) => {
    if (item.hidden) return;
    const group = createSvgElement("g", item.locked && layoutEditor.enabled ? { style: "pointer-events:none" } : {}), inner = createSvgElement("g", { transform: `scale(${unit})` }), size = drawDesignItem(item, inner);
    group.appendChild(inner);
    addLayoutItem(item.id, group, viewBox, item.behind ? behind : target, { width: size.width * unit, height: size.height * unit }, { x: 0.08 + index % 5 * 0.04, y: 0.2 + index % 5 * 0.05 });
  });
  updateCalloutLines();
  showItemHandles();
}

// The page itself. "under" goes beneath the map and "over" above everything.
function pageArt([x, y, width, height]) {
  const { page } = state, unit = width / 400, under = createSvgElement("g", { class: "page-art", "pointer-events": "none" }), over = createSvgElement("g", { class: "page-art", "pointer-events": "none" }), box = { x, y, width, height };
  const add = (tag, attributes, parent = under) => parent.appendChild(createSvgElement(tag, attributes));
  if (!state.transparent) {
    if (page.pageColor2) { add("defs", {}).appendChild(gradientNode("page-gradient", state.backgroundColor, page.pageColor2, page.pageAngle)); add("rect", { ...box, fill: "url(#page-gradient)" }); }
    if (page.pageImage) add("image", { ...box, href: page.pageImage, preserveAspectRatio: "xMidYMid slice", opacity: page.pageImageOpacity });
    if (page.pagePattern !== "none") {
      const step = 14 * page.pagePatternSize * unit, pattern = createSvgElement("pattern", { id: "page-pattern", patternUnits: "userSpaceOnUse", x, y, width: step, height: step }), line = { fill: "none", stroke: page.pagePatternColor, "stroke-width": step * 0.07 };
      if (page.pagePattern === "dots") pattern.appendChild(createSvgElement("circle", { cx: step / 2, cy: step / 2, r: step * 0.1, fill: page.pagePatternColor }));
      else pattern.appendChild(createSvgElement("path", { ...line, d: { grid: `M0 0H${step}M0 0V${step}`, lines: `M${-step / 4} ${step / 4}L${step / 4} ${-step / 4}M0 ${step}L${step} 0M${step * 0.75} ${step * 1.25}L${step * 1.25} ${step * 0.75}`, waves: `M0 ${step / 2}Q${step / 4} ${step * 0.2} ${step / 2} ${step / 2}T${step} ${step / 2}` }[page.pagePattern] }));
      add("defs", {}).appendChild(pattern); add("rect", { ...box, fill: "url(#page-pattern)", opacity: page.pagePatternOpacity });
    }
  }
  if (page.frame !== "none") {
    const line = page.frameWidth * unit, draw = (gap, thick, rx = 0) => add("rect", { x: x + gap, y: y + gap, width: Math.max(0, width - gap * 2), height: Math.max(0, height - gap * 2), rx, fill: "none", stroke: page.frameColor, "stroke-width": thick }, over), gap = page.frameInset / 100 * Math.min(width, height) + line / 2;
    if (page.frame === "corners") { const arm = Math.min(width, height) * 0.09, left = x + gap, right = x + width - gap, top = y + gap, bottom = y + height - gap; add("path", { d: `M${left} ${top + arm}V${top}H${left + arm}M${right - arm} ${top}H${right}V${top + arm}M${right} ${bottom - arm}V${bottom}H${right - arm}M${left + arm} ${bottom}H${left}V${bottom - arm}`, fill: "none", stroke: page.frameColor, "stroke-width": line }, over); }
    else { draw(gap, line, page.frame === "rounded" ? 14 * unit : 0); if (page.frame === "double") draw(gap + line * 1.5 + unit * 2, line * 0.4); }
  }
  return { under, over };
}

// The look of the water next to the land. "size" is the shorter side of the map, "box" the area to cover, and "name" keeps ids apart when several maps share a page.
function coastArt(page, d, size, box, target, name = "coast") {
  const line = size * 0.003 * page.coastWidth, round = { fill: "none", "stroke-linejoin": "round", "stroke-linecap": "round", "pointer-events": "none" }, stroke = { ...round, stroke: page.coastColor };
  const add = (attributes, parent = target, tag = "path") => { const node = createSvgElement(tag, attributes); parent.appendChild(node); return node; }, shore = (attributes, parent) => add({ d, ...attributes }, parent);
  const defs = () => add({}, target, "defs"), area = { x: box[0], y: box[1], width: box[2], height: box[3] };
  const blur = (id, amount, parent) => add({ stdDeviation: amount }, add({ id, filterUnits: "userSpaceOnUse", ...area }, parent, "filter"), "feGaussianBlur");
  switch (page.coast) {
    case "outline": shore({ class: "land-art", ...stroke, "stroke-width": line }); break;
    case "glow": blur(`${name}-glow`, line * 1.2, defs()); shore({ class: "land-art", ...stroke, "stroke-width": line * 3, filter: `url(#${name}-glow)` }); break;
    case "ripples": for (const [times, opacity] of [[4.5, 0.22], [2.8, 0.3], [1.2, 0.5]]) shore({ class: "land-art", ...stroke, "stroke-width": line * times, "stroke-opacity": opacity }); break;
    // Shallow water: each step towards the shore is a little lighter, as on a depth chart.
    case "shallows": for (const [times, opacity] of [[11, 0.28], [7, 0.36], [3.4, 0.55]]) shore({ class: "land-art", ...stroke, "stroke-width": line * times, "stroke-opacity": opacity }); break;
    // A mask cuts the lines, so they also work on blended and patterned backgrounds.
    case "contours": case "engraved": {
      const holder = defs(), mask = add({ id: `${name}-mask`, maskUnits: "userSpaceOnUse", ...area }, holder, "mask");
      if (page.coast === "contours") for (const [times, shade] of [[12.4, "#5a5a5a"], [7.8, "#8c8c8c"], [4.2, "#c8c8c8"], [1.6, "#ffffff"]]) {
        shore({ ...round, stroke: shade, "stroke-width": line * times + line * 0.5 }, mask); shore({ ...round, stroke: "#000000", "stroke-width": Math.max(0, line * times - line * 0.1) }, mask);
      } else {
        const step = line * 1.15, pattern = add({ id: `${name}-lines`, patternUnits: "userSpaceOnUse", x: 0, y: 0, width: step * 4, height: step }, holder, "pattern");
        add({ x: 0, y: step * 0.3, width: step * 4, height: step * 0.32, fill: page.coastColor }, pattern, "rect");
        blur(`${name}-fade`, line * 1.3, holder); shore({ ...round, stroke: "#ffffff", "stroke-width": line * 9, filter: `url(#${name}-fade)` }, mask);
      }
      add({ class: "land-art", "pointer-events": "none", ...area, fill: page.coast === "contours" ? page.coastColor : `url(#${name}-lines)`, mask: `url(#${name}-mask)` }, target, "rect");
    }
  }
}

// Drawn under the land in map units, so it stays put while the map is moved and zoomed.
function renderLandArt(features, box, target) {
  if (typeof drawBasemap === "function") drawBasemap(target);
  const { page } = state, size = Math.min(box[2], box[3]);
  if (page.graticule && !mapScene && state.boundarySource === "generated") {
    const step = [5, 2, 1, 0.5, 0.2, 0.1, 0.05].find((degrees) => box[2] / 80 / degrees >= 4) || 0.02, west = 120 + Math.ceil((box[0] - box[2] - projectBoundaryCoordinate([120, 12]).x) / 80 / step) * step, south = latitudeAt(box[1] + box[3] * 2), north = latitudeAt(box[1] - box[3]), [left, right] = [box[0] - box[2], box[0] + box[2] * 2], at = (lon, lat) => projectBoundaryCoordinate([lon, lat]);
    let d = "";
    for (let lon = west; at(lon, 12).x <= right; lon += step) d += `M${at(lon, 12).x} ${box[1] - box[3]}V${box[1] + box[3] * 2}`;
    for (let lat = Math.ceil(south / step) * step; lat <= north; lat += step) d += `M${left} ${at(120, lat).y}H${right}`;
    target.appendChild(createSvgElement("path", { class: "land-art", d, fill: "none", stroke: page.graticuleColor, "stroke-width": size * 0.0009, "pointer-events": "none" }));
  }
  // ponytail: a shadow or coast around more than 3,000 shapes would slow every move of the map, so large maps go without.
  if (mapScene || features.length > 3000 || (!state.landShadow && page.coast === "none")) return;
  const d = features.map((feature) => mapGeometryPath(feature, true)).join(" "), blur = (id, amount) => { const defs = createSvgElement("defs", {}), filter = createSvgElement("filter", { id, filterUnits: "userSpaceOnUse", x: box[0] - box[2], y: box[1] - box[3], width: box[2] * 3, height: box[3] * 3 }); filter.appendChild(createSvgElement("feGaussianBlur", { stdDeviation: amount })); defs.appendChild(filter); target.appendChild(defs); return `url(#${id})`; };
  const add = (attributes) => target.appendChild(createSvgElement("path", { class: "land-art", d, "pointer-events": "none", ...attributes }));
  if (page.coast !== "none") coastArt(page, d, size, [box[0] - box[2], box[1] - box[3], box[2] * 3, box[3] * 3], target);
  if (state.landShadow) {
    const angle = page.shadowAngle * Math.PI / 180, far = size * page.shadowDistance / 100;
    add({ class: "land-art map-land-shadow", fill: page.shadowColor || mixHex(state.backgroundColor, "#101418", 0.45), transform: `translate(${Math.cos(angle) * far} ${Math.sin(angle) * far})`, ...(page.shadowBlur ? { filter: blur("land-shadow-blur", size * page.shadowBlur / 100) } : {}) });
  }
}

// Neighbours share their border, so each stretch is drawn once; drawn twice, the gaps between dashes would fill up.
function dashedBorders() { return state.page.borderStyle !== "solid" && renderedFeatures.length <= 3000 && !mapScene; }
function renderDashedBorders(features, width, target) {
  const seen = new Set(), name = (point) => `${point.x.toFixed(3)} ${point.y.toFixed(3)}`;
  let d = "";
  for (const feature of features) for (const ring of feature.polygons) {
    let open = false;
    ring.forEach((point, index) => {
      const from = name(point), to = name(ring[(index + 1) % ring.length]), key = from < to ? `${from}|${to}` : `${to}|${from}`;
      if (from === to) return;
      if (seen.has(key)) { open = false; return; }
      seen.add(key); d += open ? `L${to}` : `M${from}L${to}`; open = true;
    });
  }
  target.appendChild(createSvgElement("path", { class: "map-borders", d, fill: "none", stroke: state.borderColor, "stroke-width": width, "stroke-dasharray": state.page.borderStyle === "dashed" ? "4 3" : "0 2.6", "stroke-linecap": state.page.borderStyle === "dotted" ? "round" : "butt", "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke", "pointer-events": "none" }));
}
