"use strict";

// Every design option is described once here. The same entry makes its control, checks it in saved files and gives its default.
const PICTURE_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, PICTURE_LIMIT = 1_500_000;
const WEIGHTS = { 300: "Light", 400: "Regular", 500: "Medium", 600: "Semi-bold", 700: "Bold", 800: "Extra bold", 900: "Black" };

// Corners of simple shapes in a 1 × 1 box.
function regularShape(sides, inner = 1) {
  const count = inner === 1 ? sides : sides * 2, points = Array.from({ length: count }, (_, index) => { const angle = index / count * 2 * Math.PI - Math.PI / 2, radius = index % 2 && inner !== 1 ? inner : 1; return [Math.cos(angle) * radius, Math.sin(angle) * radius]; });
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y), left = Math.min(...xs), top = Math.min(...ys), width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  return points.map(([x, y]) => [(x - left) / width, (y - top) / height]);
}
const SHAPES = {
  rect: "Rectangle", pill: "Pill", ellipse: "Circle", semicircle: "Half circle", triangle: ["Triangle", [[0.5, 0], [1, 1], [0, 1]]], diamond: ["Diamond", regularShape(4)], pentagon: ["Pentagon", regularShape(5)], hexagon: ["Hexagon", regularShape(6)],
  octagon: ["Octagon", [[0.3, 0], [0.7, 0], [1, 0.3], [1, 0.7], [0.7, 1], [0.3, 1], [0, 0.7], [0, 0.3]]], star: ["Star", regularShape(5, 0.45)], burst: ["Burst", regularShape(14, 0.8)], heart: "Heart", bubble: "Speech bubble",
  arrow: ["Arrow", [[0, 0.28], [0.62, 0.28], [0.62, 0], [1, 0.5], [0.62, 1], [0.62, 0.72], [0, 0.72]]], chevron: ["Chevron", [[0, 0], [0.7, 0], [1, 0.5], [0.7, 1], [0, 1], [0.3, 0.5]]], ribbon: ["Ribbon", [[0, 0], [1, 0], [0.92, 0.5], [1, 1], [0, 1], [0.08, 0.5]]]
};
const SHAPE_NAMES = Object.fromEntries(Object.entries(SHAPES).map(([id, shape]) => [id, Array.isArray(shape) ? shape[0] : shape]));

function shapePath(shape, width, height, radius = 0) {
  const at = (x, y) => `${Number((x * width).toFixed(2))} ${Number((y * height).toFixed(2))}`;
  if (shape === "rect" || shape === "pill" || !SHAPES[shape]) {
    const r = shape === "pill" ? Math.min(width, height) / 2 : Math.min(radius, width / 2, height / 2);
    return r > 0 ? `M${r} 0H${width - r}A${r} ${r} 0 0 1 ${width} ${r}V${height - r}A${r} ${r} 0 0 1 ${width - r} ${height}H${r}A${r} ${r} 0 0 1 0 ${height - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z` : `M0 0H${width}V${height}H0Z`;
  }
  if (shape === "ellipse") return `M0 ${height / 2}A${width / 2} ${height / 2} 0 1 1 ${width} ${height / 2}A${width / 2} ${height / 2} 0 1 1 0 ${height / 2}Z`;
  if (shape === "semicircle") return `M0 ${height}A${width / 2} ${height} 0 0 1 ${width} ${height}Z`;
  if (shape === "heart") return `M${at(0.5, 1)}C${at(0.12, 0.72)} ${at(0, 0.5)} ${at(0, 0.28)}C${at(0, -0.02)} ${at(0.4, -0.1)} ${at(0.5, 0.2)}C${at(0.6, -0.1)} ${at(1, -0.02)} ${at(1, 0.28)}C${at(1, 0.5)} ${at(0.88, 0.72)} ${at(0.5, 1)}Z`;
  if (shape === "bubble") { const r = Math.min(width, height) * 0.14, body = height * 0.8; return `M${r} 0H${width - r}A${r} ${r} 0 0 1 ${width} ${r}V${body - r}A${r} ${r} 0 0 1 ${width - r} ${body}H${width * 0.42}L${width * 0.2} ${height}L${width * 0.24} ${body}H${r}A${r} ${r} 0 0 1 0 ${body - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`; }
  return `M${SHAPES[shape][1].map(([x, y]) => at(x, y)).join("L")}Z`;
}

