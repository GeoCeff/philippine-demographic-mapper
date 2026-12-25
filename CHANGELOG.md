# Changelog

All notable changes to this project will be documented here.

## Unreleased

### My maps library

- Search saved maps by name, sort by newest, oldest or name, and see how many match.
- Each card shows the saved map's colors, area, level, type, data and last saved time.
- Duplicate a map into a separate copy or download its JSON from the card, without opening it.
- Delete now asks on the card with Keep map in focus, and cancelling Open returns to the library.
- Damaged entries no longer stop the other maps from being listed. Loading, empty, no-match and storage-error states each have their own message.
- New saved maps use collision-resistant keys. Maps saved earlier keep theirs.

### Offline import precache

- Explicitly precached `src/csv.js` and `assets/vendor/xlsx-0.20.3.min.js` alongside `src/data-import-worker.js` in `sw.js` (deduplicated, without eager worker execution or detailed barangay chunks), so the core app and local CSV/XLSX parser can work offline after a successful cache.
- Added a mocked service worker regression check in `tools/test-data-workspace.mjs` verifying precache entries, exclusion of detailed barangay chunks, and normal cache/fetch semantics. Verified actual Brave offline-origin QA: 55 cached entries included the worker and its CSV/XLSX dependencies, no detailed chunks; with the isolated local server stopped, the app opened and parsed a synthetic XLSX with both province rows matched. No production deployment or cross-browser claim.

### Polish branch handoff (local only, not deployed)

Summary of 17 verified local commits on the MapMaker polish branch, grouped by category. This is not a tagged release, version bump, or live deployment.

#### Layout and mobile

- Updated the Cebu card.
- Improved responsive layout at 320 px and 360 px mobile widths.
- Refined narrow import review rows for small screens.

#### Search and import review

- Search handles accents and extra spaces, supports exact city aliases, and prompts for a PSGC code on ambiguous names.
- Added an alias cache to avoid redundant normalized lookups across queries.
- Added Total, Ready and Excluded counts, with All, Ready and Excluded row filters in import review.
- Kept import review state cached as display-only without applying stale results.
- Neutralized formula-like text in exported review reports without altering original imported data.

#### Export and reliability

- Added a guard against duplicate export runs.
- Clarified export outputs: optional PNG transparency vs. JPEG solid backgrounds, SVG, single offline interactive HTML page (not batch ZIP), and native Print/Save as PDF vs. saving an editable JSON project.

#### Navigation and keyboard

- Deliberate task navigation dismisses the opening help.
- Improved keyboard navigation flow and focus handling.

#### Performance (synthetic workloads)

Timings and counts below are from synthetic workloads only, not universal real-world performance:

- **5,000 repeated-name rows / 500 features:** ~37,226 ms -> 33 ms.
- **500 distinct typos / 500 features:** 3,927 ms -> 1,359 ms, with identical suggestions.
- **4 queries across 42,026 synthetic places:** 168,104 -> 42,026 name normalizations (75% reduction in normalizations, not a 75% speedup).

#### Verification

- All `npm` tests passed on the local branch.
- Browser checks covered narrow/mobile review, exact city selection and ambiguity prompts, SVG export, and keyboard behavior.
- No claim is made for full cross-browser or assistive-technology certification.

### Three layouts, background maps and live controls

- Choose between three editor layouts: Studio, Guided and Atlas. Settings also has accent colors, text size, animations, the hover card and mouse wheel behavior. None of these change the map.
- Put satellite, terrain, topography, relief, ocean floor or city lights behind the map. The picture is downloaded from EOX or NASA only after you choose one.
- Combine any regions, provinces or cities into one map, with shortcuts for Luzon, Visayas, Mindanao and Greater Manila.
- Place names avoid each other, show towns as dots and appear as you zoom in.
- Pick styles, palettes, water and page sizes from pictures. There are 12 more palettes, your own palette colors and nine water styles.
- Sliders and color pickers change the map while you drag. The theme change spreads from where you click, and selections, panels and popups move smoothly.
- The legend starts where it hides the least land.

### A full page editor

