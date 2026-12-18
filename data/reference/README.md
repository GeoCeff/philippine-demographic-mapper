# Newer PSGC reference and historical geometry

The official PSA page announces the Third Quarter 2026 PSGC release, published 12 October 2026 and describing the hierarchy as of 30 September 2026:

- [PSA release and publication download](https://psa.gov.ph/classification/psgc)
- [Official workbook](https://psa.gov.ph/system/files/scd/PSGC-3Q-2026-Publication-Datafile.xlsx)
- [PSA terms](https://psa.gov.ph/terms-of-use): CC BY 4.0 unless otherwise stated.

The workbook returned HTTP 403 during direct downloads on 26 October 2026. An ordinary browser visit remained at the site's security verification page. No bypass was attempted. `status.json` records this blocker and has no workbook checksum or ingested record counts. There are no fabricated current hierarchy rows, inferred aliases or updated geometry in this folder.

## Build when the official workbook is available

The download command uses the fixed official URL, refuses HTML/error responses and different bytes at an existing filename, and prints the workbook's SHA256:

```powershell
node tools/geography-reference.mjs --download work/PSGC-3Q-2026.xlsx
```

Alternatively, download the file normally from PSA. Verify the file came from the linked publication before pinning its bytes. A local checksum detects changed files; it does not independently authenticate a publisher.

```powershell
Get-FileHash work/PSGC-3Q-2026.xlsx -Algorithm SHA256
node tools/geography-reference.mjs --input work/PSGC-3Q-2026.xlsx --sha256 THE_64_CHARACTER_SHA256
```

Use `--sheet "Worksheet name"` if the full geography worksheet is not automatically selected. Optional `--lookup` and `--out` select a historical geometry lookup and a reference output folder. Unsupported layouts, missing encoded parents, duplicate identifiers, incomplete hierarchies, parser/resource limits and checksum failures stop publication. Fix or explicitly inspect the source; do not substitute guessed rows. Tests use isolated, explicitly labeled synthetic fixtures and never publish them as an official ready reference.

Successful builds atomically write deterministic `status.json`, compact `snapshot.json`, a complete `reconciliation.csv`, and `reconciliation.md`, with source URL, date, license attribution and source/lookup hashes. Existing reference outputs survive a failed build. The command does not change boundary files or active/saved projects.

The reconciliation reports exact identifiers, name/level/encoded-parent discrepancies, current identifiers missing historical geometry, historical identifiers absent from the reference, and source-only identifiers. Similar names are never matched automatically. An identical code does not certify that its polygon is current. Parent comparisons describe code/geographic associations; they do not establish political subordination for independent cities. A name difference is a review item, not automatically a legal rename.
