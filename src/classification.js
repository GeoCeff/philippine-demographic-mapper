"use strict";

function getFeatureFill(feature, value, scale) {
  if (state.mapMode === "categories") {
    const group = categoryForPlace(feature.code);
    return typeof categoryPatternFill === "function" ? categoryPatternFill(group) : group?.color || state.missingColor;
  }
  if (!Number.isFinite(value)) {
    return state.missingColor;
  }
  return scale.colorForValue(value);
}

function categoryForPlace(code) {
  return state.categoryGroups.find((group) => group.id === state.placeCategories[code]) || null;
}

function buildScale(features, valueByCode) {
  const values = [...new Set(features.map((feature) => feature.code))].map((code) => valueByCode.get(code)).filter(Number.isFinite).sort((a, b) => a - b);
  const palette = PALETTES[state.palette] || PALETTES.bay;
  const customThresholds = parseThresholds(state.customThresholds);
  const singleValue = values.length && values[0] === values[values.length - 1] && !(state.classification === "custom" && customThresholds.length);
  const custom = Array.isArray(state.customColors) ? state.customColors.filter((color) => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)).slice(0, 32) : [];
  const useCustom = custom.length >= (state.classification === "highlight" || singleValue ? 1 : 2) && !(state.classification === "custom" && customThresholds.length >= 32);
  const ramp = (useCustom ? custom : palette.colors).slice();
  if (state.reverseColors) ramp.reverse();
  if (state.classification === "highlight") {
    const color = custom.length ? ramp[0] : state.highlightColor;
    return { colors: [color], colorForValue: () => color };
  }
  const colorCount = state.classification === "continuous" ? ramp.length : state.classification === "custom" && customThresholds.length ? customThresholds.length + 1 : state.bins;
  const colors = sampleColors(ramp, colorCount);

  if (!values.length) {
    return { colors, colorForValue: () => colors[0] };
  }

  const min = values[0];
  const max = values[values.length - 1];
  if (singleValue) {
    const color = colors[colors.length - 1];
    return { colors: [color], colorForValue: () => color };
  }

  if (state.classification === "continuous") {
    return {
      colors,
      domain: [min, max],
      colorForValue(value) {
        const t = max === min ? 1 : (value - min) / (max - min);
        return interpolateRamp(ramp, clamp(t, 0, 1));
      }
    };
  }

  if (state.classification === "quantile") {
    const thresholds = colors.slice(1).map((_, index) => quantile(values, (index + 1) / colors.length));
    return {
      colors,
      labels: legendLabels(min, max, thresholds),
      colorForValue(value) {
        const bin = thresholds.findIndex((threshold) => value <= threshold);
        return colors[bin === -1 ? colors.length - 1 : bin];
      }
    };
  }

  if (state.classification === "natural") {
    const thresholds = naturalBreakThresholds(values, colors.length);
    const naturalColors = sampleColors(ramp, thresholds.length + 1);
    return { colors: naturalColors, labels: legendLabels(min, max, thresholds), colorForValue(value) {
      const index = thresholds.findIndex((threshold) => value <= threshold);
      return naturalColors[index < 0 ? naturalColors.length - 1 : index];
    } };
  }

  if (state.classification === "custom" && customThresholds.length) {
    return {
      colors,
      labels: ["−∞", ...customThresholds.map((value) => formatNumber(value)), "+∞"],
      colorForValue(value) {
        const bin = customThresholds.findIndex((threshold) => value <= threshold);
        return colors[bin === -1 ? colors.length - 1 : bin];
      }
    };
  }

  const thresholds = colors.slice(1).map((_, index) => min + ((max - min) * (index + 1)) / colors.length);
  return {
    colors,
    labels: legendLabels(min, max, thresholds),
    colorForValue(value) {
      if (max === min) return colors[colors.length - 1];
      const index = Math.min(colors.length - 1, Math.floor(((value - min) / (max - min)) * colors.length));
      return colors[index];
    }
  };
}