- Add icons, 16 shapes, arrows, percentage rings, picture charts, column charts, scale bars and north arrows.
- Style every item: gradient, outline, shadow, opacity, rounded corners, picture crop, and weight, spacing, alignment and wrapping for text.
- Select several items to move, line up, space evenly, group, lock, hide or restyle them together. Copy, paste, duplicate, delete and undo work from the keyboard.
- Items can sit behind the map or run past the edge of the page.
- Style the page with gradients, patterns, a background picture and frames, and the sea with coast outlines, glows, ripples and map grid lines.
- Give the title, place labels and legend their own look, including a horizontal legend bar.
- Choose from 10 layouts, 14 styles, 12 color themes, 9 page sizes and 12 fonts, or save your own designs to use on other maps.
- Maps saved earlier open looking the same.

### Interactive pages, points, comparisons and finer design tools

- Export an interactive web page: one offline HTML file with hover details, zoom, keyboard support and a data table, for up to 3,000 places.
- Add points such as schools or clinics from a CSV with latitude and longitude.
- Show two statistics at once, with colors for one and circles for the other.
- Resize and turn design items with handles, with guides that snap to the page and to other items.
- Add callouts that point to a place, and small maps of another year or column that can share the main map's colors.
- Add Report figure and Compare years layouts. Design text now scales with the page, so phones, large screens and files match.
- Add Montserrat, Playfair Display, Bebas Neue and Geist as map fonts. Exported files carry the fonts they use.
- Start from one city or town, by barangay.
- Population and poverty change use fixed color groups around zero, so one extreme place no longer washes out the map.

### Design mode, 3D maps and more official numbers

- Add a Design tab: text, shapes, pictures, big numbers, top-place lists and fact boxes that follow the data, with three starter layouts.
- Add a 3D view for up to 2,000 places, either raised evenly or with height showing the number.
- Add 2020 population, population change, and 2018, 2021 and 2023 poverty rates from PSA. Places whose area changed are left blank.
- Add dark poster, blue sea and green infographic styles, a land shadow, and one-click coloring where neighbors differ.
- Show quick facts for the map, and rank, share and precision for a chosen place.
- Choosing a barangay on the nationwide map no longer redraws the map.

### Quieter hover and denser editor

- Make dragging, wheel zoom and pinch smooth on large maps: the painted map moves as one layer and is redrawn sharply when the gesture ends. Zooming out no longer rebuilds shapes that are already drawn.
- Replace the large hover card with a small one showing the place, where it is, its value and its legend color. It waits briefly, fades, and outlines the place. Codes, sources and editing stay one click away in the place panel.
- Match dropdown lists to the light and dark themes in browsers that support styled selects (current Chrome and Edge); others keep their standard list.
- Simplify the layout: one top bar with undo/redo, a File menu and Export; one toolbar and one status line around an edge-to-edge map; a side panel that starts at its tabs. Less-used settings sit in collapsed sections and help text is shorter.
- Fix totals being labeled as rates in Categories mode.
- Fix the crowded tablet header, misaligned phone title, and the keyboard covering place details on phones. Say when an edited number is a total that the map shows as a rate.

### 2026 places and 2024 census

- Move to PSA's place list of 30 September 2026: the Negros Island Region, Sulu in Region IX and the eight Special Geographic Area towns now match official files. Shapes are 2023 NAMRIA/PSA data with later changes applied by an independent project. Four new barangays still have no published shape.
- Add 2024 census population and density at every level, rates per 1,000 people or per square kilometer, and bubbles for totals.
- Correct older codes and lost leading zeros during import review, offer similar names for confirmation, and add city or barangay counts up to a larger level.
- Open older projects with their place codes and original colors updated in memory, with a list of anything to review. Restoring an older recovery copy first keeps the original under My maps.
- Add My maps, a starting choice, report/slides/print styles, a Metro Manila inset, a tool picker above the map, arrow-key movement between places, a warning for colors that look alike to color-blind readers, and offline use after the first visit.
- Fix white borders hiding the nationwide barangay map, the palest color fading into the page, two-sided comparison colors, and exports that were mostly margin. Opening Export now shows the map at the page's own shape.
- Leave imported file and sheet names out of exported maps, and add a content security policy.
- Replace three boundary tools and the custom shapefile reader with one builder and one checker. The map package shrinks from about 370 MB to 90 MB.

