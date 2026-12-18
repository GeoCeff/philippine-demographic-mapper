import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const context = vm.createContext({ console });
vm.runInContext(await readFile("src/classification.js", "utf8"), context);
const breaks = (values, count) => Array.from(context.naturalBreakThresholds(values, count));
const variance = (values) => {
  if (!values.length) return 0;
  const mean = values.reduce((sum, x) => sum + x, 0) / values.length;
  return values.reduce((sum, x) => sum + (x - mean) ** 2, 0);
};
const error = (values, thresholds) => {
  const groups = Array.from({ length: thresholds.length + 1 }, () => []);
  for (const x of values) { const i = thresholds.findIndex((b) => x <= b); groups[i < 0 ? groups.length - 1 : i].push(x); }
  return groups.reduce((sum, group) => sum + variance(group), 0);
};
function brute(values, count) {
  const unique = [...new Set(values)], groups = Math.min(count, unique.length);
  let best = Infinity;
  const visit = (chosen, start) => {
    if (chosen.length === groups - 1) { best = Math.min(best, error(values, chosen)); return; }
    for (let i = start; i < unique.length - 1; i++) visit([...chosen, unique[i]], i + 1);
  };
  visit([], 0);
  return best;
}
assert.deepEqual(breaks([], 3), []);
assert.deepEqual(breaks([0, 0, 0], 7), []);
assert.deepEqual(breaks([1, 2, 3, 100, 101, 102], 2), [3]);
assert.deepEqual(breaks([0, 0, 1, 10, 10, 11], 3).length, 2);
let seed = 719;
for (let run = 0; run < 35; run++) {
  const values = Array.from({ length: 4 + run % 8 }, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % 17 - 5; }).sort((a, b) => a - b);
  for (let count = 2; count <= 4; count++) {
    const result = breaks(values, count);
    assert(Math.abs(error(values, result) - brute(values, count)) < 1e-8, "optimized partitions must match exhaustive optimal squared error");
    assert.equal(new Set(result).size, result.length, "equal values cannot split across groups");
  }
}
assert(breaks([-Number.MAX_VALUE, -1, 0, 1, Number.MAX_VALUE], 3).every(Number.isFinite));
const large = Array.from({ length: 42_026 }, (_, i) => i * i / 100);
const started = performance.now(), result = breaks(large, 7);
assert.equal(result.length, 6);
assert(result.every((value, i) => Number.isFinite(value) && (!i || value > result[i - 1])));
console.log(`Natural breaks passed: exhaustive optimality, duplicates, extremes and 42,026 values (${Math.round(performance.now() - started)}ms).`);
