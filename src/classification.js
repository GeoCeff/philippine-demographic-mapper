"use strict";

function getFeatureFill(feature, value, scale) {
  if (state.mapMode === "categories") {
    const group = categoryForPlace(feature.code);
    return typeof categoryPatternFill === "function" ? categoryPatternFill(group) : group?.color || state.missingColor;
  }
  if (state.symbol === "bubbles" && Number.isFinite(value)) return "#edefeb";
  if (!Number.isFinite(value)) {
    return state.missingColor;
  }
  return scale.colorForValue(value);
}

function categoryForPlace(code) {
  return state.categoryGroups.find((group) => group.id === state.placeCategories[code]) || null;
}

// One render asks for the same scale several times; sorting 42,000 values once is enough.
const sortedScaleValues = new WeakMap();
function sortedValuesFor(features, valueByCode) {
  const cached = sortedScaleValues.get(valueByCode);
  if (cached?.features === features && cached.size === valueByCode.size) return cached.values;
  const values = [...new Set(features.map((feature) => feature.code))].map((code) => valueByCode.get(code)).concat(typeof sharedMapValues === "function" ? sharedMapValues(valueByCode) : []).filter(Number.isFinite).sort((a, b) => a - b);
  sortedScaleValues.set(valueByCode, { features, size: valueByCode.size, values });
  return values;
}

function buildScale(features, valueByCode) {
  const values = sortedValuesFor(features, valueByCode);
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

  // Two-sided colors only mean something when zero sits in the middle.
  const reach = palette.twoSided && values[0] < 0 && values.at(-1) > 0 ? Math.max(-values[0], values.at(-1)) : 0;
  const min = reach ? -reach : values[0];
  const max = reach || values[values.length - 1];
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

  if (state.classification === "quantile" && !reach) {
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

  if (state.classification === "natural" && !reach) {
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
    twoSided: reach > 0,
    labels: legendLabels(min, max, thresholds),
    colorForValue(value) {
      if (max === min) return colors[colors.length - 1];
      const index = clamp(Math.floor(((value - min) / (max - min)) * colors.length), 0, colors.length - 1);
      return colors[index];
    }
  };
}

// Machado et al. (2009) simulation of full red (protan) and green (deutan) color blindness, in linear RGB.
const COLOR_BLINDNESS = [[[0.152, 1.053, -0.205], [0.115, 0.786, 0.099], [-0.004, -0.048, 1.052]], [[0.367, 0.861, -0.228], [0.280, 0.673, 0.047], [-0.012, 0.043, 0.969]]];

function colorsLookAlike(a, b) {
  const linear = (hex) => hexToChannels(hex).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const lab = (rgb) => {
    const [r, g, b] = rgb.map((value) => Math.max(0, value));
    const cone = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt);
    return [0.2105 * cone[0] + 0.7936 * cone[1] - 0.0041 * cone[2], 1.978 * cone[0] - 2.4286 * cone[1] + 0.4506 * cone[2], 0.0259 * cone[0] + 0.7828 * cone[1] - 0.8087 * cone[2]];
  };
  return COLOR_BLINDNESS.some((matrix) => {
    const [left, right] = [a, b].map((hex) => { const rgb = linear(hex); return lab(matrix.map((row) => row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])); });
    return Math.hypot(...left.map((value, index) => value - right[index])) < 0.06;
  });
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

let naturalBreakCache = { count: NaN, values: null, thresholds: [] };
function matchesCachedValues(sortedValues, cachedValues) {
  const length = sortedValues.length;
  if (!cachedValues || cachedValues.length !== length) return false;
  for (let i = 0; i < length; i++) {
    if (sortedValues[i] !== cachedValues[i]) return false;
  }
  return true;
}

