"use strict";

// Ready-made looks: styles for the map, color themes, whole page layouts, and designs people save themselves. None of them change data.
const PAGE_SIZES = {
  portrait: [1600, 2000, "Portrait"], square: [1600, 1600, "Square"], report: [2400, 1800, "Report"], slide: [1920, 1080, "Slide"], story: [1080, 1920, "Story"], banner: [2400, 1200, "Banner"],
  a4: [2480, 3508, "A4 portrait"], a4wide: [3508, 2480, "A4 landscape"], letter: [2550, 3300, "Letter"]
};

const PLAIN_STYLE = { palette: "density", customColors: [], borderColor: "#ffffff", borderWidth: 0.45, missingColor: "#d8ded7", backgroundColor: "#ffffff", transparent: false,
  layoutTextColor: "#20231f", legendTextColor: "#20231f", legendBackgroundColor: "#ffffff", legendBackgroundOpacity: 0.92, landShadow: false, layoutTextScale: 1, legendScale: 1, mapFont: "system", page: DESIGN_SETTINGS };
const styleOf = (values, page = {}) => ({ ...PLAIN_STYLE, ...values, page: { ...DESIGN_SETTINGS, ...page } });
// Text, title and legend in one color, on a legend without a card.
const inkOf = (color) => ({ layoutTextColor: color, legendTextColor: color, legendBackgroundOpacity: 0 });
const STYLE_TEMPLATES = {
  report: PLAIN_STYLE,
  slides: styleOf({ palette: "cividis", layoutTextScale: 1.4, legendScale: 1.4, exportWidth: 2400, exportHeight: 1800 }),
  poster: styleOf({ ...inkOf("#f4f1ea"), palette: "bay", borderColor: "#1b1d21", borderWidth: 0.3, missingColor: "#4a4e55", backgroundColor: "#24262b", legendBackgroundColor: "#24262b" }),
  sea: styleOf({ borderColor: "#5d6f78", borderWidth: 0.4, missingColor: "#f3f1e7", backgroundColor: "#d6e9f2", legendBackgroundOpacity: 0.6, landShadow: true }),
  infographic: styleOf({ ...inkOf("#1d4f46"), palette: "emerald", missingColor: "#cfd8d4", backgroundColor: "#eef0ee", landShadow: true }),
  print: styleOf({ palette: "monoInk", borderColor: "#404740", borderWidth: 0.6, missingColor: "#ffffff", layoutTextColor: "#000000", legendTextColor: "#000000" }),
  atlas: styleOf({ ...inkOf("#24414f"), customColors: ["#f6edcf", "#e3c98a", "#b98a4a", "#6d4522"], borderColor: "#7d6a4c", borderWidth: 0.35, missingColor: "#f4efe0", backgroundColor: "#d9eaf0", mapFont: "lora" }, { coast: "ripples", coastColor: "#8fc3d6", graticule: true, graticuleColor: "#a9c8d4", frame: "double", frameColor: "#24414f", titleWeight: "700" }),
  newspaper: styleOf({ ...inkOf("#1c1a17"), customColors: ["#ebe1cd", "#b99a72", "#4a3524"], borderColor: "#f5f0e6", borderWidth: 0.4, missingColor: "#ddd6c6", backgroundColor: "#f5f0e6", mapFont: "bitter" }, { titleFont: "playfair", titleWeight: "900", titleSize: 1.35, coast: "outline", coastColor: "#1c1a17", coastWidth: 0.5 }),
  blueprint: styleOf({ ...inkOf("#e6f1ff"), customColors: ["#2d5f9e", "#6ea0dc", "#e6f1ff"], borderColor: "#174a86", borderWidth: 0.4, missingColor: "#24558f", backgroundColor: "#174a86", legendBackgroundColor: "#174a86", mapFont: "spacegrotesk" }, { pagePattern: "grid", pagePatternColor: "#ffffff", pagePatternOpacity: 0.12, coast: "outline", coastColor: "#e6f1ff", coastWidth: 0.6, frame: "corners", frameColor: "#e6f1ff", labelColor: "#ffffff", labelHalo: "#174a86" }),
  minimal: styleOf({ customColors: ["#ededed", "#9a9a9a", "#141414"], borderWidth: 0.35, missingColor: "#f7f7f7", legendBackgroundOpacity: 0, mapFont: "geist" }, { titleWeight: "500", titleSize: 1.2, legendLayout: "bar", coast: "outline", coastColor: "#c9c9c9", coastWidth: 0.5 }),
  sunset: styleOf({ ...inkOf("#fff4ea"), customColors: ["#ffe3a8", "#ff9f6b", "#c2416b", "#5a1f5c"], borderColor: "#ffffff", borderWidth: 0.3, missingColor: "#d9b7bd", backgroundColor: "#f0805a", legendBackgroundColor: "#7a2a5c", mapFont: "montserrat" }, { pageColor2: "#4d2a6b", shadowColor: "#3a1b4d", labelHalo: "#fff4ea" }),
  night: styleOf({ ...inkOf("#e8f2ff"), customColors: ["#1f3557", "#3f79c9", "#9fd0ff", "#ffffff"], borderColor: "#0c1424", borderWidth: 0.3, missingColor: "#263349", backgroundColor: "#0c1424", legendBackgroundColor: "#0c1424", mapFont: "spacegrotesk" }, { coast: "glow", coastColor: "#3f79c9", coastWidth: 2, labelColor: "#ffffff", labelHalo: "#0c1424" }),
  classroom: styleOf({ customColors: ["#fff0b8", "#ffc145", "#f0803c", "#b23a48"], borderColor: "#5b4636", borderWidth: 0.6, missingColor: "#f3ece0", backgroundColor: "#bfe3ea", legendBackgroundOpacity: 0.9, landShadow: true, mapFont: "nunito" }, { pagePattern: "waves", pagePatternColor: "#ffffff", pagePatternOpacity: 0.5, shadowColor: "#5f9dab", legendRadius: 1.2, legendSwatch: "round", frame: "rounded", frameColor: "#5b4636", frameWidth: 2 }),
  fiesta: styleOf({ customColors: ["#ffe9a8", "#f7a325", "#e4572e", "#8b1e5b"], missingColor: "#efe3d3", backgroundColor: "#fff7e8", legendBackgroundOpacity: 0, landShadow: true, mapFont: "oswald", layoutTextColor: "#4a1942", legendTextColor: "#4a1942" }, { pagePattern: "dots", pagePatternColor: "#e4572e", pagePatternOpacity: 0.22, shadowColor: "#2a9d8f", titleColor: "#c2253b", titleCaps: true, titleSpacing: 0.04 })
};
const STYLE_NAMES = { report: "Report", slides: "Slides", poster: "Dark poster", sea: "Blue sea", infographic: "Green infographic", print: "Black and white print", atlas: "Old atlas", newspaper: "Newspaper", blueprint: "Blueprint", minimal: "Minimal gray", sunset: "Sunset", night: "Night glow", classroom: "Classroom", fiesta: "Fiesta" };

