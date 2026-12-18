# Data tools

```powershell
npm ci                  # installs mapshaper, the only build tool
npm run places:build    # downloads pinned sources and builds data/generated
npm run places:check    # reads the built files and checks them; changes nothing
npm test                # fixtures only; does not need the built map
```

## The map build

`build-places.mjs` does the following:

1. Downloads release `v1.0.1` of [`philippines-psgc-shapefiles`](https://github.com/faeldon/philippines-psgc-shapefiles) and PSA's change tables, then checks every file's SHA-256. A changed file stops the build.
2. Joins places, parents and 2024 census population. PSA counts five independent component cities inside their provinces, so they are subtracted there; otherwise a province map would count about 1.16 million people twice.
3. Stops unless it finds 18 regions, 82 provinces, 1,642 cities and municipalities and 42,010 barangays, the same census total at four levels, and every recorded code change handled by `src/place-changes.js`.
4. Simplifies shapes with shared borders, so neighbors never gap or overlap, and writes TopoJSON. The previous build is restored if publishing fails.

| File in `data/generated` | Contents |
|---|---|
| `admin.json` | Regions, provinces, cities and municipalities |
| `barangays/national.json`, `barangays/region/<code>.json` | Barangays for wide views |
| `barangays/detail/city/<code>.json.gz` | Full-detail barangays for one city; provinces reuse these |
| `barangays/index.json` | Paths, sizes, hashes, missing shapes and approximate shapes |

`data/source_metadata.json` records the sources, hashes and counts.

## Moving to a newer PSA list

Update the release, hashes, quarter files and counts at the top of `build-places.mjs`, then add code changes to `src/place-changes.js`. The build names any change that is not handled. Change `PLACE_LIST_DATE`, and only then raise the project file version if saved codes need updating again.

## Custom data

`data-pipeline.mjs` compares your own PSGC table with your own GeoJSON and writes normalized boundaries, a lookup and a report. Use separate output paths, as shown in [data/raw/README.md](../data/raw/README.md); it does not build the app's map files. `npm run data:build` runs it on the small fixtures.
