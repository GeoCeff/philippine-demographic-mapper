"use strict";

// Areas that PSA does not list as one place. The codes are part of the area's id ("MIX-0700000000.0800000000"), so projects, undo and exports need nothing new.
const AREA_GROUPS = {
  Luzon: ["1300000000", "1400000000", "0100000000", "0200000000", "0300000000", "0400000000", "1700000000", "0500000000"],
  Visayas: ["0600000000", "1800000000", "0700000000", "0800000000"],
  Mindanao: ["0900000000", "1000000000", "1100000000", "1200000000", "1600000000", "1900000000"],
  "Greater Manila": ["1300000000", "0301400000", "0402100000", "0403400000", "0405800000"]
};
const MIX_PATTERN = /^MIX-\d{10}(?:\.\d{10}){1,199}$/, AREA_LIST_LIMIT = 80;
let latestMix = null;

function groupId(codes) { return `MIX-${[...codes].sort().join(".")}`; }
function groupName(id) { return Object.keys(AREA_GROUPS).find((name) => groupId(AREA_GROUPS[name]) === id); }

// "City of Manila" and "Region VII (Central Visayas)" as people say them.
const SPOKEN_NAMES = { "1300000000": "Metro Manila", "1400000000": "Cordillera", "1700000000": "MIMAROPA", "1800000000": "Negros Island", "1900000000": "Bangsamoro" };
// Outside Metro Manila "City" stays, because many provinces share their capital's name.
function shortPlaceName(name, regionCode = "") {
  const text = String(name || "").trim();
  return (/Region/.test(text) && SPOKEN_NAMES[regionCode]) || text.replace(/^Region [^(]*\((.+)\)$/, "$1").replace(/^City of (.+)$/, regionCode === "1300000000" ? "$1" : "$1 City").replace(/\s*\((?:Pob\.?|Poblacion|Capital)\)| Pob\.$/gi, "");
}

function spokenName(code) { const place = featureByCode(code); return place ? shortPlaceName(place.name, place.level === "region" ? place.code : place.regionCode) : code; }

function mixScope(id, scopes) {
  if (!MIX_PATTERN.test(id)) return null;
  if (latestMix?.id === id && latestMix.scopes === scopes) return latestMix.scope;
  const codes = new Set(id.slice(4).split(".")), parts = scopes.filter((scope) => codes.has(scope.code)), names = parts.map((part) => spokenName(part.code));
  const allowedLevels = LEVELS.map((level) => level.id).filter((level) => parts.every((part) => part.allowedLevels.includes(level))), preferred = parts.every((part) => part.type === "city") ? "city" : "province";
  const scope = parts.length ? { id, type: "mix", code: id, codes: new Set(parts.map((part) => part.code)), parts, allowedLevels,
    preferredLevel: allowedLevels.includes(preferred) ? preferred : allowedLevels[0],
    name: groupName(id) || (names.length < 3 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`) } : null;
  latestMix = { id, scopes, scope };
  return scope;
}

function pickedCodes(scope = getScope()) { return scope.type === "country" ? [] : scope.type === "mix" ? [...scope.codes] : [scope.code]; }
function placeAbove(code) { const place = featureByCode(code); return [place?.regionCode, place?.provinceCode].filter((parent) => parent && parent !== code); }

function showAreas(codes) {
  const byCode = new Map(getScopes().filter((scope) => scope.code).map((scope) => [scope.code, scope])), picked = new Set(codes.filter((code) => byCode.has(code)).slice(0, 200));
  // A region already includes its provinces and cities.
  const kept = [...picked].filter((code) => !placeAbove(code).some((parent) => picked.has(parent)));
  state.scopeId = !kept.length ? "PH" : kept.length === 1 ? byCode.get(kept[0]).id : groupId(kept);
  state.selectedCode = null;
  render();
}

function syncAreaMixer() {
  if (!el.areaMixer) return;
  el.areaMixer.hidden = state.boundarySource !== "generated";
  if (el.areaMixer.hidden || !el.areaMixer.open) return;
  const scopes = getScopes(), query = normalizePlaceName(el.areaMixSearch.value), picked = new Set(pickedCodes()), listed = `${scopes.length}:${query}`;
  if (el.areaMixList.dataset.listed !== listed) {
    el.areaMixList.dataset.listed = listed;
    const matches = query ? scopes.filter((scope) => scope.code && normalizePlaceName(scope.name).includes(query)).slice(0, AREA_LIST_LIMIT)
      : scopes.filter((scope) => scope.type === "region").flatMap((region) => [region, ...scopes.filter((scope) => scope.type === "province" && featureByCode(scope.code)?.regionCode === region.code)]);
    el.areaMixList.innerHTML = matches.map((scope) => {
      const parent = query && scope.type !== "region" ? placeParents(featureByCode(scope.code)).at(-1)?.[1] : "";
      return `<label class="${scope.type === "region" ? "is-region" : ""}"><input type="checkbox" value="${escapeAttr(scope.code)}"><span>${escapeHtml(spokenName(scope.code))}${parent ? `<small>${escapeHtml(shortPlaceName(parent))}</small>` : ""}</span></label>`;
    }).join("") || '<p class="note">No area has that name.</p>';
  }
  for (const box of el.areaMixList.querySelectorAll("input")) {
    const inside = placeAbove(box.value).some((code) => picked.has(code));
    box.checked = inside || picked.has(box.value); box.disabled = inside;
  }
  const signature = [...picked].join();
  if (el.areaMixChips.dataset.codes !== signature) {
    el.areaMixChips.dataset.codes = signature;
    el.areaMixChips.innerHTML = [...picked].map((code) => `<button type="button" data-drop="${escapeAttr(code)}" aria-label="Remove ${escapeAttr(spokenName(code))}">${escapeHtml(spokenName(code))}</button>`).join("");
  }
  for (const button of el.areaGroups.children) button.setAttribute("aria-pressed", String(groupId(AREA_GROUPS[button.dataset.choice]) === state.scopeId));
}

function bindAreaMixer() {
  for (const id of ["areaMixer", "areaMixSearch", "areaMixList", "areaMixChips", "areaGroups"]) el[id] = document.getElementById(id);
  el.areaGroups.innerHTML = Object.keys(AREA_GROUPS).map((name) => `<button type="button" data-choice="${name}">${name}</button>`).join("");
  el.areaGroups.addEventListener("click", (event) => { const name = event.target.closest("[data-choice]")?.dataset.choice; if (name) showAreas(groupId(AREA_GROUPS[name]) === state.scopeId ? [] : AREA_GROUPS[name]); });
  el.areaMixList.addEventListener("change", (event) => { const code = event.target.value, codes = pickedCodes().filter((item) => item !== code); showAreas(event.target.checked ? [...codes, code] : codes); });
  el.areaMixChips.addEventListener("click", (event) => { const code = event.target.closest("[data-drop]")?.dataset.drop; if (code) { showAreas(pickedCodes().filter((item) => item !== code)); el.areaMixSearch.focus(); } });
  el.areaMixSearch.addEventListener("input", syncAreaMixer);
  el.areaMixer.addEventListener("toggle", syncAreaMixer);
}