// [name, page, text, main color, second color, map colors from low to high, no data, borders]
const COLOR_THEMES = {
  island: ["Island", "#eaf3f6", "#123a4a", "#0f7c8f", "#f2a541", ["#d3eaef", "#5fb0bf", "#0b4f63"], "#f7f4ea", "#ffffff"],
  mango: ["Mango", "#fff6e3", "#4a2f10", "#d96f14", "#2f7d5b", ["#fde2a0", "#f3a53a", "#a4460c"], "#ece3d0", "#ffffff"],
  laguna: ["Laguna", "#eef4ec", "#1f4030", "#2d7d57", "#d9903d", ["#d5e8ca", "#6fb07f", "#14523a"], "#e2e0d6", "#ffffff"],
  sky: ["Sky", "#dff0fb", "#12324f", "#1d6fb8", "#f2c037", ["#f3f9fd", "#8ec1e8", "#124a86"], "#ece9df", "#5f7f99"],
  terracotta: ["Terracotta", "#f8ebe2", "#43241a", "#b8502f", "#4f7f72", ["#f2d3bf", "#d27d55", "#7a2d17"], "#e3ddd6", "#ffffff"],
  hibiscus: ["Hibiscus", "#fdf1f4", "#4e1935", "#c23a63", "#2a7f86", ["#f9d9e2", "#dc6f90", "#7a1f46"], "#e8e0e2", "#ffffff"],
  newsprint: ["Newsprint", "#f3efe6", "#1c1a17", "#8c2f1b", "#3c5a66", ["#e6dac2", "#b99a72", "#4a3524"], "#dcd6ca", "#f3efe6"],
  ink: ["Ink", "#ffffff", "#111111", "#111111", "#8a8a8a", ["#e8e8e8", "#9a9a9a", "#1a1a1a"], "#f5f5f5", "#ffffff"],
  midnight: ["Midnight", "#10172a", "#eef2fb", "#6ea8fe", "#ffd166", ["#24365c", "#4f86d9", "#d6e7ff"], "#2b3348", "#10172a"],
  charcoal: ["Charcoal", "#222326", "#f4f1ea", "#f2b632", "#e2725b", ["#54452a", "#c98a1e", "#ffe6a3"], "#3a3c41", "#222326"],
  twilight: ["Twilight", "#2a1b3d", "#f7ecff", "#ff8fa3", "#ffd27d", ["#4b3168", "#b0548f", "#ffc2a1"], "#3c2d50", "#2a1b3d"],
  neon: ["Neon", "#0b0f14", "#e8fff6", "#19e3a4", "#ff4fa3", ["#143f37", "#12a67a", "#9dffd9"], "#232a32", "#0b0f14"]
};