// Drawn for this project on a 24 × 24 grid.
const ICONS = {
  person: ["Person", "M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c0-5 3-8 8-8s8 3 8 8z"], people: ["People", "M8 4a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7zM17 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM1 20c0-5 3-7.500 7-7.500s7 2.500 7 7.500zM17 20c0-3-.7-5.300-2-7 .6-.3 1.300-.5 2-.5 3.500 0 6 2.500 6 7.500z"],
  house: ["House", "M12 3 2 12h3v9h5v-6h4v6h5v-9h3z"], building: ["City", "M4 21V4h9v17zM15 21V10h6v11zM6.500 7v2H8V7zM9.500 7v2H11V7zM6.500 11v2H8v-2zM9.500 11v2H11v-2z"], factory: ["Factory", "M3 21V9l5 3.500V9l5 3.500V9l3 2V3h4v18z"],
  school: ["School", "M12 2 1 8l11 6 9-4.900V16h2V8zM5 12.500V17c0 2 3.500 4 7 4s7-2 7-4v-4.500l-7 3.800z"], book: ["Book", "M2 4c4-1 7-.5 9 1.200V20c-2-1.700-5-2-9-1.200zM22 4c-4-1-7-.5-9 1.200V20c2-1.700 5-2 9-1.200z"], hospital: ["Hospital", "M4 3h16v18H4zM10.500 7v3.500H7v3h3.500V17h3v-3.500H17v-3h-3.500V7z"],
  church: ["Church", "M11 1h2v2h2v2h-2v2l5 4v10h-4v-5h-4v5H6V11l5-4V5H9V3h2z"], briefcase: ["Work", "M9 3h6a2 2 0 0 1 2 2v2h5v13H2V7h5V5a2 2 0 0 1 2-2zM9 5v2h6V5z"], peso: ["Peso", "M6 3h7c3.500 0 5.700 1.700 6.300 4H21v1.800h-1.500v1.400H21V12h-1.800c-.8 2.400-3 4-6.200 4H9v5H6v-9H4v-1.800h2V8.800H4V7h2zM9 5.500V7h7c-.6-1-1.700-1.500-3-1.500zM9 8.800v1.400h7.400V8.800zM9 12v1.500h4c1.300 0 2.300-.5 3-1.500z"],
  chart: ["Chart", "M3 21V11h4v10zM10 21V3h4v18zM17 21v-7h4v7z"], plant: ["Crops", "M11 22v-8C6 14 3 11 3 6c5 0 8 2.500 9 6 .8-5 4-8 9-8 0 6-3 10-8 10v8z"], leaf: ["Leaf", "M20 3C9 3 4 8 4 14c0 1.500.3 2.800.8 4L3 21l1.500 1 2-3c5.500 2 13.500-1 13.500-16z"], fish: ["Fish", "M2 12c3-5 7-6.500 10.500-6.500 3.500 0 6 2 7 4L23 6.500v11l-3.500-3c-1 2-3.500 4-7 4C9 18.500 5 17 2 12zM8 10a1.200 1.200 0 1 0 0 2.400A1.200 1.200 0 0 0 8 10z"],
  mountain: ["Mountain", "M1 20 9 6l4 7 3-4 7 11z"], water: ["Water", "M12 2c4 5 7 8.500 7 12.500a7 7 0 0 1-14 0C5 10.500 8 7 12 2z"], fire: ["Fire", "M13 2c1 4 6 6.500 6 12a7 7 0 0 1-14 0c0-3 1.500-5 3.500-7 0 2 .5 3 1.500 4 2-2 3-5 3-9z"],
  sun: ["Sun", "M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM4.200 2.800 7 5.600 5.600 7 2.800 4.200zM18.400 17l2.800 2.800-1.400 1.400L17 18.400zM19.800 2.800l1.400 1.400L18.400 7 17 5.600zM5.600 17 7 18.400l-2.800 2.800-1.400-1.400z"],
  rain: ["Rain", "M7 14a4.500 4.500 0 0 1 0-9 6 6 0 0 1 11.500 1.500A3.800 3.800 0 0 1 18 14zM7 16h2l-1.500 5h-2zM12 16h2l-1.500 5h-2zM17 16h2l-1.500 5h-2z"], typhoon: ["Typhoon", "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 4c4-2.500 8-2 10 0-3-.5-5 .5-5.500 2A8 8 0 0 0 4 12c0-4 3-8 8-8zM12 20c-4 2.500-8 2-10 0 3 .5 5-.5 5.500-2A8 8 0 0 0 20 12c0 4-3 8-8 8z"],
  car: ["Car", "M5 6h14l2.500 6v7H19v-2H5v2H2.500v-7zM6.500 8 5 11.500h14L17.500 8zM6 13.200a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600zM18 13.200a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600z"], bus: ["Bus", "M4 3h16v15h-2v3h-3v-3H9v3H6v-3H4zM6 6v6h12V6zM7.500 14a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM16.500 14a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"],
  boat: ["Boat", "M11 2v11H4zM13 5v8h6zM2 15h20l-3 6H5z"], plane: ["Plane", "M12 1c1 0 1.700 1 1.700 2.500V9l8.300 5v2.500L13.700 14v4.500l2.500 2V22L12 21l-4.200 1v-1.500l2.500-2V14L2 16.500V14l8.300-5V3.500C10.300 2 11 1 12 1z"], road: ["Road", "M8 2h2.500v3h3V2H16l5 20h-7.500v-4h-3v4H3zM10.700 8l-.3 5h3.200l-.3-5z"],
  bolt: ["Power", "M13 1 4 14h6l-1 9 10-14h-6.500z"], bulb: ["Idea", "M12 2a7 7 0 0 1 4 12.700V17H8v-2.300A7 7 0 0 1 12 2zM8.500 18.500h7V20h-7zM10 21h4v1.500h-4z"], phone: ["Phone", "M7 1h10a1.500 1.500 0 0 1 1.500 1.500v19A1.500 1.500 0 0 1 17 23H7a1.500 1.500 0 0 1-1.500-1.500v-19A1.500 1.500 0 0 1 7 1zM7.500 4v14h9V4z"],
  clock: ["Time", "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM11 6v7l5 3 1-1.600-4-2.400V6z"], pin: ["Place", "M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zM12 6.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z"], flag: ["Flag", "M5 2h2v1h13l-3 5 3 5H7v9H5z"],
  warning: ["Warning", "M12 2 1 21h22zM11 9h2v6h-2zM11 16.500h2v2h-2z"], info: ["Information", "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM11 6h2v2.500h-2zM11 10.500h2V18h-2z"], check: ["Done", "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM7 11l-1.500 1.500 5 4.500 8-8L17 7.500l-6.500 6.500z"]
};
const ICON_NAMES = Object.fromEntries(Object.entries(ICONS).map(([id, [name]]) => [id, name]));

