# Map maker plan

How the app works today is in [README.md](README.md); changes are in [CHANGELOG.md](CHANGELOG.md). This file keeps the decisions and the options that are still open.

## Who it is for

Students, teachers and local government staff who need a clear Philippine map from a spreadsheet, without map software. [MapChart](https://www.mapchart.net/world.html) is the comparison for quick manual maps.

## Decisions

- **Runs in the browser.** No account, upload or server. The app stays plain HTML, CSS and JavaScript.
- **One pinned map source.** PSA's September 2026 place list on 2023 NAMRIA/PSA shapes, from an independent project that records its changes. It is labeled approximate everywhere.
- **Nothing is matched silently.** Similar names wait for confirmation, corrected codes are marked, and missing values never become zero.
- **Totals and rates are different.** Totals start as bubbles and rates as shading. The app warns when shaded numbers look like totals.
- **Old projects keep opening.** Codes are updated in memory, and the saved file is untouched.
- **Full barangay maps are for overview and export.** City and province views load full detail.

## Open

- Testing with a few real users.
- Screen readers, real touch devices, Firefox and Safari.
- The next PSA list, and shapes for the four newest barangays.
- Rankings, summary cards or more page styles, if users ask for them.

## Only if measurements call for it

- Map tiles with MapLibre, if full barangay maps become too slow. The nationwide barangay map currently opens in about a second on a desktop.
- A desktop app.

## Not planned

World, historical or fantasy maps, and accounts or shared editing.
