"use strict";

// One self-contained HTML file: the map as drawn, hover details, zoom and a data table. It loads nothing from the internet.
const INTERACTIVE_LIMIT = 3000;

function interactivePlaces() {
  const metric = activeMetricDetails(), second = state.symbol === "both" && state.mapMode !== "categories" ? joinForSource(state.bubbleData) : null;
  const places = {};
  for (const feature of renderedFeatures) {
    if (Object.hasOwn(places, feature.code)) continue;
    const value = renderedValues.get(feature.code), parents = placeParents(feature).map(([, name]) => name);
    const main = state.mapMode === "categories" ? categoryForPlace(feature.code)?.name || "Unassigned" : Number.isFinite(value) ? `${formatNumber(value)}${metric.unit ? ` ${metric.unit}` : ""}` : "No statistic";
    places[feature.code] = [feature.name, (parents.length > 1 ? parents.slice(1).reverse() : parents).join(", "), main, ...(second ? [Number.isFinite(second.valueByCode.get(feature.code)) ? formatNumber(second.valueByCode.get(feature.code)) : "No statistic"] : [])];
  }
  return { places, columns: ["Place", "Part of", state.mapMode === "categories" ? "Category" : statisticHeading(), ...(second ? [sourceLabel(state.bubbleData)] : [])] };
}