const number = (label, min, max, more = {}) => ({ kind: "number", label, min, max, ...more }), slider = (label, min, max, step, more = {}) => number(label, min, max, { step, slider: true, ...more });
const color = (label, more = {}) => ({ kind: "color", label, ...more }), optional = (label, more = {}) => ({ kind: "optional", label, ...more });
const choice = (label, options, more = {}) => ({ kind: "choice", label, options, ...more }), toggle = (label, more = {}) => ({ kind: "toggle", label, ...more });
const DASHES = { solid: "Solid", dashed: "Dashed", dotted: "Dotted" };

// "part" is the section of the editor, and "when" hides an option that would do nothing.
const ITEM_OPTIONS = {
  text: { kind: "text", label: "Text", max: 1000, part: "Content" },
  source: { kind: "source", label: "Shows", part: "Content" }, shared: toggle("Use the main map's colors", { part: "Content" }),
  from: choice("Number", { place: "From a place on the map", custom: "Type my own" }, { part: "Content" }), place: { kind: "place", label: "Place", part: "Content", when: (item) => item.type === "callout" || item.from === "place" }, value: number("Percent", 0, 100, { step: 0.1, part: "Content", when: (item) => item.from === "custom" }),
  chart: choice("Chart", { columns: "Highest places", groups: "Places in each color group" }, { part: "Content" }), count: number("How many", 1, 20, { step: 1, part: "Content", when: (item) => item.type !== "chart" || item.chart === "columns" }),
  bars: toggle("Show bars", { part: "Content" }), ranks: toggle("Show rank numbers", { part: "Content" }), mapColors: toggle("Color like the map", { part: "Content" }),
  shape: { kind: "shape", label: "Shape", part: "Content" }, icon: { kind: "icon", label: "Icon", part: "Content" }, north: choice("Design", { arrow: "Arrow", compass: "Compass" }, { part: "Content" }),
  font: { kind: "font", label: "Font", part: "Text" }, size: number("Text size", 4, 200, { step: 0.5, part: "Text" }), weight: choice("Weight", WEIGHTS, { part: "Text" }), align: choice("Align text", { left: "Left", center: "Center", right: "Right" }, { part: "Text" }),
  italic: toggle("Italic", { part: "Text" }), caps: toggle("Capital letters", { part: "Text" }), spacing: slider("Letter spacing", -0.1, 0.6, 0.01, { part: "Text" }), leading: slider("Line spacing", 0.8, 2.5, 0.05, { part: "Text" }), wrap: number("Wrap at width (0 for none)", 0, 1500, { step: 1, part: "Text" }),
  color: color("Color", { part: "Color", when: (item) => item.type !== "chart" || !item.mapColors }), color2: optional("Blend into", { part: "Color", fallback: "#f2b632" }), angle: slider("Blend direction", 0, 360, 5, { part: "Color", when: (item) => item.color2 }),
  ink: optional("Text color", { part: "Color", fallback: "#20231f" }), track: color("Empty part", { part: "Color" }), background: optional("Background", { part: "Color", fallback: "#ffffff" }), padding: slider("Space around", 0, 60, 1, { part: "Color", when: (item) => item.background }),
  outline: optional("Outline", { part: "Outline and effects", fallback: "#20231f" }), outlineWidth: slider("Outline width", 0.2, 20, 0.2, { part: "Outline and effects", when: (item) => item.outline }),
  dash: choice("Line style", DASHES, { part: "Outline and effects", when: (item) => item.type === "line" || item.outline }), heads: choice("Arrowheads", { none: "None", end: "At the end", start: "At the start", both: "Both ends" }, { part: "Outline and effects" }), bend: slider("Curve", -1, 1, 0.05, { part: "Outline and effects" }),
  radius: slider("Round corners", 0, 100, 1, { part: "Outline and effects", when: (item) => item.type === "shape" ? item.shape === "rect" : item.type !== "picture" || ["none", "rect"].includes(item.crop) }), crop: choice("Crop to a shape", { none: "No crop", ...SHAPE_NAMES }, { part: "Outline and effects" }), fit: choice("Fit", { meet: "Show all of it", slice: "Fill the shape" }, { part: "Outline and effects" }), flip: toggle("Flip sideways", { part: "Outline and effects" }), thickness: slider("Ring thickness", 4, 50, 1, { part: "Outline and effects" }),
  shadow: choice("Shadow", { none: "None", soft: "Soft", solid: "Solid", glow: "Glow" }, { part: "Outline and effects" }), shadowColor: color("Shadow color", { part: "Outline and effects", when: (item) => item.shadow !== "none" }), opacity: slider("Opacity", 0.05, 1, 0.05, { part: "Outline and effects" }),
  width: number("Width", 4, 1500, { step: 1, part: "Size and position" }), height: number("Height", 1, 1500, { step: 1, part: "Size and position" }), rotation: number("Turn in degrees", -180, 180, { step: 1, part: "Size and position" }), behind: toggle("Behind the map", { part: "Size and position" })
};