function applyColorTheme(id) {
  commitStep();
  const [, page, ink, main, second, colors, missing, border] = COLOR_THEMES[id];
  Object.assign(state, { backgroundColor: page, transparent: false, ...inkOf(ink), legendBackgroundColor: page, missingColor: missing, borderColor: border });
  // Maps of increase and decrease keep their two-sided colors.
  if (!PALETTES[state.palette].twoSided) Object.assign(state, { customColors: [...colors], reverseColors: false });
  state.page = { ...state.page, pageColor2: "", pagePatternColor: main, frameColor: ink, shadowColor: "", coastColor: main, graticuleColor: mixHex(page, ink, 0.3), titleColor: "", subtitleColor: "", legendOutline: "", labelColor: ink, labelHalo: page };
  let turn = 0;
  for (const item of state.designItems) {
    if (["text", "line", "scale", "north"].includes(item.type)) item.color = ink;
    else if (item.type === "shape") { item.color = mixHex(page, turn++ % 2 ? second : main, 0.25); }
    else if ("color" in item) item.color = item.type === "icon" && turn++ % 2 ? second : main;
    for (const [key, value] of [["color2", ""], ["ink", ""], ["background", item.background && mixHex(page, main, 0.14)], ["track", mixHex(page, ink, 0.18)], ["outline", item.outline && ink], ["shadowColor", "#10141a"]]) if (key in item) item[key] = value || "";
  }
  render(); syncDesignControls(true);
}

