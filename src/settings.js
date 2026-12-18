"use strict";

// How the editor looks and behaves on this device. None of it is part of a map, a project file or an export.
const SETTINGS_KEY = "philippine-demographic-mapper.settings";
const SETTING_CHOICES = {
  accent: { auto: "Layout's own", blue: "Blue", teal: "Teal", green: "Green", violet: "Violet", rose: "Rose", orange: "Orange", graphite: "Graphite", custom: "Your own" },
  desk: { auto: "Automatic", paper: "White", mist: "Cool gray", sand: "Warm gray", slate: "Slate", ink: "Near black" },
  size: { small: "Small", normal: "Normal", large: "Large" },
  motion: { full: "Smooth", reduced: "Reduced" },
  hover: { on: "Shown", off: "Hidden" },
  wheel: { zoom: "Zooms the map", ctrl: "Zooms with Ctrl" }
};
const SETTING_DEFAULTS = { accent: "auto", desk: "auto", size: "normal", motion: "full", hover: "on", wheel: "zoom", accentColor: "#0b57d0" };
const uiSettings = { ...SETTING_DEFAULTS };

// A chosen color is darkened or lightened until it reads well on the editor's own panels.
function readableAccent(color, dark) {
  let shade = color;
  for (let step = 1; step <= 20 && contrastRatio(shade, dark ? "#26292e" : "#ffffff") < 4.6; step += 1) shade = mixHex(color, dark ? "#ffffff" : "#000000", step / 20);
  return shade;
}

function applySettings() {
  const root = document.documentElement;
  for (const key of Object.keys(SETTING_CHOICES)) root.dataset[key] = uiSettings[key];
  root.style.setProperty("--own-light", readableAccent(uiSettings.accentColor, false));
  root.style.setProperty("--own-dark", readableAccent(uiSettings.accentColor, true));
  document.getElementById("accentColorField").hidden = uiSettings.accent !== "custom";
  document.getElementById("accentColorInput").value = uiSettings.accentColor;
  for (const holder of document.querySelectorAll("[data-setting]")) markChoice(holder, uiSettings[holder.dataset.setting]);
}
function changeSetting(values) {
  Object.assign(uiSettings, values);
  applySettings();
  if (uiSettings.hover === "off") hideTooltip();
  try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(uiSettings)); } catch {}
}

function bindSettings() {
  const dialog = document.getElementById("settingsDialog");
  try {
    const saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY)) || {};
    for (const key of Object.keys(SETTING_CHOICES)) if (Object.hasOwn(SETTING_CHOICES[key], saved[key])) uiSettings[key] = saved[key];
    if (/^#[0-9a-f]{6}$/i.test(saved.accentColor)) uiSettings.accentColor = saved.accentColor;
  } catch {}
  for (const holder of dialog.querySelectorAll("[data-setting]")) {
    const key = holder.dataset.setting;
    for (const [value, name] of Object.entries(SETTING_CHOICES[key])) {
      const dot = document.createElement("i"), button = paintChoice(document.createElement("button"), name, dot);
      dot.className = `choice-dot is-${value}`; button.dataset.choice = value; holder.append(button);
    }
    holder.addEventListener("click", (event) => { const button = event.target.closest("[data-choice]"); if (button) changeSetting({ [key]: button.dataset.choice }); });
  }
  document.getElementById("accentColorInput").addEventListener("input", (event) => changeSetting({ accentColor: event.target.value }));
  document.getElementById("settingsButton").addEventListener("click", () => { syncPictureLists(); dialog.showModal(); });
  document.getElementById("resetSettingsButton").addEventListener("click", () => {
    changeSetting(SETTING_DEFAULTS);
    for (const [select, value] of [[el.themeSelect, "system"], [el.layoutSelect, "studio"]]) if (select.value !== value) { select.value = value; select.dispatchEvent(new Event("change")); }
  });
  applySettings();
}
