# Raw Data Inputs

Downloaded sources and optional custom inputs live here. Contents are ignored by Git except this guide.

`npm run places:build` stores its pinned downloads in `data/raw/places-2026` and checks their hashes on every run. See [tools/README.md](../../tools/README.md).

`npm run data:build` separately exercises small fixtures under `tools/fixtures` and does not replace the real boundary package. For custom reconciliation, use isolated output, report and metadata paths:

```powershell
node tools/data-pipeline.mjs --psgc data/raw/custom_psgc.csv --boundaries data/raw/custom_boundaries.geojson --out data/generated/custom-review --report data/generated/custom-review/reconciliation.md --metadata data/generated/custom-review/source_metadata.json
```

The general importer produces normalized admin boundaries, a lookup, report and custom metadata. It does not rebuild the app's map files. Do not target the active `data/generated` root or `data/source_metadata.json` with this command. Review custom outputs before a separate integration change.

## Expected Inputs

- PSGC: CSV or JSON records with PSGC code, name, level, and optional parent codes.
- Boundaries: GeoJSON FeatureCollection with polygon or multipolygon geometries.

The pipeline normalizes common PSA and HDX/OCHA-style field names into:

- `psgc_code`
- `name`
- `level`
- `region_code`
- `province_code`
- `city_municipality_code`
- `barangay_code`
- `source_version`

The general importer accepts GeoJSON, so arbitrary shapefiles require separate conversion.

Do not commit private imports, credentials or exports here or elsewhere in the public repository. Share only sanitized fixtures when reporting a problem.