// "frame" is the part of the page the map fills: left, top, right, bottom.
const DESIGN_LAYOUTS = {
  infographic: { name: "Infographic", style: "infographic", font: "montserrat", frame: [0.46, 0.31, 0.97, 0.92], legend: { x: 0.05, y: 0.36 },
    items: [["number", { source: "total", size: 34 }, { x: 0.05, y: 0.13 }], ["facts", { size: 8 }, { x: 0.05, y: 0.76 }], ["list", { source: "top", size: 8 }, { x: 0.56, y: 0.1 }]] },
  poster: { name: "Dark poster", style: "poster", font: "bebas", textScale: 1.25, frame: [0.4, 0.31, 0.97, 0.92], legend: { x: 0.05, y: 0.36 },
    items: [["number", { source: "highest", color: "#f2b632" }, { x: 0.05, y: 0.13 }], ["list", { source: "top", size: 9, color: "#f2b632" }, { x: 0.56, y: 0.08 }]] },
  social: { name: "Social post", style: "sea", size: "square", font: "montserrat", frame: [0.42, 0.25, 0.97, 0.92], legend: { x: 0.05, y: 0.42 },
    items: [["number", { source: "highest", size: 30, color: "#0b4f6c" }, { x: 0.05, y: 0.14 }], ["list", { source: "top", count: 3, size: 8, color: "#0b4f6c" }, { x: 0.56, y: 0.04 }]] },
  report: { name: "Report figure", style: "report", size: "report", frame: [0.2, 0.12, 0.63, 0.9], legend: { x: 0.04, y: 0.2 },
    items: [["list", { source: "top", size: 6.5, color: "#35566b" }, { x: 0.66, y: 0.14 }], ["facts", { size: 7, color: "#e8eef1" }, { x: 0.66, y: 0.56 }], ["scale", { size: 6, width: 60 }, { x: 0.05, y: 0.82 }]] },
  compare: { name: "Compare years", style: "report", size: "report", frame: [0.52, 0.14, 0.96, 0.9], legend: { x: 0.05, y: 0.7 }, legendColumns: 2, items: [] },
  story: { name: "Story", style: "sunset", size: "story", textScale: 1.3, frame: [0.1, 0.27, 0.9, 0.76], legend: { x: 0.07, y: 0.77 }, legendColumns: 2,
    items: [["number", { source: "highest", size: 44, color: "#ffe3a8", ink: "#fff4ea" }, { x: 0.07, y: 0.14 }]] },
  slide: { name: "Slide", style: "minimal", size: "slide", frame: [0.02, 0.06, 0.4, 0.94], legend: { x: 0.45, y: 0.76 }, title: { x: 0.45, y: 0.08 }, page: { legendLayout: "bar" },
    items: [["chart", { count: 8, width: 190, height: 42, text: "Highest places", background: "" }, { x: 0.45, y: 0.2 }], ["line", { width: 210, height: 1, color: "#141414" }, { x: 0.45, y: 0.17 }]] },
  magazine: { name: "Magazine", style: "newspaper", frame: [0.36, 0.22, 0.97, 0.86], legend: { x: 0.05, y: 0.62 }, title: { x: 0.05, y: 0.045 },
    items: [["line", { width: 360, height: 2, color: "#1c1a17" }, { x: 0.05, y: 0.03 }], ["text", { text: "Where the numbers are highest, and what the map shows.", font: "lora", size: 11, weight: "400", italic: true, wrap: 110, color: "#1c1a17" }, { x: 0.05, y: 0.2 }], ["number", { source: "highest", size: 30, color: "#8c2f1b", font: "playfair", weight: "900" }, { x: 0.05, y: 0.4 }]] },
  ranking: { name: "Ranking", style: "classroom", title: { x: 0.07, y: 0.07 }, frame: [0.5, 0.38, 0.95, 0.88], legend: { x: 0.53, y: 0.07 }, legendScale: 0.8,
    items: [["list", { source: "top", count: 12, ranks: true, size: 9, color: "#f0803c", background: "#ffffff", radius: 14, shadow: "soft", shadowColor: "#3a7482" }, { x: 0.06, y: 0.16 }]] },
  dashboard: { name: "Dashboard", style: "night", size: "slide", frame: [0.3, 0.1, 0.66, 0.9], legend: { x: 0.04, y: 0.54 }, source: { x: 0.04, y: 0.925 },
    items: [["shape", { width: 98, height: 54, color: "#18253d", radius: 6 }, { x: 0.04, y: 0.2 }], ["number", { source: "highest", size: 22, color: "#9fd0ff" }, { x: 0.065, y: 0.27 }], ["shape", { width: 122, height: 186, color: "#18253d", radius: 6 }, { x: 0.665, y: 0.08 }], ["chart", { count: 6, width: 108, height: 36, color: "#9fd0ff" }, { x: 0.685, y: 0.1 }], ["chart", { chart: "groups", width: 108, height: 36 }, { x: 0.685, y: 0.53 }]] }
};

