"use strict";

let geographyReferenceLoaded = false;

async function loadGeographyReference() {
  const status = document.getElementById("geographyReferenceStatus"), links = document.getElementById("geographyReferenceDownloads");
  if (!status || !links) return;
  status.textContent = "Checking the locally bundled PSGC reference status…";
  try {
    const response = await fetch("data/reference/status.json", { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Reference status unavailable (HTTP ${response.status}).`);
    const text = await response.text(); if (text.length > 50000) throw new Error("Reference status is unexpectedly large.");
    const reference = JSON.parse(text);
    if (reference.schemaVersion !== 1 || !["ready", "source_unavailable"].includes(reference.status)) throw new Error("Reference status has an unsupported format.");
    const ready = reference.status === "ready" && /^[0-9a-f]{64}$/.test(reference.source?.sha256 || "") && Number.isInteger(reference.totalRecords) && reference.totalRecords > 0 && reference.totalRecords <= 50000;
    links.hidden = !ready;
    if (ready) {
      const counts = Object.entries(reference.referenceCounts || {}).filter(([level, count]) => ["region", "province", "city", "barangay", "district", "submunicipality"].includes(level) && Number.isInteger(count) && count >= 0);
      status.textContent = `Pinned reference ${reference.source.edition}, as of ${reference.source.asOf}: ${counts.map(([level, count]) => `${count.toLocaleString()} ${level}`).join("; ")}. Workbook SHA256 ${reference.source.sha256}. ${reference.caveat || "Historical geometry remains unchanged."}`;
    } else status.textContent = `The official source page announces ${reference.source?.edition || "a newer release"} (as of ${reference.source?.asOf || "its published date"}), but its workbook could not be retrieved and verified here. No current hierarchy or crosswalk is bundled. Historical 2023 geometry remains in use. Consult the official release or download the reference status for details.`;
    geographyReferenceLoaded = true;
  } catch (error) { links.hidden = true; status.textContent = `${error.message} Historical geometry remains unchanged; retry or consult the official source.`; }
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("boundaryDetailsButton")?.addEventListener("click", () => { if (!geographyReferenceLoaded) loadGeographyReference(); });
  document.getElementById("reloadGeographyReferenceButton")?.addEventListener("click", loadGeographyReference);
});
