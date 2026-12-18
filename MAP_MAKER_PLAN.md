# Demographic Map Maker Plan

Baseline planning date: 2026-05-27. Local implementation completion status: 2026-10-27.

The Philippine local editor roadmap is implemented in the existing framework-free static app, with a pinned self-hosted SheetJS reader for XLSX. It includes historical boundaries at every level, nationwide/scoped barangay loading, reviewed statistics/categories, individual and bulk editing, visibility controls, publication styling, comparisons, local projects/recovery, and map/batch exports. The published editor deploys from `master`. Implementation status does not certify every browser/device, current legal geography, or full MapChart parity.

Pinned overview and original ADM4 detail builds use native Node tools with checksums and explicit incomplete coverage. Full-package validation is read-only, and output publication stages files with rollback on failure. The original stack/tile proposals below remain future scaling options, not required dependencies. See [README.md](README.md) for current usage and [tools/README.md](tools/README.md) for the implemented pipeline.

## Implementation Ledger — 2026-10-27

| Roadmap area | Local status and limits |
|---|---|
| Manual categories and bulk tools | Implemented: up to 32 groups; paint, erase, eyedropper, multi-selection, rectangle/lasso, parent/filter selection and bulk assignment. Rectangle/lasso use feature bounds centers; the searchable list reaches small places. |
| Visibility | Implemented: hide, isolate, restore selected and Show all. Settings persist without deleting statistics or assignments and apply to map/inset/batch output; temporary selections/tools are not persisted. |
| Publication styling | Implemented: group patterns/order, 1–4-column legends, movable text/legend, ordinary labels, up to 24 space-limited small-place callouts and a repositionable inset using loaded geometry. |
| Output | Implemented: PNG/JPEG/SVG, native Print/Save as PDF, page preview and 640–5,000 px dimensions. Cancellable ZIP batches cover up to 100 areas/128 MB, include source manifests and restore the working map on completion/failure/cancel. |
| Reviewed import | Implemented: CSV/XLSX worksheet selection; exact code or exact name/parent matching; explicit ambiguity/duplicate choices; invalid-statistic exclusion and skipped-row acknowledgement before Apply. Blank and zero remain distinct. No fuzzy user-data joins. |
| Data editing and comparison | Implemented: categorical overlays preserve statistics; searchable/paged linked table; explicit baseline/current columns and periods. Absolute/percentage changes require compatible units/coverage; percentage baselines must be positive. Raw metadata, labels and dormant manual values survive comparison on/off. |
| Project workflows | Implemented: JSON, IndexedDB recovery, drafts, New and bounded Undo/Redo; drag/drop import/Open and reviewed compatible-project merging with explicit conflict preference and category-ID remapping. Current layout/camera/visibility are retained during merge. |
| Classification | Implemented: equal intervals, quantiles, natural breaks (Jenks), continuous, highlight and custom thresholds. |
| Newer reference pipeline | Implemented: source/hash-pinned XLSX reference ingestion, bounded isolated parsing, deterministic atomic outputs and exact-code reconciliation without altering geometry. Actual official Q3 2026 workbook ingestion is source-blocked by recorded HTTP 403/security verification; no newer rows/counts/crosswalks are fabricated. |
| Catalog/accounts/stack | Optional product decisions, not completed scope: worldwide/historical/fantasy catalog, cloud accounts/sync/collaboration, desktop packaging and React/MapLibre/tile migration. |

Import limits are 25 MB, 50,000 rows, 128 columns, 1 million cells, 2,000 characters per cell and a 15-second worker timeout; XLSX expansion is checked against 150 MB. SheetJS CE 0.20.3 mini is vendored under Apache-2.0 with its license/source/hash record. XLSX formulas are not evaluated. Undo/Redo remains bounded to 30 steps/16 MB, retaining one larger current state when necessary. See the README for controls and source caveats; verification evidence is reported separately from this implementation ledger.

## Goal

### MapChart benchmark — 2026-10-26