function solveNaturalBreaks(left, right, start, end, previous, current, split, sum, squared, weight) {
  if (left > right) return;
  const middle = (left + right) >> 1;
  const sumRight = sum[middle];
  const squaredRight = squared[middle];
  const weightRight = weight[middle];
  const limit = end < middle - 1 ? end : middle - 1;
  let bestCost = Infinity;
  let best = start;
  for (let i = start; i <= limit; i++) {
    const total = sumRight - sum[i];
    const variance = squaredRight - squared[i] - (total * total) / (weightRight - weight[i]);
    const candidate = previous[i] + (variance > 0 ? variance : 0);
    if (candidate < bestCost) {
      bestCost = candidate;
      best = i;
    }
  }
  current[middle] = bestCost;
  split[middle] = best;
  solveNaturalBreaks(left, middle - 1, start, best, previous, current, split, sum, squared, weight);
  solveNaturalBreaks(middle + 1, right, best, end, previous, current, split, sum, squared, weight);
}

function naturalBreakThresholds(sortedValues, count) {
  const isArray = Array.isArray(sortedValues);
  if (isArray && naturalBreakCache.count === count && matchesCachedValues(sortedValues, naturalBreakCache.values)) {
    return naturalBreakCache.thresholds.slice();
  }
  const values = [], weights = [];
  let lastValue = NaN;
  let hasValues = false;
  let allNumbers = true;
  if (isArray) {
    const length = sortedValues.length;
    for (let i = 0; i < length; i++) {
      const value = sortedValues[i];
      if (typeof value !== "number") allNumbers = false;
      if (!Number.isFinite(value)) continue;
      if (hasValues && lastValue === value) weights[weights.length - 1]++;
      else { values.push(value); weights.push(1); lastValue = value; hasValues = true; }
    }
  } else {
    for (const value of sortedValues) {
      if (!Number.isFinite(value)) continue;
      if (hasValues && lastValue === value) weights[weights.length - 1]++;
      else { values.push(value); weights.push(1); lastValue = value; hasValues = true; }
    }
  }
  const size = values.length, groups = Math.min(Math.max(1, Math.round(count)), size);
  if (!(groups > 1)) return [];
  const magnitude = Math.max(Math.abs(values[0]), Math.abs(values[size - 1])) || 1;
  const origin = values[Math.floor(size / 2)] / magnitude;
  const weight = new Float64Array(size + 1), sum = new Float64Array(size + 1), squared = new Float64Array(size + 1);
  for (let i = 0; i < size; i++) {
    const x = values[i] / magnitude - origin;
    weight[i + 1] = weight[i] + weights[i];
    sum[i + 1] = sum[i] + x * weights[i];
    squared[i + 1] = squared[i] + x * x * weights[i];
  }
  // Group 1 only has a single valid split point at index 0.
  let previous = new Float64Array(size + 1);
  const sum0 = sum[0];
  const squared0 = squared[0];
  const weight0 = weight[0];
  for (let m = 1; m <= size; m++) {
    const total = sum[m] - sum0;
    const variance = squared[m] - squared0 - (total * total) / (weight[m] - weight0);
    previous[m] = variance > 0 ? variance : 0;
  }
  const splits = new Array(groups);
  // Sorted squared-error partitions have monotone split points; divide-and-conquer keeps nationwide data practical.
  for (let group = 2; group < groups; group++) {
    const current = new Float64Array(size + 1), split = new Int32Array(size + 1);
    solveNaturalBreaks(group, size, group - 1, size - 1, previous, current, split, sum, squared, weight);
    splits[group - 1] = split;
    previous = current;
  }
  // Backtracking only reads the last group's split at index size.
  const sumSize = sum[size];
  const squaredSize = squared[size];
  const weightSize = weight[size];
  let lastCost = Infinity;
  let lastSplit = groups - 1;
  for (let i = groups - 1; i < size; i++) {
    const total = sumSize - sum[i];
    const variance = squaredSize - squared[i] - (total * total) / (weightSize - weight[i]);
    const candidate = previous[i] + (variance > 0 ? variance : 0);
    if (candidate < lastCost) {
      lastCost = candidate;
      lastSplit = i;
    }
  }
  const thresholds = [];
  let end = lastSplit;
  thresholds.push(values[end - 1]);
  for (let group = groups - 2; group > 0; group--) {
    end = splits[group][end];
    thresholds.push(values[end - 1]);
  }
  thresholds.reverse();
  if (isArray && allNumbers) {
    naturalBreakCache = {
      count,
      values: Float64Array.from(sortedValues),
      thresholds
    };
  }
  return thresholds.slice();
}