function interactiveMapHtml(svg) {
  const { places, columns } = interactivePlaces(), title = state.layoutTitle.trim() || state.projectName || "Map";
  // "<" is escaped so no place name can end the script early.
  const data = JSON.stringify({ places, columns }).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:">
<title>${escapeHtml(title)}</title>
<style>
body{margin:0;font:15px/1.45 system-ui,sans-serif;color:#20231f;background:#f4f4f2}
main{max-width:1200px;margin:auto;padding:12px}
#map{position:relative;background:${state.transparent ? "#ffffff" : state.backgroundColor};box-shadow:0 1px 8px #0002}
#map svg{user-select:none;-webkit-user-select:none;display:block;width:100%;height:auto;max-height:calc(100vh - 24px);touch-action:pan-y;cursor:grab}
#map svg.zoomed{touch-action:none}
.map-layout{pointer-events:none}
.map-feature{cursor:pointer;outline:none}.map-feature:hover,.map-feature.on{filter:brightness(.86)}
.map-feature:focus-visible path{stroke:#0a0a0a;stroke-width:2.5}
.zoomed .callout-lines{display:none}
#tools{position:absolute;right:10px;bottom:10px;display:flex;gap:6px}
button{min-width:44px;min-height:44px;border:1px solid #bbb;border-radius:8px;background:#fff;color:#111;font:inherit;cursor:pointer}
#tip{position:fixed;z-index:2;pointer-events:none;max-width:260px;padding:8px 11px;border-radius:8px;background:#fff;color:#111;box-shadow:0 2px 14px #0004}
#tip b,#tip span{display:block}#tip span{color:#555;font-size:13px}#tip strong{font-size:16px}
details{margin-top:12px;background:#fff;padding:10px 14px}summary{cursor:pointer;min-height:28px}
input{font:inherit;padding:9px;margin:8px 0;width:min(100%,320px);box-sizing:border-box}
.scroll{overflow:auto;max-height:70vh}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 10px;border-bottom:1px solid #e5e5e2}th{position:sticky;top:0;background:#fff}
</style></head>
<body><main>
<div id="map">${svg}<div id="tools"><button type="button" data-zoom="1.5" aria-label="Zoom in">+</button><button type="button" data-zoom="0.6667" aria-label="Zoom out">−</button><button type="button" data-zoom="0">Reset</button></div></div>
<div id="tip" role="status" hidden></div>
<details><summary>All numbers as a table</summary><label>Find a place<br><input id="find" type="search"></label><div class="scroll"><table><thead><tr></tr></thead><tbody></tbody></table></div></details>
</main>
<script>
const { places, columns } = ${data};
const svg = document.querySelector("#map svg"), tip = document.getElementById("tip"), land = svg.querySelector(".map-geography"), ns = "http://www.w3.org/2000/svg";
// The land moves inside its clipped frame, so the title and legend stay put.
const pan = document.createElementNS(ns, "g"); pan.append(...land.childNodes); land.append(pan);
const frame = svg.viewBox.baseVal;
let zoom = 1, x = 0, y = 0, drag = null, moved = false;
const touches = new Map();
function place() {
  const limit = (value, start, size) => Math.min(start * (1 - zoom), Math.max((start + size) * (1 - zoom), value));
  x = limit(x, frame.x, frame.width); y = limit(y, frame.y, frame.height);
  pan.setAttribute("transform", "translate(" + x + " " + y + ") scale(" + zoom + ")");
  svg.classList.toggle("zoomed", zoom > 1);
}
function at(clientX, clientY) { return new DOMPoint(clientX, clientY).matrixTransform(svg.getScreenCTM().inverse()); }
function zoomBy(factor, point = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 }) {
  const next = Math.min(40, Math.max(1, zoom * factor)), ratio = next / zoom;
  x = point.x - (point.x - x) * ratio; y = point.y - (point.y - y) * ratio; zoom = next; place();
}
function show(group, left, top) {
  document.querySelectorAll(".map-feature.on").forEach((node) => node.classList.remove("on"));
  const entry = group && places[group.dataset.code];
  tip.hidden = !entry;
  if (!entry) return;
  document.querySelectorAll('[data-code="' + CSS.escape(group.dataset.code) + '"]').forEach((node) => node.classList.add("on"));
  const line = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  tip.replaceChildren(line("b", entry[0]), line("span", entry[1]), line("strong", entry[2]), line("span", columns[2]), ...(entry[3] ? [line("strong", entry[3]), line("span", columns[3])] : []));
  tip.style.left = Math.max(4, Math.min(left + 14, innerWidth - tip.offsetWidth - 8)) + "px";
  tip.style.top = Math.max(4, Math.min(top + 14, innerHeight - tip.offsetHeight - 8)) + "px";
}
const groupOf = (event) => event.target.closest?.(".map-feature");
svg.addEventListener("pointerdown", (event) => {
  touches.set(event.pointerId, event); moved = false;
  drag = { x: event.clientX, y: event.clientY };
});
svg.addEventListener("pointermove", (event) => {
  if (!touches.has(event.pointerId)) { if (event.pointerType === "mouse") show(groupOf(event), event.clientX, event.clientY); return; }
  const before = [...touches.values()]; touches.set(event.pointerId, event); const now = [...touches.values()];
  if (now.length === 2) {
    const gap = (pair) => Math.hypot(pair[0].clientX - pair[1].clientX, pair[0].clientY - pair[1].clientY) || 1;
    moved = true; zoomBy(gap(now) / gap(before), at((now[0].clientX + now[1].clientX) / 2, (now[0].clientY + now[1].clientY) / 2)); return;
  }
  if (!moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
  if (!moved) { moved = true; if (zoom > 1) svg.setPointerCapture(event.pointerId); show(null); }
  if (zoom === 1) return;
  const from = at(drag.x, drag.y), to = at(event.clientX, event.clientY);
  x += to.x - from.x; y += to.y - from.y; drag = { x: event.clientX, y: event.clientY }; place();
});
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, (event) => touches.delete(event.pointerId));
svg.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") show(null); });
svg.addEventListener("click", (event) => { if (!moved) show(groupOf(event), event.clientX, event.clientY); });
// Plain scrolling moves the page; Ctrl or Command with the wheel zooms, as on other embedded maps.
svg.addEventListener("wheel", (event) => { if (!event.ctrlKey && !event.metaKey) return; event.preventDefault(); zoomBy(Math.exp(-Math.max(-240, Math.min(240, event.deltaY)) * .004), at(event.clientX, event.clientY)); }, { passive: false });
document.getElementById("tools").addEventListener("click", (event) => { const factor = event.target.dataset.zoom; if (factor === "0") { zoom = 1; place(); } else if (factor) zoomBy(Number(factor)); });
const seen = new Set();
for (const group of svg.querySelectorAll(".map-feature")) {
  const entry = places[group.dataset.code];
  if (!entry || group.getAttribute("aria-hidden") || seen.has(group.dataset.code)) continue;
  seen.add(group.dataset.code);
  group.tabIndex = seen.size === 1 ? 0 : -1; group.setAttribute("role", "img"); group.setAttribute("aria-label", entry.filter(Boolean).join(", "));
}
const stops = [...svg.querySelectorAll(".map-feature[role]")];
svg.addEventListener("focusin", (event) => { const group = groupOf(event); if (group) { const box = group.getBoundingClientRect(); show(group, box.left + box.width / 2, box.top + box.height / 2); } });
svg.addEventListener("focusout", () => show(null));
svg.addEventListener("keydown", (event) => {
  const index = stops.indexOf(groupOf(event)), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (event.key === "Escape") show(null);
  if (index < 0 || !step) return;
  event.preventDefault(); stops[index].tabIndex = -1;
  const next = stops[(index + step + stops.length) % stops.length]; next.tabIndex = 0; next.focus();
});
const body = document.querySelector("tbody"), cell = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
document.querySelector("thead tr").append(...columns.map((name) => cell("th", name)));
for (const entry of Object.values(places)) { const row = document.createElement("tr"); row.append(...entry.map((text) => cell("td", text))); body.append(row); }
document.getElementById("find").addEventListener("input", (event) => { const wanted = event.target.value.trim().toLowerCase(); for (const row of body.rows) row.hidden = !row.textContent.toLowerCase().includes(wanted); });
</script></body></html>
`;
}

async function exportInteractive() {
  try {
    if (!renderedFeatures.length) throw new Error("There is no map to export yet.");
    if (renderedFeatures.length > INTERACTIVE_LIMIT) throw new Error(`Interactive pages hold up to ${INTERACTIVE_LIMIT.toLocaleString()} places. Choose one area or a wider map level.`);
    exportStatus("Preparing web page…");
    if (typeof basemapReady === "function") await basemapReady();
    await ensureMapFonts();
    const blob = new Blob([interactiveMapHtml(serializeMapSvg())], { type: "text/html;charset=utf-8" });
    downloadBlob(blob, `${slugify(state.projectName || "demographic-map")}.html`);
    exportStatus(`Web page download requested (${(blob.size / 1e6).toFixed(1)} MB). It opens in any browser, even offline.`);
  } catch (error) { exportStatus(`Export failed: ${error.message}`); }
}
