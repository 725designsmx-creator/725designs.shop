# 725 Designs — vehicle dropdowns and automatic catalog refresh

## Install the dropdown update
Replace `public/index.html` and add `public/vehicle-catalog.json` in your existing GitHub repository. Commit both together. Keep your existing API, Supabase garage migration, model viewer, logo and other files. No new SQL or API keys are needed.

## Enable automatic updates
Add the following files at these exact repository paths:
- `scripts/refresh_vehicle_catalog.py`
- `catalog/supplemental-models.json`
- `.github/workflows/refresh-vehicle-catalog.yml`

On GitHub, open Actions, enable workflows if asked, choose Refresh vehicle catalog, and click Run workflow. Settings > Actions > General must allow the workflow to write repository contents (branch protection may require an appropriate authorized process). The workflow checks the public EPA data listing weekly, downloads the latest off-road certification workbook, rebuilds the JSON catalog and commits only if data changed. GitHub schedules run on the default branch. The existing catalog is retained if source retrieval or validation fails; a failed Action should be reviewed, not ignored.

Vercel's Git integration should deploy the changed catalog. If a bot-authored commit does not trigger Vercel, create a production deploy hook in Vercel Settings > Git > Deploy Hooks for your main/default branch, then save the hook URL as a private GitHub Actions repository secret named `VERCEL_DEPLOY_HOOK`. Never put the hook URL in source code. The workflow calls that hook only when data changes. No paid data subscription is required.

## Test
Choose ATV / Quad > 2007 > Suzuki > LT-R450. Choose 1988 > Yamaha > Banshee 350 (YFZ350), or 1988 > Suzuki > LT250R. Choose Dirt bike > 2018 > Honda > CRF450R. Select Other / Enter manually if a make or model is missing. Your existing saved vehicles remain intact.

## Coverage and provenance
The initial catalog combines the supplied modern EPA off-road workbook (2006 onward), explicitly classified off-road/ATV entries from the supplied legacy archive, and a sourced supplemental list for older/competition models (see catalog/supplemental-models.json). There are 30,085 distinct type/year/make/model combinations, with selected ATV entries from 1984 to 2027 and dirt bike entries from 1974 to 2027. Earlier parts of the supplied EPA archive are highway motorcycle reports and intentionally were not relabeled as dirt bikes. Mixed ATV/UTV certification families are excluded to avoid presenting side-by-sides as quads. EPA certification listings do not guarantee retail model availability, and older/race-model coverage is incomplete. Recurring EPA refreshes add newly certified machines when EPA publishes its updates; new competition-only models absent from EPA require an additional authorized OEM/provider feed or a sourced supplemental entry. Models, model codes and manufacturer names not recognized by the lookup are always accepted through manual entry. Make/model data is separate from confirmed part fitment data, and there is no OEM parts catalog integration in this update.

To add a verified manually researched older or competition model without changing code, append a record to `catalog/supplemental-models.json` with `type`, `make`, `model`, inclusive `first` and `last` model years, and `source` URL, then Run workflow. Don't use speculative future model years.

Dataset source: https://www.epa.gov/compliance-and-fuel-economy-data/annual-certification-data-vehicles-engines-and-equipment

Validation: generated catalog verified deterministically; simulated dropdown type/year/make behavior, historical models, no catalog fallback, and common aliases passed. JavaScript syntax checked. The actual GitHub Actions download, Vercel deployment and browser rendering require testing on your repository. The local catalog was generated directly from the supplied files; no live refresh was executed here.