function sampleColors(colors, count) {
  if (count === colors.length) return colors.slice();
  if (count <= 1) return [colors[colors.length - 1]];
  return Array.from({ length: count }, (_, index) => interpolateRamp(colors, index / (count - 1)));
}

function interpolateRamp(colors, t) {
  const scaled = t * (colors.length - 1);
  const left = Math.floor(scaled);
  const right = Math.min(colors.length - 1, Math.ceil(scaled));
  const localT = scaled - left;
  return mixHex(colors[left], colors[right], localT);
}

function mixHex(a, b, t) {
  const left = hexToRgb(a);
  const right = hexToRgb(b);
  const mixed = left.map((channel, index) => Math.round(channel + (right[index] - channel) * t));
  return rgbToHex(mixed);
}

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  return [0, 2, 4].map((start) => parseInt(clean.slice(start, start + 2), 16));
}

function rgbToHex(rgb) {
  return `#${rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function quantile(sortedValues, p) {
  if (!sortedValues.length) return NaN;
  const index = (sortedValues.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sortedValues[lower];
  return sortedValues[lower] + (sortedValues[upper] - sortedValues[lower]) * (index - lower);
}

function parseThresholds(value) {
  const thresholds = String(value ?? "")
    .split(",")
    .filter((item) => item.trim() !== "")
    .map((item) => Number(item.trim()))
    .filter(Number.isFinite);
  return [...new Set(thresholds)].sort((a, b) => a - b);
}

function legendLabels(min, max, thresholds) {
  return [min, ...thresholds, max].map((value) => formatNumber(value));
}

let naturalBreakCache = { key: "", thresholds: [] };
function naturalBreakThresholds(sortedValues, count) {
  const key = `${count}:${sortedValues.join(",")}`;
  if (naturalBreakCache.key === key) return naturalBreakCache.thresholds.slice();
  const values = [], weights = [];
  for (const value of sortedValues) {
    if (!Number.isFinite(value)) continue;
    if (values.at(-1) === value) weights[weights.length - 1]++;
    else { values.push(value); weights.push(1); }
  }
  const size = values.length, groups = Math.min(Math.max(1, Math.round(count)), size);
  if (groups <= 1) return [];
  const magnitude = Math.max(Math.abs(values[0]), Math.abs(values.at(-1))) || 1;
  const origin = values[Math.floor(size / 2)] / magnitude;
  const weight = new Float64Array(size + 1), sum = new Float64Array(size + 1), squared = new Float64Array(size + 1);
  for (let i = 0; i < size; i++) {
    const x = values[i] / magnitude - origin;
    weight[i + 1] = weight[i] + weights[i];
    sum[i + 1] = sum[i] + x * weights[i];
    squared[i + 1] = squared[i] + x * x * weights[i];
  }
  const cost = (left, right) => {
    const total = sum[right] - sum[left];
    return Math.max(0, squared[right] - squared[left] - total * total / (weight[right] - weight[left]));
  };
  let previous = new Float64Array(size + 1).fill(Infinity);
  previous[0] = 0;
  const splits = [];
  // Sorted squared-error partitions have monotone split points; divide-and-conquer keeps nationwide data practical.
  for (let group = 1; group <= groups; group++) {
    const current = new Float64Array(size + 1).fill(Infinity), split = new Int32Array(size + 1);
    const solve = (left, right, start, end) => {
      if (left > right) return;
      const middle = (left + right) >> 1;
      let best = start;
      for (let i = start; i <= Math.min(end, middle - 1); i++) {
        const candidate = previous[i] + cost(i, middle);
        if (candidate < current[middle]) { current[middle] = candidate; best = i; }
      }
      split[middle] = best;
      solve(left, middle - 1, start, best);
      solve(middle + 1, right, best, end);
    };
    solve(group, size, group - 1, size - 1);
    splits.push(split); previous = current;
  }
  const thresholds = [];
  for (let group = groups - 1, end = size; group > 0; group--) {
    end = splits[group][end]; thresholds.push(values[end - 1]);
  }
  thresholds.reverse();
  naturalBreakCache = { key, thresholds };
  return thresholds.slice();
}
