"use strict";

function formatNumber(value, precision = typeof state === "undefined" ? "auto" : state.numberPrecision ?? "auto") {
  const digits = typeof precision === "string" && /^[0-8]$/.test(precision) ? Number(precision) : precision;
  const options = Number.isInteger(digits) && digits >= 0 && digits <= 8
    ? { maximumFractionDigits: digits }
    : Number.isInteger(value) ? { maximumFractionDigits: 0 }
      : { maximumSignificantDigits: 12, ...(value && Math.abs(value) < 0.000001 ? { notation: "scientific" } : {}) };
  return new Intl.NumberFormat("en-US", options).format(value);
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