const COMMON_ITEM = { opacity: 1, rotation: 0, shadow: "none", shadowColor: "#20231f", behind: false, locked: false, hidden: false, group: "" };
const WORDS = { font: "", weight: "400", ink: "" }, OUTLINED = { outline: "", outlineWidth: 1.5, dash: "solid" };
const ITEM_TYPES = {
  text: { name: "Text", set: "Basics", text: "Your text", font: "", size: 22, weight: "700", align: "left", italic: false, caps: false, spacing: 0, leading: 1.25, wrap: 0, color: "#20231f", color2: "", angle: 0, background: "", padding: 6, radius: 4, ...OUTLINED },
  shape: { name: "Shape", set: "Basics", shape: "rect", color: "#dfe9e6", color2: "", angle: 90, width: 200, height: 90, radius: 8, ...OUTLINED },
  line: { name: "Line or arrow", set: "Basics", color: "#20231f", width: 200, height: 3, dash: "solid", heads: "none", bend: 0 },
  icon: { name: "Icon", set: "Basics", icon: "person", color: "#1f7a6d", color2: "", angle: 90, width: 48, background: "", padding: 10, radius: 100 },
  picture: { name: "Picture", set: "Basics", picture: "", width: 160, height: 120, crop: "none", fit: "meet", radius: 0, flip: false, ...OUTLINED },
  number: { name: "Big number", set: "Numbers", source: "total", text: "", ...WORDS, size: 40, weight: "800", align: "left", color: "#1f7a6d", color2: "", angle: 0 },
  list: { name: "Top places", set: "Numbers", source: "top", text: "", count: 5, bars: true, ranks: false, ...WORDS, size: 12, color: "#1f7a6d", background: "", radius: 7, ...OUTLINED },
  facts: { name: "Fact box", set: "Numbers", text: "", ...WORDS, size: 12, color: "#1f7a6d", color2: "", angle: 90, radius: 7, ...OUTLINED },
  ring: { name: "Percentage ring", set: "Numbers", from: "place", place: "", value: 50, text: "", ...WORDS, weight: "800", color: "#1f7a6d", track: "#d9dedb", width: 90, thickness: 18 },
  pictogram: { name: "Picture chart", set: "Numbers", icon: "person", from: "place", place: "", value: 30, count: 10, text: "", ...WORDS, color: "#1f7a6d", track: "#cfd6d2", width: 180 },
  chart: { name: "Column chart", set: "Numbers", chart: "columns", count: 8, text: "", ...WORDS, mapColors: true, color: "#1f7a6d", width: 180, height: 100, background: "", radius: 7 },
  callout: { name: "Callout", set: "Map", place: "", text: "", ...WORDS, size: 11, color: "#1f7a6d", background: "", radius: 4 },
  map: { name: "Small map", set: "Map", source: "data:population2020", shared: false, text: "", ...WORDS, weight: "700", width: 120 },
  scale: { name: "Scale bar", set: "Map", ...WORDS, size: 9, color: "#20231f", width: 100 },
  north: { name: "North arrow", set: "Map", north: "arrow", ...WORDS, weight: "800", color: "#20231f", width: 34 }
};
const ITEM_LIMIT = 150;