[MapChart](https://www.mapchart.net/world.html) is the functional benchmark for quick manual maps: select geography, color places, label groups and export. Keep the current Philippine statistical workflow alongside that manual workflow. Worldwide coverage is a separate open product decision.

The implementation followed this delivery order; all four local feature tranches are now implemented:

1. Named Categories mode, direct assignment, group recoloring/renaming, truthful categorical legends, and project/recovery/undo support while preserving numeric data.
2. Multi-selection, bulk assignment, erase/eyedropper, hide/show and custom isolation.
3. Patterns, legend ordering/columns, insets/callouts and practical JPEG/PDF output.
4. Reviewed name/parent matching, XLSX/categorical imports, linked data tables and period comparisons.

Judge quality with the same manual-editing, import-review, export and recovery tasks. More features alone do not establish that our tool is better. The completed local editor scope does not establish global catalog parity or superiority; boundary currency and source limitations remain separate from editor functionality. Detailed comparison and acceptance criteria are recorded in the project's Obsidian notes.

Build a program for creating clean, infographic-style Philippine demographic maps like the reference image, with geography support down to the barangay level and place-name, statistic and custom labels. Callout leader lines are implemented; rankings and richer editorial templates remain optional extensions.

The core product is a local-first map design app where the user can:

- Pick a Philippine geography level: country, region, province, city/municipality, or barangay.
- Load statistics or categories from CSV/XLSX keyed by PSGC code or explicitly reviewed exact names with parent context.
- Style the selected geography as a choropleth or highlighted map.
- Export a polished static image for reports, social posts, or infographics.

## Important Barangay-Level Reality

The implemented source package has 42,026 barangay geometry records representing 41,803 distinct PSGC codes, based on 2023 PSA/NAMRIA data. It has documented missing/fuzzy/repeated matches. A lightweight simplified overview now uses color batches, buffered viewport culling and spatial hit testing; original unsimplified barangay geometry loads for focused scopes and bounded zoomed views. Gzip city detail, indexed search and cached hierarchy lookups avoid loading or rebuilding the entire detailed country on each interaction. Do not equate polygon count with complete current administrative coverage.

Practical design rule:

- National map view: best for regions, provinces, or cities/municipalities.
- Province/city/municipality focused view: best for barangay-level maps.
- Full-country barangay view: allowed for data completeness and export, but visually dense and probably not useful without aggregation or zoomed insets.

## Visual Target

The reference image has these reusable design traits:

- No conventional basemap.
- A simplified Philippines silhouette.
- Filled administrative polygons using a restrained color ramp.
- Thin internal borders, usually white or pale.
- Strong contrast for highlighted areas.
- Poster-style export dimensions.
- Optional background texture or low-opacity decorative shape later.

First version should focus on the map body only:

- Choropleth fills.
- Boundary strokes.
- Region/province/city/barangay selection.
- Transparent or solid background.
- Export-ready layout.

## Future Product/Stack Options

Build a web app that runs locally during development and can later be packaged as a desktop app if needed.

Suggested stack:

- Frontend: React, TypeScript, Vite.
- Map rendering: MapLibre GL JS for WebGL vector maps.
- Styling/math: D3 color scales.
- State: Zustand or a small reducer-based store.
- Data prep: Python or Node CLI using GDAL/OGR, Mapshaper, and Tippecanoe.
- Geometry delivery: PMTiles or local vector tile files instead of loading all barangay polygons as one giant GeoJSON.
- Project persistence: JSON project files plus local assets.

Why this shape:

- The app needs design controls, not just GIS viewing.
- Barangay boundaries are too heavy for naive browser GeoJSON at national scale.
- Static export quality matters as much as interactivity.

## Data Sources

Primary reference data:

- [PSA PSGC](https://psa.gov.ph/classification/psgc/summary): official geographic codes and administrative hierarchy.
- [PSA PSGC API](https://psa.gov.ph/classifications-api/psgc): official API for regions, provinces, cities/municipalities, barangays, versions, and PSGC filtering.
- [HDX/OCHA Philippines Subnational Administrative Boundaries](https://data.humdata.org/dataset/caf116df-f984-4deb-85ca-41b349d3f313): public admin 0-4 boundary dataset sourced from NAMRIA/PSA, useful for region through barangay geometry.
- [BTAA mirror metadata for the HDX dataset](https://geo.btaa.org/catalog/caf116df-f984-4deb-85ca-41b349d3f313): useful because it exposes caveats, level counts, review dates, and license metadata.
- [GeoRisk ArcGIS PSA Barangay layer](https://portal.georisk.gov.ph/arcgis/rest/services/PSA/Barangay/MapServer/layers): older 2016 PSA barangay boundary service with GeoJSON support; useful as a fallback or comparison source, not the preferred primary dataset.

Data caveat:

The app should clearly record dataset version, source, and caveats. HDX/OCHA boundaries are public and practical, but the metadata describes them as indicative rather than official legal boundaries.

The [official PSA release page](https://psa.gov.ph/classification/psgc) announces Q3 2026, published 12 October and describing the hierarchy as of 30 September 2026. Download attempts recorded on 26 October returned HTTP 403; an ordinary browser visit remained at security verification. The bundled reference status records this blocker. No Q3 workbook bytes, derived counts or newer hierarchy rows are included, and the 2023 geometry remains the active source. A later reference build must use verified-origin workbook bytes and an explicit SHA256 pin; a local checksum alone does not authenticate a publisher.

## Data Pipeline

The implemented complete build is `npm run boundaries:full`; `npm run boundaries:check` verifies existing sources, outputs and exact detail geometry. The general custom-source importer writes isolated normalized GeoJSON, lookup, report and metadata; see [data/raw/README.md](data/raw/README.md). It does not rebuild the active country's full package.

The newer-reference path is implemented separately in `tools/geography-reference.mjs`. When the official workbook is accessible, its hash-pinned build publishes `data/reference/status.json`, compact `snapshot.json`, complete `reconciliation.csv` and `reconciliation.md` atomically. It distinguishes exact-code agreement, name/level/encoded-parent discrepancies, missing historical geometry and identifiers absent from the newer reference. It proposes no fuzzy/name-based remapping and modifies neither geometry nor active/saved project joins. Failed builds preserve previous outputs. See [reference instructions](data/reference/README.md); the current bundled status is source-unavailable, not a completed current-hierarchy ingestion.

The original future scaling pipeline is:

1. Download source boundary files.
2. Normalize all admin levels to a common CRS.
3. Convert shapefiles to GeoPackage or GeoParquet for stable processing.
4. Normalize field names:
   - `psgc_code`
   - `name`
   - `level`
   - `region_code`
   - `province_code`
   - `city_municipality_code`
   - `barangay_code`
   - `source_version`
5. Join HDX/OCHA boundary records to PSA PSGC records.
6. Generate a reconciliation report:
   - matched records
   - unmatched PSGC barangays
   - boundary records missing from current PSGC
   - renamed or duplicate names
   - geometry issues
7. Simplify geometries by zoom/export level.
8. Generate vector tiles or PMTiles for the app.
9. Generate a lightweight lookup database for search and joins.

Outputs:

- `admin_boundaries.pmtiles`
- `admin_lookup.sqlite` or `admin_lookup.duckdb`
- `psgc_reconciliation_report.md`
- `source_metadata.json`

## App Workflow

1. Start a project.
2. Choose map scope:
   - Philippines
   - region
   - province
   - city/municipality
   - custom selection
3. Choose map level:
   - region
   - province
   - city/municipality
   - barangay
4. Import data:
   - CSV or XLSX, with worksheet selection
   - statistic column or category overlay mode
   - preferred join key: exact PSGC code
   - reviewed exact name plus parent context; resolve ambiguous names explicitly
5. Review matches:
   - exact matches
   - unmatched/ambiguous rows and duplicate identifiers
   - nonblank invalid statistics; blanks remain missing and zero is valid
   - explicit first/last/exclude duplicate policy and skipped-row acknowledgement
   - Apply only after review; retain existing map data until then
6. Style map:
   - palette
   - bins or continuous scale
   - highlight color
   - border color and thickness
   - background color or transparency
   - missing-data style
   - categories, patterns, bulk assignment and hide/isolate/restore
   - natural breaks, legend columns, callouts and inset
7. Export:
   - PNG
   - JPEG or SVG; native Print/Save as PDF
   - cancellable selected-area ZIP with source manifest
   - project JSON

Optional local steps include editing the linked table, comparing explicitly named reference periods, or reviewing and merging a compatible JSON project. Comparison uses current minus baseline, or `(current − baseline) / baseline × 100` for positive baselines. Missing/nonfinite pairs and zero/negative percentage baselines remain missing. Source rows, raw metric metadata, labels and manual values are retained; numeric overrides are ignored only while comparison is active. Confirm matching units, metric meaning and geographic/observation coverage before comparing.

## MVP Scope

The first useful version should include:

- A Philippines map canvas with no basemap.
- Region, province, city/municipality, and barangay boundary layers.
- Scope picker for at least one region/province/city to prove barangay-level rendering.
- CSV import with PSGC-code join.
- Choropleth style controls.
- Missing-data styling.
- Static PNG export.
- Saved project configuration.

Original MVP non-goals (historical scope):

- Callout leader lines were excluded from the first MVP and have since been implemented.
- Ranking badges.
- Built-in demographic datasets beyond sample data.
- Manual polygon editing.
- Legal-boundary certification.

## Local Roadmap Completed After MVP

The implementation ledger above is the current status. Labels, reviewed imports, movable legend/text presets, square/portrait/report exports and the original statistical color modes remain available alongside these completed additions:

- CSV/XLSX exact code/name/parent review, category overlays, linked table and explicit period comparisons.
- Bulk selection/editing, erase/eyedropper and persistent visibility/isolation.
- Patterned categories/order, multicolumn legends, insets and bounded callout leader lines.
- JPEG, native Print/Save as PDF and cancellable selected-area ZIP exports.
- Natural-breaks classification, drag/drop and reviewed project merging.
- Hash-pinned reference/reconciliation tooling and a truthful official-source blocker/status UI.

Remaining source-dependent work is retrieval and validation of the newer official workbook, followed by human review of its discrepancies; this is not an updated geometry package. Broader real-device/screen-reader/browser coverage, export-image quality checks and measured performance improvements continue as validation/maintenance. Fuzzy matching, ranking cards, reusable editorial templates, global catalog, cloud accounts and framework/tile migration are separate product decisions.

## Future Architecture Options

Current rendering uses classic-script modules under `src`, an SVG projection, batched paths, viewport culling, spatial hit testing and bounded original-detail loading. Local recovery is in `src/project-session.js`; data extraction/validation lives under `tools`. The following component names describe a possible migration, not existing files.

Proposed frontend modules:

- `MapCanvas`: renders MapLibre map, handles viewport and layers.
- `LayerPanel`: toggles admin levels and visual layers.
- `DataImportPanel`: handles CSV/XLSX import and join selection.
- `MatchReviewPanel`: shows matched/unmatched geography rows.
- `StylePanel`: controls color ramp, borders, opacity, missing data, and highlights.
- `ExportPanel`: controls dimensions, scale, background, and file type.
- `ProjectStore`: stores map scope, data joins, styles, and export settings.

Proposed backend or CLI modules:

- `fetch_sources`: downloads or verifies source files.
- `build_psgc_index`: pulls PSA PSGC records and versions.
- `normalize_boundaries`: converts source geometry into internal schema.
- `reconcile_psgc`: compares boundary features against PSA codes.
- `build_tiles`: creates vector tile or PMTiles outputs.
- `build_fixtures`: creates small sample datasets for tests and demos.

## Future Tile Rendering Strategy

Current PNG/JPEG/SVG exports and native Print/Save as PDF use the SVG map and preserved geometry; selected-area ZIP export is implemented. The vector-tile-specific rendering/export path below is a future architecture proposal, not a missing requirement for the current local editor.

Use vector tiles for normal interaction:

- Render admin polygons by level.
- Filter tiles by selected scope.
- Style fills dynamically from imported data.
- Keep boundaries crisp with separate line layers.

Use a dedicated export path:

- Set fixed viewport and dimensions.
- Render at high pixel ratio.
- Wait for all map tiles to load.
- Export canvas to PNG.
- If migrating to MapLibre, retain the implemented SVG/print workflow or design a separate geometry-to-SVG path when canvas export is insufficient.

## Performance Risks

- Loading all original barangay detail at once is too large for normal browser interaction; keep the overview and bounded detail tiers.
- Island geometry can create very large polygon feature counts.
- Fuzzy matching can produce false positives if barangay names repeat across cities.
- Exporting high-resolution images can fail if the browser canvas exceeds GPU limits.

Mitigations:

- Consider PMTiles/vector tiles only if profiling justifies replacing the existing bounded SVG/detail tiers.
- Filter barangay rendering by selected parent geography where possible.
- Require parent context for non-code joins.
- Keep simplified geometry tiers.
- Add export size presets with tested maximums.

## Validation Plan

Data validation:

- Report source polygon count, distinct PSGC count and documented missing places separately.
- Preserve every source polygon, including repeated PSGC assignments; apply a joined statistic consistently to all records sharing its code.
- Produce a report for unmatched or ambiguous geographies.
- Verify raw/generated hashes, exact original detail coordinates, islands/holes and indexed scope membership.

Rendering validation:

- Test national region-level map.
- Test province-level city/municipality map.
- Test city-level barangay map.
- Test an island-heavy province.
- Test NCR barangay density.

Export validation:

- Export transparent PNG.
- Export solid-background PNG.
- Verify JPEG flattening, SVG patterns and removal of editor selection markers.
- Inspect native print/PDF output using explicit print settings.
- Exercise ZIP batches, hidden/isolation behavior, source manifests, cancellation/failure and map/history restoration.
- Export at social-post size.
- Export at print-ish high resolution.

## Suggested Milestones

### Milestone 1: Data Foundation — Implemented for the Pinned Historical Source

- Set up project skeleton.
- Add data-source metadata file.
- Build PSGC lookup import.
- Convert boundary source into normalized local data.
- Produce first reconciliation report.

### Milestone 2: Tile Generation — Future Option

- Generate vector tiles/PMTiles for admin levels.
- Confirm tiles render in a minimal MapLibre page.
- Add parent-geography filters.

### Milestone 3: Basic Map Editor — Implemented

- Add map canvas.
- Add geography scope picker.
- Add layer styling controls.
- Add simple color ramp.

### Milestone 4: Data Join — Implemented

- CSV/XLSX review with exact code or exact name/parent joins, explicit ambiguity/duplicate handling and invalid-statistic exclusion.
- Categorical overlays, linked editable table and preserved original accepted columns.
- Period comparisons with explicit units/coverage expectations, missing/zero rules and preserved manual data/labels/metadata.
- Review before applying; maintain local recovery and undoable edits.

### Milestone 5: Export — Implemented for Local Map and Batch Workflows

- Add fixed-size export frame.
- Export PNG/JPEG/SVG and native Print/Save as PDF.
- Cancellable selected-area ZIP with source manifest and map restoration.
- Save and reload project JSON.

### Milestone 6: Local Infographic Polish — Implemented

- Movable legend/map text, labels and layout presets are implemented.
- Patterned/reordered categories, 1–4-column legends, detail inset and bounded callouts are implemented.
- Bulk painting/erase/eyedropper, rectangle/lasso/parent/filter selection and visibility controls are implemented.
- Ranking/card overlays and reusable editorial templates are optional additions, outside this completed local feature scope.

### Milestone 7: Project and Reference Workflows — Implemented; Newer Source Ingestion Blocked

- Drag/drop and reviewed, compatible-project merge preserve current layout/camera/visibility and support Undo.
- Pinned official-reference ingestion/reconciliation CLI, atomic outputs and source-status UI are implemented.
- Actual Q3 2026 workbook retrieval is blocked by the recorded official HTTP 403/security verification; no fabricated hierarchy or implicit geometry update.

## Open Decisions

- Whether a desktop package is useful beyond the current static web app.
- Whether a worldwide/historical/fantasy catalog or cloud accounts/sync/collaboration should be a separately scoped product.
- Which reusable export templates or richer ranking/card/inset/batch variants are useful beyond the implemented controls.
- Whether vector tiles justify a new rendering stack beyond the current bounded detail approach.
- How to review future fuzzy matching without silently joining ambiguous places.
- Whether a dedicated downloadable PDF renderer is useful beyond native Print/Save as PDF.

## Definition of Done for MVP

The MVP is done when a user can open the app, choose a province or city, load a PSGC-coded CSV with barangay-level values, style the map, and export a clean PNG without manually touching GIS software.
