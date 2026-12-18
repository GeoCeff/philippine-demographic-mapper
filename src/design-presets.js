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

// [name, sea, text, page settings]. A water style changes the sea and the words on it, never the land or its numbers.
const WATER_STYLES = {
  paper: ["Plain paper", "#ffffff", "#20231f", {}],
  reef: ["Shallow reef", "#a9d6e5", "#12384a", { coast: "shallows", coastColor: "#f0fbfa", coastWidth: 2 }],
  ripples: ["Soft ripples", "#dcecf2", "#24414f", { coast: "ripples", coastColor: "#86bdd2", coastWidth: 4 }],
  chart: ["Nautical chart", "#e6f0f3", "#1f3f4d", { coast: "contours", coastColor: "#4f8ba1", coastWidth: 3, graticule: true, graticuleColor: "#b7ced7" }],
  engraved: ["Engraved", "#f5f0e3", "#33302a", { coast: "engraved", coastColor: "#6d6a5f", coastWidth: 3 }],
  mist: ["Morning mist", "#eef2f3", "#2c3a40", { coast: "glow", coastColor: "#b4cbd4", coastWidth: 5 }],
  waves: ["Paper waves", "#cfe7ec", "#1d4552", { pagePattern: "waves", pagePatternColor: "#ffffff", pagePatternSize: 0.8, pagePatternOpacity: 0.65 }],
  deep: ["Deep ocean", "#2c7796", "#f2fafc", { pageColor2: "#0f3a57", coast: "shallows", coastColor: "#6fc0cf", coastWidth: 2 }],
  night: ["Night sea", "#0e1a2b", "#e6effa", { coast: "glow", coastColor: "#3d7fb8", coastWidth: 4, graticule: true, graticuleColor: "#22344d" }]
};
const PLAIN_WATER = Object.fromEntries(["pageColor2", "pageAngle", "pagePattern", "pagePatternColor", "pagePatternSize", "pagePatternOpacity", "coast", "coastColor", "coastWidth", "graticule", "graticuleColor"].map((key) => [key, DESIGN_SETTINGS[key]]));
function waterSettings(id) { const [, sea, ink, page] = WATER_STYLES[id]; return { sea, ink, page: { ...PLAIN_WATER, ...page } }; }
function currentWater() { return Object.keys(WATER_STYLES).find((id) => { const { sea, page } = waterSettings(id); return !state.transparent && state.backgroundColor === sea && Object.entries(page).every(([key, value]) => state.page[key] === value); }) || ""; }
function applyWater(id) {
  commitStep();
  const { sea, ink, page } = waterSettings(id), { basemap, landOpacity } = state.page;
  Object.assign(state, { backgroundColor: sea, transparent: false, layoutTextColor: ink, legendTextColor: ink, legendBackgroundColor: sea, legendBackgroundOpacity: id === "paper" ? 0.92 : 0.75, page: { ...state.page, ...page, basemap: "none", landOpacity: basemap !== "none" && landOpacity === 0.6 ? 1 : landOpacity, titleColor: "", subtitleColor: "", ...(relativeLuminance(hexToChannels(ink)) > 0.5 ? { labelColor: ink, labelHalo: sea } : { labelColor: DESIGN_SETTINGS.labelColor, labelHalo: DESIGN_SETTINGS.labelHalo }) } });
  keepTextReadable();
  render();
}