// Settings for the whole page. Their defaults are in state.js, next to the rest of the map's state.
const PAGE_OPTIONS = {
  pageColor2: optional("Blend background into", { part: "Page", fallback: "#bcd7e4" }), pageAngle: slider("Blend direction", 0, 360, 5, { part: "Page", when: (page) => page.pageColor2 }),
  pagePattern: choice("Background pattern", { none: "None", dots: "Dots", grid: "Grid", lines: "Diagonal lines", waves: "Waves" }, { part: "Page" }), pagePatternColor: color("Pattern color", { part: "Page", when: (page) => page.pagePattern !== "none" }), pagePatternSize: slider("Pattern size", 0.4, 4, 0.1, { part: "Page", when: (page) => page.pagePattern !== "none" }), pagePatternOpacity: slider("Pattern strength", 0.05, 1, 0.05, { part: "Page", when: (page) => page.pagePattern !== "none" }),
  pageImage: { kind: "picture", label: "Background picture", part: "Page" }, pageImageOpacity: slider("Picture strength", 0.05, 1, 0.05, { part: "Page", when: (page) => page.pageImage }),
  frame: choice("Frame", { none: "None", line: "Line", double: "Double line", rounded: "Rounded line", corners: "Corners" }, { part: "Page" }), frameColor: color("Frame color", { part: "Page", when: (page) => page.frame !== "none" }), frameWidth: slider("Frame width", 0.3, 12, 0.1, { part: "Page", when: (page) => page.frame !== "none" }), frameInset: slider("Frame distance from edge", 0, 12, 0.5, { part: "Page", when: (page) => page.frame !== "none" }),
  shadowColor: optional("Land shadow color", { part: "Land", fallback: "#20231f", when: () => state.landShadow }), shadowAngle: slider("Land shadow direction", 0, 360, 5, { part: "Land", when: () => state.landShadow }), shadowDistance: slider("Land shadow distance", 0, 6, 0.1, { part: "Land", when: () => state.landShadow }), shadowBlur: slider("Land shadow blur", 0, 4, 0.1, { part: "Land", when: () => state.landShadow }),
  coast: choice("Coast", { none: "Plain", shallows: "Shallow water", contours: "Depth lines", ripples: "Ripples", engraved: "Engraved lines", glow: "Glow", outline: "Outline" }, { part: "Water" }), coastColor: color("Coast color", { part: "Water", when: (page) => page.coast !== "none" }), coastWidth: slider("Coast width", 0.5, 12, 0.5, { part: "Water", when: (page) => page.coast !== "none" }),
  borderStyle: choice("Borders between places", DASHES, { part: "Land" }), landOpacity: slider("Land opacity", 0, 1, 0.05, { part: "Land" }),
  basemap: choice("Background map", { none: "None", satellite: "Satellite", terrain: "Terrain", light: "Light terrain", topography: "Topography", relief: "Gray relief", ocean: "Ocean floor", night: "City lights" }, { part: "" }), basemapOpacity: slider("Picture strength", 0.1, 1, 0.05, { part: "Background map", when: (page) => page.basemap !== "none" }), graticule: toggle("Latitude and longitude lines", { part: "Water" }), graticuleColor: color("Latitude and longitude color", { part: "Water", when: (page) => page.graticule }),
  titleFont: { kind: "font", label: "Title font", part: "Title and labels" }, titleColor: optional("Title color", { part: "Title and labels", fallback: "#1f7a6d" }), titleWeight: choice("Title weight", WEIGHTS, { part: "Title and labels" }), titleSize: slider("Title size", 0.5, 4, 0.05, { part: "Title and labels" }), titleAlign: choice("Title position", { left: "Left", center: "Center", right: "Right" }, { part: "Title and labels" }), titleSpacing: slider("Title letter spacing", -0.1, 0.6, 0.01, { part: "Title and labels" }), titleItalic: toggle("Italic title", { part: "Title and labels" }), titleCaps: toggle("Title in capitals", { part: "Title and labels" }),
  subtitleColor: optional("Subtitle color", { part: "Title and labels", fallback: "#6b6b6b" }), subtitleSize: slider("Subtitle size", 0.5, 4, 0.05, { part: "Title and labels" }), sourceSize: slider("Source note size", 0.5, 2.5, 0.05, { part: "Title and labels" }),
  labelColor: color("Place label color", { part: "Title and labels" }), labelHalo: optional("Place label edge", { part: "Title and labels", fallback: "#ffffff" }), labelWeight: choice("Place label weight", WEIGHTS, { part: "Title and labels" }), labelNames: toggle("Full official names", { part: "Title and labels" }),
  legendLayout: choice("Arrangement", { list: "List", bar: "Horizontal bar" }, { part: "Legend" }), legendSwatch: choice("Color samples", { box: "Boxes", round: "Circles", line: "Lines" }, { part: "Legend", when: (page) => page.legendLayout === "list" }), legendTitleSize: slider("Legend title size", 0.6, 2.5, 0.05, { part: "Legend" }), legendOutline: optional("Legend outline", { part: "Legend", fallback: "#20231f" }), legendRadius: slider("Legend corners", 0, 2, 0.1, { part: "Legend" })
};

