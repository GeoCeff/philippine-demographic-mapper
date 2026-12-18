"use strict";

// Pictures of the Earth under the map. They are requested only after someone picks one, and only the edges of the visible area are sent.
// The boundaries use the same Mercator projection as these services, so a picture only needs placing, never bending.
const NASA = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi", EOX = "https://tiles.maps.eox.at/wms";
const BASEMAPS = {
  satellite: { name: "Satellite", server: EOX, layer: "s2cloudless_3857", tone: "#10243a", credit: "Satellite: Sentinel-2 cloudless 2016 by EOX, modified Copernicus Sentinel data" },
  terrain: { name: "Terrain", server: EOX, layer: "terrain_3857", tone: "#0b3358", credit: "Terrain: EOX, © OpenStreetMap contributors and others" },
  light: { name: "Light terrain", server: EOX, layer: "terrain-light_3857", tone: "#f4f6f6", credit: "Terrain: EOX, © OpenStreetMap contributors and others" },
  topography: { name: "Topography", server: NASA, layer: "ASTER_GDEM_Color_Shaded_Relief", tone: "#4c6f93", credit: "Elevation: ASTER GDEM, NASA / METI, via NASA GIBS" },
  relief: { name: "Gray relief", server: NASA, layer: "ASTER_GDEM_Greyscale_Shaded_Relief", tone: "#585858", credit: "Elevation: ASTER GDEM, NASA / METI, via NASA GIBS" },
  ocean: { name: "Ocean floor", server: NASA, layer: "BlueMarble_ShadedRelief_Bathymetry", tone: "#0c2146", credit: "Blue Marble with relief and sea floor, NASA GIBS" },
  night: { name: "City lights", server: NASA, layer: "VIIRS_CityLights_2012", tone: "#05070f", credit: "City lights 2012, NASA GIBS" }
};
const METERS_PER_DEGREE = 111319.49079327358;
const basemap = { id: "", pictures: [], timer: 0, controller: null, pending: null, failed: false };

function basemapActive() { return Boolean(BASEMAPS[state.page.basemap]) && state.boundarySource === "generated" && !mapScene; }
function basemapCredit() { return basemapActive() ? BASEMAPS[state.page.basemap].credit : ""; }

// Map units to Web Mercator meters: west, south, east, north.
function mercatorMeters([x, y, width, height]) {
  const origin = projectBoundaryCoordinate([0, 0]);
  return [x - origin.x, origin.y - y - height, x + width - origin.x, origin.y - y].map((units) => Math.round(units / 80 * METERS_PER_DEGREE));
}
function basemapUrl({ server, layer }, box, pixels) {
  const scale = pixels / Math.max(box[2], box[3]), size = (length) => Math.max(1, Math.round(length * scale));
  return `${server}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=${layer}&STYLES=&SRS=EPSG:3857&BBOX=${mercatorMeters(box).join(",")}&WIDTH=${size(box[2])}&HEIGHT=${size(box[3])}&FORMAT=image/jpeg`;
}

// One picture covers the whole area; a sharper one follows the view when it is zoomed in.
function neededPictures() {
  if (!mapViewBox || !mapFittedViewBox) return [];
  const grow = ([x, y, width, height], by) => [x - width * by, y - height * by, width * (1 + by * 2), height * (1 + by * 2)];
  const boxes = [["wide", mapFittedViewBox, grow(mapFittedViewBox, 0.35)]];
  if (mapViewBox[2] < mapFittedViewBox[2] * 0.8) boxes.push(["close", mapViewBox, grow(mapViewBox, 0.15)]);
  return boxes.filter(([role, view]) => !basemap.pictures.some(({ role: own, box }) => own === role && box[0] <= view[0] && box[1] <= view[1] && box[0] + box[2] >= view[0] + view[2] && box[1] + box[3] >= view[1] + view[3] && box[2] < view[2] * 2.2));
}

function placeBasemap(target = el.mapSvg.querySelector(".map-geography"), arriving = null) {
  if (!target) return;
  target.querySelectorAll(".map-basemap").forEach((node) => node.remove());
  target.prepend(...[...basemap.pictures].sort((a, b) => b.box[2] - a.box[2]).map((picture) => {
    const [x, y, width, height] = picture.box;
    return createSvgElement("image", { class: `map-basemap${picture === arriving ? " is-arriving" : ""}`, href: picture.href, x, y, width, height, preserveAspectRatio: "none", opacity: state.page.basemapOpacity, "pointer-events": "none" });
  }));
}

function drawBasemap(target) {
  if (!target.classList?.contains("map-geography")) return;
  const id = basemapActive() ? state.page.basemap : "";
  if (basemap.id !== id) { basemap.controller?.abort(); clearTimeout(basemap.timer); Object.assign(basemap, { id, pictures: [], pending: null, failed: false }); }
  if (!id) return;
  placeBasemap(target);
  requestBasemap();
}