// Cebu and its neighbours, simplified, for the small pictures on style buttons.
const PREVIEW_ISLANDS = ["M37.1 38.8L37.8 37.0L38.3 35.2L39.7 34.0L41.0 32.9L41.9 31.1L42.6 29.6L43.9 27.9L44.2 26.2L44.5 24.4L46.0 23.3L47.0 21.8L47.9 20.0L49.3 18.4L48.9 16.6L50.0 14.7L50.4 13.1L51.6 11.8L52.4 10.1L53.8 9.1L54.5 6.8L55.3 4.9L55.9 2.7L57.1 1.0L57.5 -0.6L56.3 -2.0L57.6 -3.7L58.6 -5.6L57.9 -7.3L59.0 -9.1L59.9 -10.9L61.7 -11.5L62.1 -9.7L61.4 -7.8L60.9 -5.9L59.8 -4.2L61.1 -3.1L61.6 -1.0L61.4 0.9L61.3 2.6L61.8 4.2L61.2 6.0L60.5 7.9L60.5 9.7L60.8 12.0L61.1 14.3L61.1 16.3L61.2 18.0L60.5 19.8L60.0 21.5L60.4 23.2L58.9 24.1L57.5 22.9L57.1 20.7L56.7 18.8L55.0 18.8L53.5 20.4L52.2 21.8L51.3 23.2L51.6 25.0L53.2 25.0L54.1 26.8L53.8 28.4L52.1 28.5L50.7 30.0L49.3 31.1L48.3 32.5L47.9 34.2L46.3 35.1L45.7 36.6L46.0 38.3L45.7 40.2L45.3 42.2L43.6 43.4L42.5 45.1L42.6 46.7L41.6 48.4L41.3 50.0L40.4 51.8L39.9 53.8L38.8 55.7L37.1 57.1L36.2 58.6L34.7 59.9L33.7 58.1L33.7 56.2L33.9 54.5L34.3 52.7L34.6 50.9L34.9 48.9L35.2 47.2L35.5 45.4L36.4 43.9L37.1 42.2L37.4 40.3L36.2 39.0ZM50.9 -10.5L51.6 -8.6L52.9 -6.7L50.9 -6.7L49.3 -7.6L48.6 -9.1L49.2 -10.8L49.8 -12.4L50.8 -10.9ZM77.2 13.3L75.4 13.3L73.7 14.0L72.1 14.7L70.4 14.8L71.3 13.2L71.7 11.1L73.3 10.5L74.2 11.9L75.5 10.8L77.2 10.1L78.7 11.3L78.3 13.1Z","M58.0 52.4L56.3 51.8L54.5 51.2L54.5 49.5L54.5 47.9L52.9 47.6L52.0 46.2L52.2 44.5L53.4 43.1L54.5 41.7L55.7 40.4L57.7 39.8L59.1 38.9L60.8 38.8L61.8 37.4L62.3 35.3L64.0 34.2L65.0 32.8L66.3 31.6L68.5 31.2L70.4 31.5L72.2 31.6L73.7 32.3L75.6 33.5L77.2 34.7L78.8 34.9L80.6 35.8L81.4 37.5L80.6 39.3L81.7 40.7L81.0 42.4L79.4 43.1L81.0 44.0L82.3 45.6L81.8 47.2L79.9 47.9L78.7 46.6L77.2 47.7L75.4 48.5L75.1 50.2L73.7 51.2L72.1 51.8L70.3 52.6L68.4 52.5L66.6 52.5L64.9 52.7L63.1 53.1L61.4 53.0L59.6 52.7L58.0 52.4ZM54.5 53.1L52.7 54.4L50.7 54.8L49.4 53.2L51.2 52.4L52.9 51.7L54.7 51.6ZM82.7 34.2L80.8 34.3L80.8 32.5L82.7 31.7L82.8 33.7Z","M27.8 20.7L28.4 22.7L29.3 24.4L29.7 27.0L28.2 29.1L26.8 30.8L25.6 32.8L24.6 34.6L23.2 36.7L22.5 38.5L21.8 40.8L20.6 42.2L19.2 44.0L17.9 45.4L16.4 47.2L15.0 48.9L13.7 50.6L12.4 52.1L10.5 54.1L8.7 56.2L7.0 58.0L5.4 57.3L4.6 55.8L3.7 54.4L2.3 52.9L1.9 51.2L0.4 50.4L0.5 48.8L-0.3 47.0L-0.5 45.3L-1.0 43.6L0.1 42.4L1.3 40.7L1.7 38.9L3.3 38.1L5.4 38.1L7.3 38.3L9.0 38.4L11.1 37.6L12.7 36.2L14.0 35.1L15.7 35.1L17.0 33.9L17.2 32.1L16.5 29.8L16.5 27.8L16.4 26.0L17.2 23.9L17.0 21.9L15.7 20.5L15.5 18.7L15.1 17.0L16.8 16.5L17.9 15.2L19.6 14.7L21.9 15.1L23.0 13.7L25.2 12.8L26.9 12.4L25.2 11.8L23.4 11.4L21.8 10.4L21.0 8.8L21.1 7.0L20.4 5.1L20.7 3.5L22.3 2.4L24.2 2.2L26.0 1.4L27.4 0.3L29.1 -0.5L30.7 -0.6L32.4 -0.4L33.8 0.6L35.6 1.0L37.2 0.8L39.3 1.5L41.1 1.9L42.0 3.6L42.4 5.2L43.5 6.5L43.0 8.3L41.9 9.6L41.3 11.4L41.0 13.1L40.7 14.7L40.2 16.4L39.3 17.8L37.9 19.2L36.2 20.2L35.6 21.9L33.4 22.1L31.7 21.5L30.1 20.7L27.8 20.7Z","M29.3 57.3L31.2 58.4L31.7 60.3L33.3 62.0L34.2 63.5L33.8 65.2L33.4 66.8L32.6 68.4L31.5 69.9L30.3 71.2L28.8 72.4L27.3 73.9L25.5 73.1L23.7 73.7L22.0 73.6L20.2 72.7L19.5 71.0L18.6 69.2L18.2 67.5L17.5 65.8L17.7 63.5L16.0 62.5L14.1 61.6L12.0 61.3L10.1 61.2L8.6 59.8L6.9 58.6L8.7 56.2L10.1 54.7L11.6 53.1L13.7 50.6L15.0 48.9L16.1 47.5L17.9 45.4L19.2 44.0L20.6 42.2L21.8 40.8L22.4 39.0L22.9 37.4L24.6 34.6L25.6 32.8L26.5 31.1L28.0 29.2L29.3 27.6L29.6 25.9L29.3 23.7L27.4 21.6L30.0 20.7L31.6 20.9L33.2 22.1L35.1 22.8L34.8 24.7L34.8 26.8L34.2 28.7L33.2 30.5L33.0 32.4L32.0 34.4L31.2 36.4L30.2 37.8L29.3 39.3L28.2 41.0L28.0 42.8L27.8 44.7L27.9 46.3L28.3 48.1L28.0 49.8L26.6 50.8L26.9 52.5L28.5 53.6L26.9 54.7L28.8 55.8Z","M97.9 7.7L98.6 9.3L100.0 10.2L101.6 10.8L102.3 12.5L103.7 14.0L101.9 15.6L100.4 16.8L98.2 17.5L96.5 18.0L94.8 18.2L93.6 19.3L93.2 21.5L93.6 23.2L94.1 25.2L94.0 27.3L92.2 28.2L91.0 29.6L89.5 30.2L89.1 28.3L89.6 26.6L89.7 25.0L88.4 23.4L87.3 22.0L87.6 20.2L87.4 18.3L88.7 17.2L88.8 15.5L89.1 13.7L90.2 12.4L90.0 10.6L89.6 8.8L89.2 7.2L88.2 5.4L86.8 3.8L86.0 1.9L85.2 0.3L87.0 -0.6L88.6 0.6L90.4 -0.6L92.7 -1.2L91.6 -2.6L90.4 -4.1L88.7 -3.6L87.6 -5.2L85.4 -6.4L83.7 -5.6L82.0 -5.1L80.4 -6.3L78.3 -5.8L77.8 -4.0L79.0 -1.9L80.4 -0.3L80.5 1.4L80.0 3.3L78.6 4.4L77.2 3.5L76.0 1.8L74.1 2.0L75.1 0.3L75.1 -1.4L74.2 -3.2L75.1 -4.9L74.9 -6.8L74.5 -8.6L74.6 -10.4L74.8 -12.3L72.8 -13.1L73.0 -14.8L72.7 -16.5L71.6 -17.8L70.9 -19.8L70.9 -21.5L72.8 -21.6L74.1 -20.4L75.4 -19.2L76.4 -17.8L77.3 -16.4L78.0 -18.2L79.7 -17.7L80.3 -16.0L80.8 -14.3L81.8 -12.9L83.6 -12.5L85.4 -12.4L87.0 -13.1L88.8 -14.1L90.1 -15.4L90.6 -17.2L92.3 -17.3L93.7 -16.3L95.5 -17.3L96.4 -15.9L95.6 -14.1L93.4 -13.1L94.7 -11.4L95.7 -9.6L97.2 -8.7L97.9 -6.9L98.6 -5.2L99.2 -3.5L99.2 -1.4L99.1 0.5L98.4 2.9L97.9 4.9L97.9 7.0Z"];
// The same drawing code as the map, so a button shows what it will do.
function lookPreview(name, { sea, page, land, border = "#ffffff", ink = "" }) {
  const box = [0, 0, 96, 60], svg = createSvgElement("svg", { viewBox: "0 0 96 60", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true" }), add = (tag, attributes, parent = svg) => parent.appendChild(createSvgElement(tag, attributes)), full = { x: 0, y: 0, width: 96, height: 60 };
  add("rect", { ...full, fill: sea });
  if (page.pageColor2) { add("defs", {}).appendChild(gradientNode(`${name}-sea`, sea, page.pageColor2, page.pageAngle)); add("rect", { ...full, fill: `url(#${name}-sea)` }); }
  if (page.pagePattern === "waves") { const pattern = add("pattern", { id: `${name}-waves`, patternUnits: "userSpaceOnUse", width: 9, height: 9 }, add("defs", {})); add("path", { d: "M0 4.5Q2.25 1.8 4.5 4.5T9 4.5", fill: "none", stroke: page.pagePatternColor, "stroke-width": 0.8 }, pattern); add("rect", { ...full, fill: `url(#${name}-waves)`, opacity: page.pagePatternOpacity }); }
  if (page.graticule) add("path", { d: "M18 0V60M50 0V60M82 0V60M0 12H96M0 44H96", fill: "none", stroke: page.graticuleColor, "stroke-width": 0.5 });
  if (page.coast !== "none") coastArt(page, PREVIEW_ISLANDS.join(""), ["engraved", "contours"].includes(page.coast) ? 220 : 110, box, svg, name);
  PREVIEW_ISLANDS.forEach((d, index) => add("path", { d, fill: land[index % land.length], stroke: border, "stroke-width": 0.5 }));
  if (ink) add("path", { d: "M6 7H34M6 12H24", stroke: ink, "stroke-width": 2.6, "stroke-linecap": "round" });
  return svg;
}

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
