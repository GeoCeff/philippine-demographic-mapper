# Philippine Demographic Mapper

Create Philippine choropleth and categorical maps from reviewed CSV/XLSX data, edit places individually or in groups, compare reference periods, and export with your own colors, labels and legend. Runs in your browser without an account or an application upload service.

[Published editor](https://geoceff.github.io/philippine-demographic-mapper/) · [Data tools](tools/README.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

Existing screenshots may show an earlier version of the editor.

![Philippine Demographic Mapper with an illustrative province map](docs/images/editor-desktop.png)

*The screenshot uses made-up example scores. Boundaries are a historical, incomplete 2023 snapshot; the app does not supply current population observations or certify legal boundaries.*

## What you can do

| Task | Tools |
|---|---|
| Explore places | Region, province/independent city, city/municipality and barangay layers; national or focused scopes; place/code search and child-map navigation |
| Add and review data | CSV/XLSX import by exact codes or exact names with parent context; ambiguity and duplicate review, categorical overlays, editable linked tables and explicit period comparisons |
| Edit groups of places | Paint, erase, pick a category, multi-select, rectangle/lasso selection and parent/filter selection; assign categories, hide/isolate and restore places |
| Design the map | Statistical classification including natural breaks, up to 32 named categories with solid/patterned fills, border presets, labels and editable legends with 1–4 columns |
| Arrange the output | Drag title, subtitle, source and legend; use keyboard nudges, numeric positions or presets; add small-place callouts and a detail inset |
| Keep working | JSON project files, reviewed project merging, drag/drop, camera/metric settings, local recovery, unfinished drafts, New and bounded Undo/Redo |
| Export | PNG/JPEG/SVG, native Print/Save as PDF, custom dimensions/page preview and cancellable area ZIP batches with a source manifest |
| Use less screen space | Focus map, one mobile tools sheet, mouse/wheel or touch/pinch navigation, light/dark/system themes |

The interface follows a restrained monochrome direction inspired by [Bryl Lim](https://bryllim.com/), using self-hosted Geist fonts. Map colors remain independent of the interface theme. Keyboard controls, visible focus and reduced-motion support are included; full assistive-technology and cross-browser verification remains ongoing.

<details>
<summary>Mobile Focus map example</summary>

<img src="docs/images/editor-mobile-focus.png" width="390" alt="Mobile Focus map with illustrative scores, map controls and a movable legend">

The same made-up example scores, with secondary chrome hidden for a larger map.

</details>

## Run locally

Use **Node.js 24**, the runtime tested in CI. There are no npm packages to install. XLSX reading uses the pinned, self-hosted SheetJS browser bundle already included in `assets/vendor/`.

```powershell
git clone https://github.com/GeoCeff/philippine-demographic-mapper.git
cd philippine-demographic-mapper
npm run boundaries:full
npm run serve
```

Open [http://127.0.0.1:4173/](http://127.0.0.1:4173/). Use the server rather than opening `index.html` through `file://` so the browser can fetch the map files.

The first full build downloads approximately 400 MB of pinned sources and produces approximately 370 MB of generated overview/detail data. Allow disk space for source files, outputs and staging. Matching cached inputs are reused. Raw GIS files and generated map packages are ignored by Git; GitHub Pages builds its own package.

For a smaller overview-only setup, run `npm run boundaries:barangays` instead of `boundaries:full`. Original detailed borders require the additional detail stage. Running a base build replaces its index, so follow it with `npm run boundaries:detail` to restore detail descriptors.

## Make a map

1. **Places:** choose an Area and Map level. Search by name or PSGC code; ambiguous names need a specific code. The province layer includes independent cities so their areas are represented.
2. **Data:** download a template or import CSV/XLSX. Choose the worksheet, matching method, columns and import mode. Review matches, exclusions and statistics before **Apply reviewed import**. The existing map stays intact until Apply. **Try sample data** creates illustrative numbers only.
3. **Edit:** click a place, or focus a boundary and press Enter. Apply a value/custom label; a blank value explicitly clears the statistic, and zero remains valid. Manual values take precedence in ordinary Statistics mode. The linked Data table supports searchable, paged edits and map selection.
4. **Appearance:** choose colors, classification, labels and border styles. Use **Map tools and selection** for bulk edits and visibility. Customize the legend, callouts or inset, then use **Map text and layout** for the title, subtitle and source. **Arrange map** moves layout elements; arrow keys nudge, Shift moves farther and Escape finishes.
5. **Export:** frame the map using pan/zoom, optionally enable page preview, choose PNG/JPEG/SVG and dimensions, then download. Print opens the browser's native dialog; choose Save as PDF there. Changing aspect ratio may add margins to retain the view. Editor selection outlines and layout handles are removed from output.
6. **Save:** download an editable JSON project. Open restores its data, appearance and camera. Apply unfinished fields before saving a file; local recovery separately retains drafts.

Example CSV — these numbers are illustrative:

```csv
psgc_code,name,value_2020,value_2025,category,label
0702200000,Cebu,1250,1350,Study area,Example only
1381300000,Quezon City,3200,3360,Priority area,Example only
```

### Import, review and compare

Codes match exactly, preserving leading zeros. Name matching normalizes case and whitespace only; a parent name/code column narrows the candidates. Repeated names require an explicit choice or exclusion. There are no fuzzy or silent ambiguous joins. Matching uses the chosen map level, area and historical source names, so newer identifiers may have no geometry.

Duplicate matched places are excluded by default. Explicitly choose the first or last row if appropriate. Nonblank nonnumeric entries in the chosen statistic column are excluded; blank cells remain missing and numeric zero is valid. Review the complete matching CSV and acknowledge exclusions before applying the remaining rows. Original accepted columns are retained alongside resolved place codes. Choose **Category overlay · keep statistics** and the category-name column to assign groups without replacing numeric rows, comparison settings or manual statistics; blank categories leave existing assignments unchanged.

Under **Compare two reference periods**, choose two columns and name both periods. Use columns with the same metric, unit, geographic coverage and observation basis. Absolute change is current minus baseline. Percentage change is `(current − baseline) / baseline × 100`; zero or negative baselines, missing/non-numeric values and nonfinite results remain missing. A zero current value with a positive baseline is a valid −100% change. Custom labels and manual statistics are retained, but manual numeric overrides are ignored while comparison is active. Edit baseline/current cells in the table; turning comparison off restores the original statistic column and metadata.

CSV/XLSX limits are 25 MB, 50,000 data rows, 128 columns, 1 million cells and 2,000 characters per cell. The reader runs in a worker with a 15-second timeout. XLSX archives are checked against a 150 MB expanded-data limit, and one worksheet is imported at a time. XLSX uses displayed cell text, including formatted zero padding; zeros already removed from an identifier cannot be reconstructed. Formulas are not calculated: recalculate and save in Excel first if cached results may be stale. CSV parsing rejects duplicate/blank headers, inconsistent row widths and unfinished quotes. Generated issue metadata cannot be replaced by identically named input columns.

### Categories and bulk tools

Choose **Appearance → Map colors → Categories**. Rename/recolor the active group, choose solid, diagonal stripes, dots or crosshatch, and reorder groups. Enable **Paint places with active category**, or choose Paint, Erase or Pick category in **Map tool**. With painting off, select a place and use **Assign category / Remove assignment** for keyboard editing. Escape returns to Inspect. Dragging pans in ordinary paint/inspect modes; rectangle/lasso modes use the drag to select.

Select places by clicking, drawing a rectangle/lasso, choosing a parent area, or searching the bulk list. Rectangle/lasso selection uses each feature's bounds center; the searchable list reaches places that are awkward to select on the map. The list displays up to 100 matches, while **Select filtered places** includes every matching place. Apply a category to the selection or hide/isolate it. Hidden places retain their statistics and category assignments and remain available in the list for restoration. **Show all places** clears visibility restrictions. Visibility is saved; the temporary selection and active editing tool are not.

The category legend includes used groups in the visible area and an optional **Unassigned** entry. Category labels show group names; tooltips keep categories and actual statistics distinct. Switching back to **Statistics** preserves both datasets. Group styling, assignments and mode survive JSON, local recovery and Undo/Redo. Painting starts off after loading, recovery or history navigation. Deleting a group unassigns its places; Undo restores it. Projects support up to 32 categories, including groups added by an import or merge.

PSGC means **Philippine Standard Geographic Code**: it identifies a place, not its population. **Data → Metric details and local recovery** stores a unit, period, source and decimal preference; these labels do not convert numbers. Automatic formatting preserves small nonzero rates. Equal ranges, quantiles, natural breaks (Jenks), continuous color, highlight and custom breaks are supported. Custom display labels do not change thresholds. Individual class styling supports up to 32 groups; ordinary visible labels are capped at 200 with overlap avoidance. Callouts prioritize small places and display at most 24, often fewer when space is limited. The inset uses the selected place's loaded geometry and respects hidden/isolation settings.

### Export areas

Custom image dimensions range from 640 to 5,000 pixels per side. PNG/SVG support transparent backgrounds; JPEG is flattened onto the chosen background. Native Print/Save as PDF depends on the browser's print settings; it is not a separate PDF download service.

**Batch export areas** packages the current map level for selected regions, provinces/independent cities, or cities/municipalities into one ZIP, using the selected PNG/JPEG/SVG format. Each map is fitted separately, so scales and classification ranges may differ. Hidden/isolation settings apply; a selection that leaves an area empty fails with an explanation. Batches allow at most 100 areas and 128 MB of accumulated map data. A source/area manifest accompanies the maps. Cancel or failure restores the working map; cancelling does not download a partial ZIP.

## Projects, recovery and privacy

Applied work and drafts can be recovered from one IndexedDB copy in this browser origin. On reload, choose Restore map or Discard recovery. Recovery is separate from a project-file download; storage failures are shown. Clear the copy under Metric details and local recovery. New edits create a new copy. Undo/Redo history is bounded to 30 steps/16 MB, retaining one larger current state when necessary.

Drop one CSV/XLSX file onto the workspace to begin import review, or a JSON project to use the guarded Open flow. **Merge** reviews a JSON candidate before changing the current map. Choose categories only or compatible statistics plus categories, and explicitly choose which project wins conflicts. Combined groups must fit the 32-category limit. Statistics need compatible column names, metric name, unit, periods, source and comparison settings, with resolved, unique identifiers. Category IDs are remapped safely; the current layout, camera and visibility remain in place. Undo restores the previous project after an applied merge.

CSV/XLSX statistics and project data are processed in the browser; the editor does not upload them to an application service. The XLSX parser is self-hosted and loaded only by its worker. A hosted visit still requests static app/boundary assets, and first use is not an offline installation. Saving JSON or exporting a map writes a download to your device. Avoid sharing files or screenshots containing private data in public issues.

## Boundary source and coverage

| Property | Current package |
|---|---|
| Curated release | [`v2026.4.13.0`](https://github.com/bendlikeabamboo/barangay-boundaries-repository/releases/tag/v2026.4.13.0) |
| Administrative snapshot | PSGC 2023-10-24; NAMRIA 2023-11-06 |
| Admin geometry | 17 regions, 82 provinces and 1,635 city/municipal records |
| Barangay geometry | 42,026 records representing 41,803 distinct PSGC codes |
| Original detail | 1,633 gzip city chunks; province descriptors reuse city chunks |
| Original source | [Pinned community mirror of the 2023 NAMRIA/OCHA shapefile](https://github.com/altcoder/philippines-psgc-shapefiles/tree/a44a73091f19e4950dbdc0d7cb77a5e17b101a0a/data/2023/BgySubMuns) |

Overview geometry retains the upstream 0.005° simplification. The native ADM4 reader preserves original vertices, islands and holes for detailed views; it does not buffer gaps or invent missing polygons. Large maps batch same-color geometry, cull outside a buffered view and use indexed hit testing. Focused province/city maps use original detail; close national/regional views request it within bounded budgets. The footer distinguishes overview, loading, detailed, partial and fallback states.

The source reports missing polygons, repeated PSGC assignments and approximate matches. Polygon count is not a count of unique current administrative units. Independent-city geographic province nesting does not imply administrative subordination. A saved-source mismatch is disclosed when opening a project. Review the generated `data/generated/boundary_coverage_report.json` and source metadata before making accuracy claims.

**Boundary details → Compare with a newer official PSGC reference** shows the bundled reference status and links to PSA. The verified [official release page](https://psa.gov.ph/classification/psgc) announces Q3 2026, as of 30 September 2026. The recorded download attempts on 26 October returned HTTP 403, and an ordinary browser visit remained at security verification. No current workbook rows, counts or crosswalks were fabricated. The map still uses the 2023 geometry above.

The reusable [reference tool](tools/geography-reference.mjs) can later ingest the official workbook with an explicit SHA256 pin, validate a complete hierarchy, and atomically produce a compact reference plus exact-code reconciliation CSV/notes. It reports name/level/encoded-parent discrepancies, missing geometry and identifiers absent from the reference; it never infers a name-based crosswalk or replaces geometry. Failed or changed-source builds preserve existing outputs. See [reference instructions and source status](data/reference/README.md).

## Development and verification

```powershell
npm test
npm run boundaries:check
```

`npm test` runs local fixtures and regressions for imports/projects, exact matching, XLSX reading, comparison edge cases, merges, bulk editing/visibility, patterns/layout, exports/batch cancellation, classification, recovery, reference reconciliation, navigation, geometry, loading races, binary readers, staged publication and server requests. It does not certify real-device accessibility, every browser, long-session memory behavior or current legal geography.

`boundaries:check` is **read-only** and requires the complete built package. It verifies indexed coarse/detail files, hashes, membership, provenance and original detailed geometry. `boundaries:full` builds the pinned complete package and then checks it. `npm run check` is the shorter syntax/import/fixture pass.

For custom PSGC/GeoJSON reconciliation, keep outputs separate from the app's pinned package:

```powershell
node tools/data-pipeline.mjs --psgc data/raw/custom_psgc.csv --boundaries data/raw/custom_boundaries.geojson --out exports/custom/generated --report exports/custom/reconciliation.md --metadata exports/custom/source_metadata.json
```

This general importer produces reconciliation outputs; it does not rebuild the pinned barangay index/detail package. See [tools/README.md](tools/README.md) for commands, schemas, budgets and source caveats.

## Repository layout

- `index.html`, `styles.css`, `src/`: static editor, map/data logic, exports and project recovery.
- `tools/`: pinned boundary builders, native SHP/DBF reader, validators, fault tests and local checks.
- `data/raw/`, `data/generated/`: ignored local source/build files; their READMEs describe the package.
- `data/reference/`: newer official-source status and instructions; verified hierarchy/reconciliation outputs only when a pinned workbook can be ingested.
- `sample-data/`: illustrative CSVs and deliberate matching-error examples.
- `assets/fonts/`: self-hosted fonts and their license notices.
- `assets/vendor/`: pinned SheetJS CE 0.20.3 mini, Apache-2.0 license and source/hash record.
- `docs/images/`: public-safe showcase screenshots using illustrative statistics.
- `.github/workflows/pages.yml`: tests, complete pinned build and GitHub Pages deployment on `master`.

## Next work

- Retrieve and validate the newer official workbook when PSA access permits, then review its reconciliation against historical geometry.
- Broader keyboard/screen-reader, real-touch, Firefox/Safari and export-image verification.
- Measured vertex/memory budgets and worker/tile rendering only where profiling justifies them.
- Reusable publication layout templates beyond the implemented manual layout, inset and callout controls.

[MAP_MAKER_PLAN.md](MAP_MAKER_PLAN.md) separates implemented behavior from longer-term proposals. Contributions should preserve source records, local-first handling and explicit coverage limitations. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License and attribution

App code: **MIT**, see [LICENSE](LICENSE). SheetJS Community Edition 0.20.3 mini is vendored under [Apache-2.0](assets/vendor/SheetJS-LICENSE.txt), with its pinned upstream URL and SHA256 in [sheetjs-source.json](assets/vendor/sheetjs-source.json). Boundary data retains PSA/NAMRIA attribution and source terms; an upstream repository's MIT code license is not a blanket license for its data. The newer PSA reference has its own CC BY 4.0 attribution/status, separate from historical geometry. Font notices are in [assets/fonts/README.md](assets/fonts/README.md). Check source terms and reconciliation evidence before redistributing a derived dataset.