### Added

- Add local CSV/XLSX import review with exact code or exact name/parent matching, explicit ambiguity resolution, first/last/exclude duplicate choices, invalid-statistic exclusion and skipped-row acknowledgement before Apply. Preserve blank versus zero and original accepted columns. Add worksheet selection, categorical overlays that retain statistics, and a searchable/paged editable table linked to map selection.
- Add named baseline/current period comparisons with absolute and percentage change. Missing/nonfinite pairs and zero/negative percentage baselines remain missing. Keep source rows, raw metric metadata, custom labels and dormant manual values intact; ignore numeric overrides while comparing and restore them when comparison is turned off.
- Extend Categories mode with solid/diagonal/dot/crosshatch fills, group reordering, erase and eyedropper tools, rectangle/lasso/multi-place selection, parent/filter selection and bulk category assignment. Add saved hide/isolate/restore controls without deleting underlying data. Keep the 32-category limit and explicit keyboard assignment controls.
- Add natural breaks (Jenks), 1–4-column legends, bounded small-place callouts and a repositionable detail inset using loaded geometry. Preserve visibility in ordinary and batch exports, and remove editing selection outlines/handles from final output.
- Add JPEG, native Print/Save as PDF and cancellable ZIP exports for up to 100 selected areas/128 MB of map data, with source/area manifests and working-map restoration on success, failure or cancel. Retain PNG/SVG, transparency where supported, dimensions and page preview.
- Add CSV/XLSX/JSON drag/drop and reviewed JSON project merging with explicit conflict preferences, safe category-ID remapping and statistic compatibility checks. Keep the current layout, camera and visibility; preserve undoable applied changes.
- Add a pinned-source PSGC reference CLI and boundary-dialog source status. The tool validates workbook hashes/layout/hierarchy and atomically publishes exact-code reconciliation outputs without updating geometry or guessing crosswalks. The Q3 2026 official release announcement is verified, but recorded workbook requests returned HTTP 403 and the browser remained at security verification; no newer workbook rows or counts are bundled.
- Vendor SheetJS CE 0.20.3 mini under Apache-2.0 with a source/checksum record. Bound local parsing by file/cell/row sizes, worker time and checked XLSX expansion; do not evaluate formulas.

These changes are not part of a tagged release; the published editor deploys from `master`.

### Repository

- Refresh the README with an illustrative showcase, current setup/user guide, privacy/recovery behavior, data provenance and measured-next-step roadmap. Align contribution/security guides, data guides and issue/PR templates with the current editor and pinned full-build workflow.
- Update application/repository descriptions, homepage/topics and share metadata; retain explicit historical-data limitations.

### Changed