// The saved value if it is allowed, otherwise the default.
function cleanOption(rule, value, fallback) {
  switch (rule.kind) {
    case "number": return typeof value === "number" && Number.isFinite(value) ? clamp(value, rule.min, rule.max) : fallback;
    case "color": return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
    case "optional": return value === "" ? "" : cleanOption({ kind: "color" }, value, fallback);
    case "toggle": return typeof value === "boolean" ? value : fallback;
    case "choice": return Object.hasOwn(rule.options, value) ? String(value) : fallback;
    case "text": return typeof value === "string" ? value.slice(0, rule.max) : fallback;
    case "font": return value === "" || (typeof value === "string" && Object.hasOwn(MAP_FONTS, value)) ? value : fallback;
    case "shape": return Object.hasOwn(SHAPES, value) ? value : fallback;
    case "icon": return Object.hasOwn(ICONS, value) ? value : fallback;
    case "place": return typeof value === "string" && /^(?:\d{10}|NAMRIA_[A-Za-z0-9_]{1,60})$/.test(value) ? value : fallback;
    case "picture": return typeof value === "string" && value.length <= PICTURE_LIMIT && PICTURE_PATTERN.test(value) ? value : fallback;
    default: return fallback;
  }
}

function validatePageOptions(value) {
  return Object.fromEntries(Object.entries(PAGE_OPTIONS).map(([key, rule]) => [key, cleanOption(rule, value?.[key], DESIGN_SETTINGS[key])]));
}