function requestBasemap() {
  clearTimeout(basemap.timer);
  if (basemapActive()) basemap.timer = setTimeout(loadBasemap, 220);
}
function loadBasemap() {
  clearTimeout(basemap.timer);
  const needed = neededPictures(), { id } = basemap;
  if (!id || !needed.length) { sayBasemap(); return; }
  basemap.controller?.abort();
  const controller = basemap.controller = new AbortController(), pixels = clamp(Math.round((mapCanvasSize?.width || 900) * Math.max(1.5, devicePixelRatio || 1)), 1400, 2048);
  const loading = basemap.pending = Promise.all(needed.map(async ([role, , box]) => {
    const response = await fetch(basemapUrl(BASEMAPS[id], box, pixels), { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) throw new Error("No picture");
    const blob = await response.blob(), href = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });
    if (controller.signal.aborted || basemap.id !== id) return;
    const picture = { role, box, href };
    basemap.pictures = [...basemap.pictures.filter((item) => item.role !== role), picture];
    placeBasemap(undefined, picture);
  })).then(() => { basemap.failed = false; }, () => { if (!controller.signal.aborted) basemap.failed = true; }).finally(() => { if (basemap.pending === loading) { basemap.pending = null; sayBasemap(); } });
  sayBasemap();
}
// Exports wait for a picture that is still on its way.
async function basemapReady() {
  if (!basemapActive()) return;
  loadBasemap();
  await basemap.pending;
  if (basemap.failed) throw new Error("The background map could not be loaded. Check your connection, or choose None under Background map.");
}

function sayBasemap() {
  if (!el.basemapStatus) return;
  el.basemapStatus.textContent = !BASEMAPS[state.page.basemap] ? "Pictures come from NASA and EOX when you choose one. They see which area you view, never your numbers."
    : !basemapActive() ? "Background maps show on flat maps with real boundaries."
    : basemap.pending ? "Loading the picture…"
    : basemap.failed ? "The picture could not be loaded. Check your connection, then move the map to try again."
    : `${BASEMAPS[state.page.basemap].credit}. Area sets (ZIP) leave the picture out.`;
}

function chooseBasemap(id) {
  commitStep();
  const before = state.page.basemap, page = { ...state.page, basemap: BASEMAPS[id] ? id : "none" };
  // Seeing the ground matters more than solid colors, so the land turns see-through until the picture goes away, and drawn water makes room for the real coast.
  if (before === "none" && page.basemap !== "none") Object.assign(page, { landOpacity: page.landOpacity === 1 ? 0.6 : page.landOpacity, coast: "none" });
  if (page.basemap === "none" && page.landOpacity === 0.6) page.landOpacity = 1;
  state.page = page;
  // The tint of the picture that goes away should not stay behind in the legend and name outlines.
  const oldTone = BASEMAPS[before]?.tone, tone = BASEMAPS[page.basemap]?.tone || state.backgroundColor;
  if (oldTone && state.legendBackgroundColor === oldTone) state.legendBackgroundColor = tone;
  if (oldTone && page.labelHalo === oldTone) page.labelHalo = tone;
  keepTextReadable();
  render();
}

// Titles, the legend and place names switch between dark and light when what lies behind them would hide them.
function keepTextReadable() {
  const behind = BASEMAPS[state.page.basemap]?.tone || state.backgroundColor, legend = state.legendBackgroundOpacity > 0.5 ? state.legendBackgroundColor : behind;
  if (contrastRatio(state.page.titleColor || state.layoutTextColor, behind) >= 4.5 && contrastRatio(state.legendTextColor, legend) >= 4.5) return;
  const dark = relativeLuminance(hexToChannels(behind)) < 0.2, ink = dark ? "#f4f8fa" : "#20231f";
  Object.assign(state, { layoutTextColor: ink, legendTextColor: ink, legendBackgroundColor: behind, legendBackgroundOpacity: 0.8 });
  state.page = { ...state.page, titleColor: "", subtitleColor: "", labelColor: dark ? ink : DESIGN_SETTINGS.labelColor, labelHalo: dark ? behind : DESIGN_SETTINGS.labelHalo };
}

const BASEMAP_PREVIEWS = {
  none: ["#ffffff", ["#fdc894", "#ec6a1c", "#8c2d04", "#fd8d3c"], {}], satellite: ["#12304d", ["#4d6b3c", "#3c5a33", "#6c7348", "#52683f"], {}],
  terrain: ["#0f3f6b", ["#b9cdae", "#a3bd98", "#d5d8b8", "#bccfae"], {}], light: ["#dfe9ee", ["#f5f5ef", "#ecefe6", "#f7f3ea", "#eef1ea"], {}],
  topography: ["#4c6f93", ["#7fb069", "#d8b365", "#a6611a", "#9ccc7c"], {}], relief: ["#585858", ["#b9b9b9", "#8f8f8f", "#a5a5a5", "#c9c9c9"], {}],
  ocean: ["#12397a", ["#4f6d3a", "#6a7a44", "#5b6f3d", "#788652"], { coast: "shallows", coastColor: "#5fb6d6", coastWidth: 1.6 }],
  night: ["#05070f", ["#10131f", "#171a28", "#10131f", "#171a28"], { coast: "glow", coastColor: "#ffcf6b", coastWidth: 0.8 }]
};
function bindBasemap() {
  for (const id of ["basemapChoices", "basemapStatus"]) el[id] = document.getElementById(id);
  for (const [id, [sea, land, page]] of Object.entries(BASEMAP_PREVIEWS)) {
    const button = paintChoice(document.createElement("button"), BASEMAPS[id]?.name || "None", lookPreview(`ground-${id}`, { sea, land, page: { ...PLAIN_WATER, ...page }, border: "rgb(255 255 255 / 35%)" }));
    button.dataset.choice = id; el.basemapChoices.append(button);
  }
  el.basemapChoices.addEventListener("click", (event) => { const button = event.target.closest("[data-choice]"); if (button) chooseBasemap(button.dataset.choice); });
}