async function applyDesignLayout(name) {
  const layout = DESIGN_LAYOUTS[name];
  if (!layout) return;
  commitStep();
  // A page about numbers needs some: an empty map starts from the 2024 census.
  if (!state.builtInData && !state.importedRows.length && !Object.keys(state.placeOverrides).length && state.mapMode !== "categories") await showPopulation("perKm2");
  const compare = name === "compare" ? compareSources() : [];
  if (name === "compare" && (!compare.length || state.mapMode === "categories")) { el.designStatus.textContent = "Comparing needs numbers for more than one year. Choose population or poverty in Data, or import a file with another number column."; return; }
  const [exportWidth, exportHeight] = PAGE_SIZES[layout.size || "portrait"], style = JSON.parse(JSON.stringify(STYLE_TEMPLATES[layout.style]));
  // Maps of increase and decrease keep their two-sided colors.
  if (PALETTES[state.palette].twoSided) { delete style.palette; style.customColors = []; }
  Object.assign(state, style, { exportWidth, exportHeight, designItems: [], layoutPositions: { legend: { ...layout.legend }, ...(layout.title ? { title: { ...layout.title } } : {}), ...(layout.source ? { source: { ...layout.source } } : {}) }, showLayoutText: true, layoutTextScale: layout.textScale || 1, legendScale: layout.legendScale || 1, legendColumns: layout.legendColumns || 1, ...(layout.font ? { mapFont: layout.font } : {}) });
  Object.assign(state.page, layout.page);
  // Circles cannot share the main map's colors, so a comparison shows totals as a rate per area.
  if (name === "compare" && state.symbol === "bubbles") Object.assign(state, { symbol: "fill", ...(builtInDataset()?.count ? { rate: "perKm2" } : {}) });
  for (const [type, values, position] of layout.items) addDesignItem(type, values, { ...position });
  compare.forEach((source, index) => addDesignItem("map", { source, shared: sharesColors(source), width: compare.length > 1 ? 88 : 96 }, { x: compare.length > 1 ? 0.04 + index * 0.25 : 0.12, y: 0.13 }));
  layoutEditor.selected = ""; layoutEditor.also = [];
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

// A saved design is the look of a page: style, items and their places. The numbers, area and title stay with each map.
const DESIGN_KEYS = [...Object.keys(PLAIN_STYLE), "designItems", "layoutPositions", "exportWidth", "exportHeight", "legendColumns", "showLayoutText", "showMapLegend", "reverseColors", "view3d", "view3dTurn", "view3dTilt", "view3dHeight"];
async function listSavedDesigns() {
  const saved = await recoveryStore("list", "design:").catch(() => []);
  el.savedDesignList.innerHTML = saved.map(({ key, value }) => `<div class="layer-row"><button type="button" data-use-design="${escapeAttr(key)}">${escapeHtml(value.name)}</button><button type="button" data-delete-design="${escapeAttr(key)}" aria-label="Delete ${escapeAttr(value.name)}">Delete</button></div>`).join("");
}
async function saveDesign() {
  const name = el.savedDesignInput.value.trim().slice(0, 80);
  if (!name) { el.savedDesignStatus.textContent = "Type a name for this design first."; el.savedDesignInput.focus(); return; }
  try {
    const key = `design:${name.toLowerCase()}`, replaced = await recoveryStore("get", null, key);
    await recoveryStore("put", { name, look: JSON.parse(JSON.stringify(Object.fromEntries(DESIGN_KEYS.map((entry) => [entry, state[entry]])))) }, key);
    el.savedDesignInput.value = ""; el.savedDesignStatus.textContent = `${replaced ? "Updated" : "Saved"} “${name}” in this browser.`;
  } catch (error) { el.savedDesignStatus.textContent = error.message || "The design could not be saved."; }
  listSavedDesigns();
}
async function useSavedDesign(key) {
  const saved = await recoveryStore("get", null, key).catch(() => null), clean = saved && validateProjectState({ ...JSON.parse(JSON.stringify(projectPayload().state)), ...saved.look });
  if (!clean) { el.savedDesignStatus.textContent = "This design could not be opened."; return; }
  Object.assign(state, Object.fromEntries(DESIGN_KEYS.map((entry) => [entry, clean[entry]])));
  layoutEditor.selected = ""; layoutEditor.also = []; mapViewBox = null;
  updatePagePreview(); render(); syncDesignControls(true); queueProjectSession();
  el.savedDesignStatus.textContent = `“${saved.name}” applied. Undo brings the earlier design back.`;
}

function bindDesignPresets() {
  for (const id of ["savedDesignList", "savedDesignInput", "savedDesignStatus"]) el[id] = document.getElementById(id);
  const layouts = document.getElementById("designLayouts"), themes = document.getElementById("designThemes");
  layouts.innerHTML = Object.entries(DESIGN_LAYOUTS).map(([id, { name }]) => `<button type="button" data-layout="${id}">${name}</button>`).join("");
  layouts.addEventListener("click", (event) => { if (event.target.dataset.layout) applyDesignLayout(event.target.dataset.layout); });
  // The swatches are SVG because the page allows no styles made up at run time from data.
  themes.innerHTML = Object.entries(COLOR_THEMES).map(([id, [name, page, ink, main, second, colors]]) => `<button type="button" data-theme-id="${id}"><svg viewBox="0 0 60 16" aria-hidden="true">${[page, ink, main, second, colors[1], colors[2]].map((color, index) => `<rect x="${index * 10}" width="10" height="16" fill="${color}"/>`).join("")}</svg>${name}</button>`).join("");
  themes.addEventListener("click", (event) => { const button = event.target.closest("[data-theme-id]"); if (button) applyColorTheme(button.dataset.themeId); });
  document.getElementById("saveDesignButton").addEventListener("click", saveDesign);
  el.savedDesignList.addEventListener("click", async (event) => {
    const { useDesign, deleteDesign } = event.target.dataset;
    if (useDesign) useSavedDesign(useDesign);
    // A second press confirms, since a deleted design cannot be brought back.
    if (deleteDesign && event.target.textContent === "Delete") event.target.textContent = "Really delete?";
    else if (deleteDesign) { await recoveryStore("delete", null, deleteDesign).catch(() => {}); el.savedDesignStatus.textContent = "Design deleted."; listSavedDesigns(); }
  });
  el.styleTemplateSelect.innerHTML = `<option value="">Choose a style…</option>${Object.entries(STYLE_NAMES).map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}`;
  listSavedDesigns();
}
