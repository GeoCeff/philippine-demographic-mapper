# MapMaker PH

Make Philippine barangay, city, and province maps from your own numbers or the built-in 2024 census: shaded maps, bubbles, or places you color by hand. Runs in your browser without an account, and your data stays on your device.

[Open MapMaker PH](https://mapmakerph.pages.dev/) · [GitHub Pages mirror](https://geoceff.github.io/philippine-demographic-mapper/) · [Data tools](tools/README.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

![Philippine Map Maker showing 2024 population density by province](docs/images/editor-desktop.png)

*Places follow the Philippine Statistics Authority (PSA) list of 30 September 2026. Borders are approximate and are not legal boundaries.*

## What you can do

| Task | Tools |
|---|---|
| Design a page | A page editor with 15 kinds of items: text, 16 shapes, 33 icons, arrows, pictures, big numbers, top places, fact boxes, percentage rings, picture and column charts, callouts, small maps, scale bars and north arrows. Gradients, outlines, shadows, cropping and opacity; select several, line up, group, lock, layers and keyboard shortcuts |
| Start from a preset | 10 page layouts, 14 map styles, 12 color themes, 9 page sizes and your own saved designs |
| Style the map | Page gradients, patterns, pictures and frames; coast outline, glow or ripples; dashed borders; latitude and longitude lines; title, label and legend styling; 12 fonts; 3D view |
| Add more to a map | PSA 2020 population, population change and 2018–2023 poverty; a second statistic as circles; points from a CSV with coordinates |
| Explore places | Region, province/independent city, city/municipality and barangay layers; national or focused scopes; place/code search (accents, spaces and exact city aliases) and child-map navigation |
| Start quickly | Built-in 2024 census population and density at every level; rates per 1,000 people or per square kilometer from your own totals |
| Add and review data | CSV/XLSX import by code or name; All/Ready/Excluded review filters and formula-like text protection in review reports; older codes and lost leading zeros corrected for review; similar names offered for confirmation; city or barangay counts added up to a larger level; duplicate review, categorical overlays, editable linked tables and explicit period comparisons |
| Edit groups of places | Paint, erase, pick a category, multi-select, rectangle/lasso selection and parent/filter selection; assign categories, hide/isolate and restore places |
| Design the map | Shaded places or bubbles, one-click report/slides/print styles, classification including natural breaks, up to 32 named categories with solid/patterned fills, border presets, labels and editable legends with 1–4 columns |
| Arrange the output | Drag title, subtitle, source and legend; use keyboard nudges, numeric positions or presets; add small-place callouts and an enlarged inset such as Metro Manila |
| Keep working | Named maps saved in this browser, JSON project files, reviewed project merging, drag/drop, camera/metric settings, local recovery, unfinished drafts, New and bounded Undo/Redo |
| Export | PNG (supports transparency), JPEG (solid background), SVG, a single offline interactive HTML page (not batch), native Print/Save as PDF, custom dimensions/page preview and cancellable area ZIP batches with a source manifest |
| Set up the editor | Studio, Guided or Atlas layout, light/dark/system themes, accent colors, text size, animations, focus map, one mobile tools sheet, mouse/wheel or touch/pinch navigation |
| Add a background | Satellite, terrain, light terrain, topography, gray relief, ocean floor or city lights; nine water styles |
| Combine areas | Any mix of regions, provinces and cities in one map, with Luzon, Visayas, Mindanao and Greater Manila ready to pick |

The interface uses self-hosted Geist fonts. Map colors remain independent of the interface theme. Navigating to a task dismisses the opening help, and keyboard flow includes visible focus and reduced-motion support; full assistive-technology and cross-browser verification remains ongoing.

<details>
<summary>On a phone</summary>

<img src="docs/images/editor-mobile-focus.png" width="390" alt="The map maker on a phone, showing 2024 population density">

</details>

## Run locally

Use **Node.js 24**, the runtime tested in CI. The app itself has no packages to install; `npm ci` installs the one tool that builds the map files. XLSX reading uses the pinned, self-hosted SheetJS browser bundle already included in `assets/vendor/`.

```powershell
git clone https://github.com/GeoCeff/philippine-demographic-mapper.git
cd philippine-demographic-mapper
npm ci
npm run places:build
npm run serve
```

Open [http://127.0.0.1:4173/](http://127.0.0.1:4173/). Use the server rather than opening `index.html` through `file://` so the browser can fetch the map files.

The first build downloads about 200 MB of pinned sources, writes about 90 MB of map files and needs roughly 6 GB of free memory. Downloads are checked against recorded hashes and reused. Map files are ignored by Git; GitHub Pages builds its own copy.

## Make a map

1. **Places:** choose an Area and Map level. Search by name or PSGC code (ignores accents and extra spaces, and supports exact city aliases); ambiguous names prompt for a specific PSGC code. The province layer includes independent cities so their areas are represented.
2. **Data:** download a template or import CSV/XLSX. Choose the worksheet, matching method, columns and import mode. Review matches, exclusions and statistics before **Apply reviewed import**. The existing map stays intact until Apply. **2024 density** fills the map without a file.
3. **Edit:** click a place, or focus a boundary and press Enter. Apply a value/custom label; a blank value explicitly clears the statistic, and zero remains valid. Manual values take precedence in ordinary Statistics mode. The linked Data table supports searchable, paged edits and map selection.
4. **Style:** choose colors, classification, labels and border styles. Copy the current palette's readable hex swatch strip, or paste validated 6-digit hex colors (2–32, or 1 in highlight mode) and click **Apply palette** to reuse statistical palettes across maps. Use **Select, hide or isolate places** for bulk edits and visibility. The tool picker above the map switches between inspecting, painting and selecting. Customize the legend, callouts or inset, then use **Map text and layout** for the title, subtitle and source. **Arrange map** moves layout elements; arrow keys nudge, Shift moves farther and Escape finishes.
5. **Export:** the map switches to the shape of your page; frame it using pan/zoom, then download PNG (supports transparency), JPEG (solid background), SVG, or a single offline interactive HTML page (not batch ZIP). Print opens the browser's native dialog to Save as PDF; save a JSON project file instead if you want to keep editing later. Editor selection outlines and layout handles are removed from output.
6. **Save:** download an editable JSON project. Open restores its data, appearance and camera. Apply unfinished fields before saving a file; local recovery separately retains drafts.

Example CSV — these numbers are illustrative:

```csv
psgc_code,name,value_2020,value_2025,category,label
0702200000,Cebu,1250,1350,Study area,Example only
1381300000,Quezon City,3200,3360,Priority area,Example only
```

### Import, review and compare

Codes match PSA's current list. Codes changed since 2023, such as those of Negros, Siquijor and Sulu, are updated, and a nine-digit code gets its lost leading zero back; the review marks both. Names ignore accents, punctuation and "City of". Similar names are offered but never applied until you confirm them, and a parent column narrows repeated names. Merged or split places, and the four barangays without a published shape, are explained in the review.

If a file has smaller places than the map, choose **Add them up** to total city or barangay counts. Use this for counts only, never for rates or percentages. Rows that could not be added are counted in the review.

**Show as** turns totals into rates using 2024 census population, or the area of the map's own shapes. Places without that information stay blank.

Duplicate matched places are excluded by default. Explicitly choose the first or last row if appropriate. Nonblank nonnumeric entries in the chosen statistic column are excluded; blank cells remain missing and numeric zero is valid. Filter the review table using All rows, Ready rows, or Excluded rows, review the complete matching CSV, and acknowledge exclusions before applying the remaining rows. Exported review reports neutralize formula-like text without altering your original imported data. Original accepted columns are retained alongside resolved place codes. Choose **Category overlay · keep statistics** and the category-name column to assign groups without replacing numeric rows, comparison settings or manual statistics; blank categories leave existing assignments unchanged.

Under **Compare two reference periods**, choose two columns and name both periods. Use columns with the same metric, unit, geographic coverage and observation basis. Absolute change is current minus baseline. Percentage change is `(current − baseline) / baseline × 100`; zero or negative baselines, missing/non-numeric values and nonfinite results remain missing. A zero current value with a positive baseline is a valid −100% change. Custom labels and manual statistics are retained, but manual numeric overrides are ignored while comparison is active. Edit baseline/current cells in the table; turning comparison off restores the original statistic column and metadata.

CSV/XLSX limits are 25 MB, 50,000 data rows, 128 columns, 1 million cells and 2,000 characters per cell. The reader runs in a worker with a 15-second timeout. XLSX archives are checked against a 150 MB expanded-data limit, and one worksheet is imported at a time. XLSX uses displayed cell text, including formatted zero padding. Formulas are not calculated: recalculate and save in Excel first if cached results may be stale. CSV parsing rejects duplicate/blank headers, inconsistent row widths and unfinished quotes. Generated issue metadata cannot be replaced by identically named input columns.

### Categories and bulk tools

Choose **Appearance → Map colors → Categories**. Rename/recolor the active group, choose solid, diagonal stripes, dots or crosshatch, and reorder groups. Choose Paint, Erase or Pick category in the tool picker above the map. With painting off, select a place and use **Assign category / Remove assignment** for keyboard editing. Escape returns to Inspect. Dragging pans in ordinary paint/inspect modes; rectangle/lasso modes use the drag to select.

Select places by clicking, drawing a rectangle/lasso, choosing a parent area, or searching the bulk list. Rectangle/lasso selection uses each feature's bounds center; the searchable list reaches places that are awkward to select on the map. The list displays up to 100 matches, while **Select filtered places** includes every matching place. Apply a category to the selection or hide/isolate it. Hidden places retain their statistics and category assignments and remain available in the list for restoration. **Show all places** clears visibility restrictions. Visibility is saved; the temporary selection and active editing tool are not.

The category legend includes used groups in the visible area and an optional **Unassigned** entry. Category labels show group names; tooltips keep categories and actual statistics distinct. Switching back to **Statistics** preserves both datasets. Group styling, assignments and mode survive JSON, local recovery and Undo/Redo. Painting starts off after loading, recovery or history navigation. Deleting a group unassigns its places; Undo restores it. Projects support up to 32 categories, including groups added by an import or merge.

PSGC means **Philippine Standard Geographic Code**: it identifies a place, not its population. **Data → Metric details and local recovery** stores a unit, period, source and decimal preference; these labels do not convert numbers. Automatic formatting preserves small nonzero rates. Equal ranges, quantiles, natural breaks (Jenks), continuous color, highlight and custom breaks are supported. Custom display labels do not change thresholds. Individual class styling supports up to 32 groups; ordinary visible labels are capped at 200 with overlap avoidance. Callouts prioritize small places and display at most 24, often fewer when space is limited. The inset uses the selected place's loaded geometry and respects hidden/isolation settings.

### Export areas

Custom image dimensions range from 640 to 5,000 pixels per side. PNG and SVG support transparent backgrounds; JPEG uses a solid chosen background. The interactive HTML export produces one offline page and is not included in batch ZIP exports. Native Print/Save as PDF relies on your browser's print dialog rather than a separate PDF file service; save a JSON project file when you need an editable copy. Downloaded SVG files (single and batch) carry a title and a short description taken from the drawn title, subtitle, legend and source note; design text boxes and place labels are not summarized.

**Batch export areas** packages the current map level for selected regions, provinces/independent cities, or cities/municipalities into one ZIP, using the selected PNG/JPEG/SVG format. Each map is fitted separately, so scales and classification ranges may differ. Hidden/isolation settings apply; a selection that leaves an area empty fails with an explanation. Batches allow at most 100 areas and 128 MB of accumulated map data. A source/area manifest accompanies the maps. Cancel or failure restores the working map; cancelling does not download a partial ZIP.

## Projects, recovery and privacy

**File → My maps** keeps named copies in this browser. Search them by name and sort by newest, oldest or name. Each card shows the map's area, level, type, data and last saved time. Edit a name in place, **Duplicate** a map into a separate copy, or **Download JSON** straight from its card; neither changes the map you have open. **Open** asks before replacing your work, and **Delete** needs a second confirmation. Clearing browser data deletes these copies, so download anything you need to keep.

Applied work and drafts can be recovered from one IndexedDB copy in this browser origin. On reload, choose Restore map or Discard recovery. Recovery is separate from a project-file download; storage failures are shown. Clear the copy under Metric details and local recovery. New edits create a new copy. Undo/Redo history is bounded to 30 steps/16 MB, retaining one larger current state when necessary.

Drop one CSV/XLSX file onto the workspace to begin import review, or a JSON project to use the guarded Open flow. **Merge** reviews a JSON candidate before changing the current map. Choose categories only or compatible statistics plus categories, and explicitly choose which project wins conflicts. Combined groups must fit the 32-category limit. Statistics need compatible column names, metric name, unit, periods, source and comparison settings, with resolved, unique identifiers. Category IDs are remapped safely; the current layout, camera and visibility remain in place. Undo restores the previous project after an applied merge.

CSV/XLSX statistics and project data are processed in the browser; the editor does not upload them to an application service. Choosing a background map downloads a picture from EOX (`tiles.maps.eox.at`) or NASA (`gibs.earthdata.nasa.gov`). They can see your internet address and the area you view, but not your numbers; with no background chosen, nothing is requested from them. The XLSX parser is self-hosted and loaded only by its worker. The service worker precaches the core app, region/province/city data, import worker, CSV parser, and self-hosted XLSX parser so they can work offline after a successful cache; barangay shapes stay online-only. Verified in Brave on an isolated loopback origin: the actual cache installed, the local server was stopped, and a two-row synthetic XLSX opened and matched both provinces without server access. Other browsers and production hosting have not been independently verified. Saving JSON or exporting a map writes a download to your device. Avoid sharing files or screenshots containing private data in public issues.

## Where the map comes from

| | |
|---|---|
| Place list | PSA Philippine Standard Geographic Code (PSGC), 30 September 2026 |
| Population | PSA 2024 Census of Population |
| Shapes | NAMRIA/PSA, November 2023, distributed by OCHA |
| Later changes | Applied by the independent project [`philippines-psgc-shapefiles`](https://github.com/faeldon/philippines-psgc-shapefiles), pinned to release `v1.0.1` |
| Coverage | 18 regions, 82 provinces, 1,642 cities and municipalities, 42,006 of 42,010 barangays |

Known limits:

- Shapes are unofficial for current use and are not legal boundaries. Some gaps, such as the one in central Mindoro, are in the source.
- Four new barangays have no published shape: Juan-Loreto Tamayo (Tupi), and Angoyao, Sultan Corobong and Sultan Panoroganan (Marawi).
- Population adds up to 112,727,776, which is 1,708 below PSA's announced national total.
- The build checks PSA's counts, 1,853 recorded code changes and population totals at four levels. It stops if any of them disagrees.

Projects saved with the older 2023 places open with their codes updated and a note about anything to review. The saved file is not changed.

## Development and verification

```powershell
npm test
npm run places:check
```

`npm test` runs local fixtures and regressions for imports/projects, exact matching, XLSX reading, older codes and projects, comparison edge cases, merges, bulk editing/visibility, patterns/layout, exports/batch cancellation, classification, recovery, navigation, geometry, loading races, staged publication and server requests. It does not certify real-device accessibility, every browser, long-session memory behavior or current legal geography.

`places:check` reads the complete built package without changing it: hashes, counts, shapes, parents and population. `npm run check` is the shorter syntax/import/fixture pass.

For custom PSGC/GeoJSON reconciliation, keep outputs separate from the app's pinned package:

```powershell
node tools/data-pipeline.mjs --psgc data/raw/custom_psgc.csv --boundaries data/raw/custom_boundaries.geojson --out exports/custom/generated --report exports/custom/reconciliation.md --metadata exports/custom/source_metadata.json
```

This general importer produces reconciliation outputs; it does not rebuild the app's map files. See [tools/README.md](tools/README.md).

## Repository layout

- `index.html`, `styles.css`, `src/`: static editor, map/data logic, exports and project recovery.
- `sw.js`: offline cache for the core app, main map data, import worker, CSV parser, and self-hosted XLSX parser (barangay shapes stay online-only).
- `tools/`: map builder, package check, custom data pipeline and tests.
- `data/raw/`, `data/generated/`: ignored local source/build files; their READMEs describe the package.
- `sample-data/`: illustrative CSVs and deliberate matching-error examples.
- `assets/fonts/`: self-hosted fonts and their license notices.
- `assets/vendor/`: pinned SheetJS CE 0.20.3 mini, Apache-2.0 license and source/hash record.
- `docs/images/`: screenshots using public census data.
- `.github/workflows/pages.yml`: tests, complete pinned build and GitHub Pages deployment on `main`.

## Next work

- Try it with a few students, teachers and local government staff.
- Broader screen-reader, real-touch, Firefox and Safari checks.
- Update when PSA publishes a new quarterly list, and add the four missing shapes once they are published.

[MAP_MAKER_PLAN.md](MAP_MAKER_PLAN.md) records design decisions and longer-term options. Contributions should keep data on the user's device and keep source limits visible. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License and attribution

App code: **MIT**, see [LICENSE](LICENSE). SheetJS Community Edition 0.20.3 mini is vendored under [Apache-2.0](assets/vendor/SheetJS-LICENSE.txt), with its pinned upstream URL and SHA256 in [sheetjs-source.json](assets/vendor/sheetjs-source.json). Map data is not covered by the MIT license: boundaries are NAMRIA and PSA data distributed by OCHA on the Humanitarian Data Exchange under [CC BY-IGO](https://creativecommons.org/licenses/by/3.0/igo/), and place codes and census population are PSA data under CC BY 4.0. Both were combined and simplified here. The processing code of `philippines-psgc-shapefiles` is MIT; [mapshaper](https://github.com/mbloch/mapshaper) (MPL-2.0) is used only while building. Font notices are in [assets/fonts/README.md](assets/fonts/README.md). Check source terms before redistributing a derived dataset.