const NUMBER_SOURCES = { total: "Total", highest: "Highest place", lowest: "Lowest place", middle: "Middle place" }, LIST_SOURCES = { top: "Highest places", bottom: "Lowest places" };
function itemDefaults(type) { const { name, set, ...values } = ITEM_TYPES[type]; return { ...COMMON_ITEM, ...values }; }

function validateDesignItems(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set(), items = [];
  let pictures = 0;
  for (let raw of value.slice(0, ITEM_LIMIT)) {
    if (!raw || typeof raw !== "object") continue;
    // The first release had separate rectangle and circle items.
    if (raw.type === "box" || raw.type === "circle") raw = { ...raw, type: "shape", shape: raw.type === "box" ? "rect" : "ellipse" };
    if (!Object.hasOwn(ITEM_TYPES, raw.type) || !/^item-[1-9]\d{0,5}$/.test(raw.id) || ids.has(raw.id)) continue;
    const item = { id: raw.id, type: raw.type, ...itemDefaults(raw.type) };
    for (const key of Object.keys(item)) if (Object.hasOwn(ITEM_OPTIONS, key) && key !== "source") item[key] = cleanOption(ITEM_OPTIONS[key], raw[key], item[key]);
    if (item.type === "map" ? typeof raw.source === "string" && SOURCE_PATTERN.test(raw.source) : Object.hasOwn(item.type === "list" ? LIST_SOURCES : NUMBER_SOURCES, raw.source)) if ("source" in item) item.source = raw.source;
    item.locked = raw.locked === true; item.hidden = raw.hidden === true;
    if (typeof raw.group === "string" && /^g[1-9]\d{0,4}$/.test(raw.group)) item.group = raw.group;
    if (item.type === "picture") {
      item.picture = cleanOption({ kind: "picture" }, raw.picture, "");
      if (!item.picture || (pictures += item.picture.length) > 6_000_000) continue;
    }
    ids.add(item.id); items.push(item);
  }
  return items;
}
