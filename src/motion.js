"use strict";

// Movement for the editor only: exports, saved files and the map's numbers never depend on it.
// Most of it is CSS. This file holds what CSS cannot do alone, and everything here steps aside when less motion is asked for.
let motionSpot = null, motionBlend = null;

function motionAllowed() { return !document.hidden && document.documentElement.dataset.motion !== "reduced" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches; }

// Runs a change to the page while the browser blends the old picture into the new one.
function blendChange(kind, change) {
  if (!motionAllowed() || typeof document.startViewTransition !== "function") { change(); return null; }
  const root = document.documentElement;
  root.dataset.blend = kind;
  const blend = document.startViewTransition(change);
  blend.ready.catch(() => {});
  blend.finished.finally(() => { if (motionBlend === blend) delete root.dataset.blend; });
  motionBlend = blend;
  return blend;
}

// The new theme spreads as a circle from the place that was pressed.
function spreadTheme(apply) {
  const before = document.documentElement.dataset.theme;
  const blend = blendChange("theme", apply);
  if (!blend) return;
  const { innerWidth: width, innerHeight: height } = window, box = document.getElementById("themeButton").getBoundingClientRect();
  const [x, y] = motionSpot || [box.x + box.width / 2, box.y + box.height / 2], reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  blend.ready.then(() => {
    if (document.documentElement.dataset.theme === before) { blend.skipTransition(); return; }
    document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${reach}px at ${x}px ${y}px)`] }, { duration: 560, easing: "cubic-bezier(.4, 0, .2, 1)", pseudoElement: "::view-transition-new(root)" });
  }, () => {});
}

// When a choice redraws the map, the previous drawing is laid over the new one and fades away.
// ponytail: very large maps switch at once; keeping two copies of them on screen would stutter.
const MAP_FADE_LIMIT = 2000;
let previousMap = null;
function rememberMap(event) {
  previousMap = null;
  const control = event.target.closest?.("button, select, input[type='checkbox']");
  if (!control || !control.closest(".controls-panel, .inspector-panel, .project-actions, .map-toolbar, .start-choices") || !motionAllowed() || renderedFeatures.length > MAP_FADE_LIMIT) return;
  const { width, height } = getComputedStyle(el.mapSvg);
  previousMap = { nodes: [...el.mapSvg.childNodes], viewBox: el.mapSvg.getAttribute("viewBox"), width, height };
}
function fadePreviousMap() {
  const old = previousMap;
  previousMap = null;
  if (!old?.viewBox || !old.nodes.length || old.nodes.some((node) => node.isConnected)) return;
  for (const ghost of el.mapCanvas.querySelectorAll(".map-ghost")) ghost.remove();
  const ghost = createSvgElement("svg", { class: "map-ghost", viewBox: old.viewBox, "aria-hidden": "true" });
  ghost.style.width = old.width; ghost.style.height = old.height;
  ghost.append(...old.nodes);
  // Both drawings name their gradients and masks alike, so the old ones are renamed.
  for (const node of ghost.querySelectorAll("*")) {
    if (node.id) node.id = `old-${node.id}`;
    for (const { name, value } of [...node.attributes]) {
      if (value.startsWith("url(#")) node.setAttribute(name, value.replace("url(#", "url(#old-"));
      else if (name === "href" && value.startsWith("#")) node.setAttribute(name, `#old-${value.slice(1)}`);
      else if (name === "tabindex" || name === "role") node.removeAttribute(name);
    }
  }
  el.mapSvg.after(ghost);
  ghost.animate({ opacity: [1, 0] }, { duration: 260, easing: "ease-out" }).finished.catch(() => {}).finally(() => ghost.remove());
}

// A page of another shape grows out of the previous one instead of jumping to it.
let pageShape = "";
function glidePage() {
  const shape = `${workspaceUi.pagePreview}:${state.exportWidth}:${state.exportHeight}`;
  if (shape === pageShape) return;
  const first = !pageShape, before = el.mapSvg.getBoundingClientRect();
  pageShape = shape;
  if (first || !motionAllowed() || document.documentElement.dataset.blend) return;
  // Everything that changes the page's shape finishes before this runs.
  queueMicrotask(() => {
    const after = el.mapSvg.getBoundingClientRect();
    if (!after.width || !before.width) return;
    el.mapSvg.animate({ transform: [`translate(${before.x + before.width / 2 - after.x - after.width / 2}px, ${before.y + before.height / 2 - after.y - after.height / 2}px) scale(${before.width / after.width}, ${before.height / after.height})`, "none"] }, { duration: 340, easing: "cubic-bezier(.2, .8, .2, 1)" });
  });
}

// Colors and sliders change the map while they are dragged, also where the code waits for the final value.
let draggedInput = null;
function followDrag(event) {
  if (!event.target.matches?.('input[type="color"], input[type="range"]')) return;
  if (!draggedInput) requestAnimationFrame(() => { const input = draggedInput; draggedInput = null; if (input.isConnected) input.dispatchEvent(new Event("change", { bubbles: true })); });
  draggedInput = event.target;
}

// The zoom buttons glide. The wheel and two fingers already move in small steps.
function glideZoom(factor) {
  if (!motionAllowed()) { zoomMap(factor); return; }
  const start = performance.now();
  let done = 0;
  const step = (now) => {
    const time = clamp((now - start) / 240, 0, 1), reached = 1 - (1 - time) ** 3;
    if (reached > done) { zoomMap(factor ** (reached - done)); done = reached; }
    if (time < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function bindMotion() {
  addEventListener("pointerdown", (event) => { motionSpot = [event.clientX, event.clientY]; }, true);
  addEventListener("keydown", () => { motionSpot = null; }, true);
  for (const type of ["click", "change"]) { addEventListener(type, rememberMap, true); addEventListener(type, fadePreviousMap); }
  addEventListener("input", followDrag);
  document.getElementById("themeButton").addEventListener("click", () => {
    el.themeSelect.value = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    el.themeSelect.dispatchEvent(new Event("change"));
  });
}