- Harden CSV/project trust boundaries, preserve small nonzero statistics, protect issue metadata, and collapse constant-value color scales. Validate complete project candidates and keep imported colors inert.
- Fix stale boundary retries, overview downgrades and detailed-border eligibility in smaller regional maps. Cancel obsolete requests and expose loading/partial/fallback detail status. Add native two-finger pinch navigation.
- Add local recovery with explicit Restore/Discard, bounded undo/redo, New, saved cameras, metric metadata/precision and source-version notices. Add Focus map, export page preview, border presets and complete mobile background isolation; group map text controls in Appearance.
- Preserve edits made while local recovery is being cleared, serialize deletion after pending saves, and invalidate deleted durable state without immediately recreating an unchanged recovery copy.
- Keep recovery saving status and unload protection when newer edits are queued during an in-flight write, and invalidate `durableSignature` when a write starts so editing back to a previously durable state before a pending write finishes still writes it back instead of leaving stale recovery data.
- Make boundary checks read-only and validate every detailed chunk against original geometry. Stage/rollback data output sets, validate custom polygons, support dense bounds and handle local-server errors without terminating the process.
- Load original 2023 barangay geometry for province/city views and bounded zoomed overview areas, retaining all 42,026 curated records and original holes/islands. Add reproducible checksum-verified native SHP/SHX/DBF extraction, gzip city detail and explicit overview fallbacks. Replace national per-place SVG nodes with color batches, viewport culling and spatial hit testing; cache geography/search hierarchy lookups and tooltip content while preserving editable places and vector export.
- Restyle the editor with monochrome surfaces, self-hosted Geist/Geist Mono/Geist Pixel fonts, numbered tool sections, soft map framing and a restrained halftone brand. Add persistent System/Light/Dark themes without changing project or export colors; preserve full-canvas navigation, readable mobile controls, keyboard focus and reduced-motion support.
- Add customizable legend titles, group labels/colors, palette reversal, missing-data entries, card/text styling, opacity and typography. Arrange the legend/title/subtitle/source with dragging, keyboard nudges, percentage controls and presets; persist bounded relative positions and export without editing handles. Validate imported settings and restore defaults for older projects. Suppress rectangular SVG focus/native-drag boxes during pointer gestures while retaining boundary-shaped keyboard focus.
- Explain place identifiers, exact place types and parent areas in shared hover/editor details. Show the named statistic, CSV/manual source, annotations and specific missing-value reasons; keep hover cards within the map and dismiss stale cards on redraw. Clarify import/export help, search context and import row contents without duplicating problem rows. Blank or formatting-only numeric cells remain missing instead of becoming zero.
- Use the full map canvas instead of a narrow portrait frame. Fit to the available aspect ratio without stretching boundaries, preserve zoom and center across resizing, and rebuild the title/legend layout to keep text undistorted.
- Fix map dragging so the background, title, legend and clipping frame stay aligned throughout the gesture. Add cursor-anchored wheel zoom, scope-relative zoom limits and robust pointer cleanup. Navigation preserves boundary nodes and refreshes labels after movement settles.
- Replace stacked controls with a map-first workspace, four task tabs, a contextual place editor and one mobile tools sheet. Add plain-language labels, filtered area navigation, guided image downloads, keyboard focus handling, import replacement choices and place drafts that survive panel changes. Keep selected-place statistics in their original color, emphasizing selection with an outline.
- Default to real historical Philippine boundary geometry; derive scopes from canonical source codes, preserve islands/holes, and align every independently loaded scope in one projection.
- Build and index national, regional, provincial and city barangay packages, preserve unmatched/repeated records, and expose source versions, checksums and coverage gaps.
- Add per-place CSV/manual labels and statistics, zoom/pan, child-map navigation, downloadable templates, collision-aware labels and an exported map legend. Project JSON now retains manual edits and label settings.
- Keep fixture builds separate from real map outputs and build the pinned boundary package for GitHub Pages.
- Make exact-code searches work with Enter and update statistic headings while typing. Keep source notes at the bottom of small scopes, and preserve the preview extent and background when exporting different image proportions.
- Corrected custom classification: ignore blank/duplicate thresholds, interpolate enough colors for every class, and label open-ended legend boundaries. Imported bin counts are rounded and limited to the existing 3–7 range.
- Added classification regression checks to the existing smoke suite.
- Split the browser app monolith into focused classic-script modules for data fixtures, state, CSV parsing, matching, classification, render helpers, export/project persistence, and shared utilities.
- Updated `npm run check` so syntax validation covers every source module.
- Improved CSV import review with duplicate-code warnings, wrong-level detection, parent-scope validation, non-numeric value warnings, clearer issue rows, and issue CSV export.
- Added a smoke test for import matching behavior.
- Added a boundary-source selector and normalized GeoJSON renderer bridge so the SVG map can use generated pipeline output as well as built-in fixtures.
- Added export layout text controls for title, subtitle, and source note that render into the SVG and PNG output.
- Added GitHub Pages deployment, sample CSV documentation, an issue-demo CSV, and sample validation tests.

## 0.1.0 - 2026-06-08

### Added

- Local static prototype for creating Philippine choropleth maps.
- Simplified sample geography fixtures for region, province, city, and barangay workflows.
- CSV import and PSGC-code matching.
- Choropleth styling, missing-data styling, highlight styling, PNG export, and project JSON save/load.
- No-dependency PSGC/boundary reconciliation pipeline.
- Generated sample normalized boundary GeoJSON, lookup JSON, and reconciliation report.
- Project documentation, license, contribution guide, security policy, and GitHub issue templates.
