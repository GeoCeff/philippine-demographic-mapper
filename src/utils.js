"use strict";

function formatNumber(value, precision = typeof state === "undefined" ? "auto" : state.numberPrecision ?? "auto") {
  const digits = typeof precision === "string" && /^[0-8]$/.test(precision) ? Number(precision) : precision;
  const options = Number.isInteger(digits) && digits >= 0 && digits <= 8
    ? { maximumFractionDigits: digits }
    : Number.isInteger(value) ? { maximumFractionDigits: 0 }
      : { maximumSignificantDigits: 12, ...(value && Math.abs(value) < 0.000001 ? { notation: "scientific" } : {}) };
  return new Intl.NumberFormat("en-US", options).format(value);
}

// Fonts for the map itself. "wide" is letter width compared with the standard font, for text that must be measured before it is drawn.
const MAP_FONTS = {
  system: { label: "Standard", family: "Segoe UI, Arial, sans-serif", wide: 1 },
  geist: { label: "Geist · clean", family: "Geist, Arial, sans-serif", name: "Geist", file: "geist", weight: "100 900", wide: 1.04 },
  montserrat: { label: "Montserrat · infographic", family: "Montserrat, Arial, sans-serif", name: "Montserrat", file: "montserrat", weight: "100 900", wide: 1.12 },
  playfair: { label: "Playfair · editorial", family: "'Playfair Display', Georgia, serif", name: "Playfair Display", file: "playfair-display", weight: "400 900", wide: 1 },
  bebas: { label: "Bebas · tall poster", family: "'Bebas Neue', Impact, sans-serif", name: "Bebas Neue", file: "bebas-neue", weight: "100 900", wide: 0.76 },
  oswald: { label: "Oswald · headline", family: "Oswald, Impact, sans-serif", name: "Oswald", file: "oswald", weight: "200 700", wide: 0.82 },
  lora: { label: "Lora · book", family: "Lora, Georgia, serif", name: "Lora", file: "lora", weight: "400 700", wide: 1 },
  bitter: { label: "Bitter · newspaper", family: "Bitter, Georgia, serif", name: "Bitter", file: "bitter", weight: "100 900", wide: 1.06 },
  dmserif: { label: "DM Serif · display", family: "'DM Serif Display', Georgia, serif", name: "DM Serif Display", file: "dm-serif-display", weight: "100 900", wide: 0.98 },
  nunito: { label: "Nunito · friendly", family: "Nunito, Arial, sans-serif", name: "Nunito", file: "nunito", weight: "200 1000", wide: 1 },
  spacegrotesk: { label: "Space Grotesk · modern", family: "'Space Grotesk', Arial, sans-serif", name: "Space Grotesk", file: "space-grotesk", weight: "300 700", wide: 1.06 },
  caveat: { label: "Caveat · handwriting", family: "Caveat, cursive", name: "Caveat", file: "caveat", weight: "400 700", wide: 0.78 }
};
function mapFont(id) { return MAP_FONTS[id || state.mapFont] || MAP_FONTS.system; }
function mapFontFamily(id) { return mapFont(id).family; }

const mapFontFiles = new Map();
function mapFontsInUse() { return [...new Set([state.mapFont, state.page.titleFont, ...state.designItems.map((item) => item.font)])].filter((id) => MAP_FONTS[id]?.file); }
function mapFontsMissing() { return mapFontsInUse().some((id) => !mapFontFiles.has(id)); }

// Downloaded maps carry their fonts, so they look the same on every computer.
async function ensureMapFonts() {
  await Promise.all(mapFontsInUse().filter((id) => !mapFontFiles.has(id)).map(async (id) => {
    const response = await fetch(`assets/fonts/${MAP_FONTS[id].file}.woff2`);
    if (!response.ok) throw new Error("A font could not be loaded. Check your connection and try again.");
    let binary = "";
    for (const byte of new Uint8Array(await response.arrayBuffer())) binary += String.fromCharCode(byte);
    mapFontFiles.set(id, btoa(binary));
  }));
}
function embeddedFontStyles() { return mapFontsInUse().filter((id) => mapFontFiles.has(id)).map((id) => `@font-face{font-family:"${MAP_FONTS[id].name}";font-weight:${MAP_FONTS[id].weight};src:url(data:font/woff2;base64,${mapFontFiles.get(id)}) format("woff2")}`).join(""); }

// Text is measured when drawn, so the layout is drawn again once a newly chosen font has arrived.
const readyFonts = new Set();
function loadScreenFonts() {
  const waiting = mapFontsInUse().filter((id) => !readyFonts.has(id));
  if (!waiting.length || !document.fonts?.load) return;
  waiting.forEach((id) => readyFonts.add(id));
  Promise.all(waiting.flatMap((id) => ["400", "800"].map((weight) => document.fonts.load(`${weight} 16px "${MAP_FONTS[id].name}"`, "Añ₱")))).then(() => { renderNavigationLayout(); refreshNavigationLabels(); }, () => waiting.forEach((id) => readyFonts.delete(id)));
}

// Borders fade out when places are only a few pixels wide, so they never cover the colors.
function borderWidthFor(features, viewBox, pixelWidth) {
  const scale = pixelWidth / viewBox[2], step = Math.max(1, Math.floor(features.length / 400)), sizes = [];
  for (let index = 0; index < features.length; index += step) {
    const { bounds } = cachedFeatureGeometry(features[index]);
    if (bounds.maxX >= viewBox[0] && bounds.minX <= viewBox[0] + viewBox[2] && bounds.maxY >= viewBox[1] && bounds.minY <= viewBox[1] + viewBox[3]) sizes.push(Math.sqrt(bounds.width * bounds.height) * scale);
  }
  if (!sizes.length) return state.borderWidth;
  const typical = sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)];
  return Math.round(state.borderWidth * clamp((typical - 2) / 8, 0, 1) * 1000) / 1000;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function slugify(value) {
  return String(value || "demographic-map")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function contrastRatio(left, right) {
  const a = relativeLuminance(hexToChannels(left));
  const b = relativeLuminance(hexToChannels(right));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function hexToChannels(hex) {
  const clean = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return [0, 0, 0];
  return [0, 2, 4].map((start) => parseInt(clean.slice(start, start + 2), 16) / 255);
}

function relativeLuminance(channels) {
  return channels
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
}
