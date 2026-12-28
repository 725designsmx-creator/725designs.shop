# 725 Designs OEM parts catalog
## Install
1. Open Supabase → SQL Editor → New query. Run the entire `oem-catalog.sql` script. It creates a separate table and does not modify existing products, projects or garage records.
2. In the existing GitHub repository, replace `public/index.html` and `api/router.js` with the included versions. Commit both together. Keep your existing `public/725-logo.webp`, `public/models.js`, `public/vehicle-catalog.json` and the catalog update workflow. Leave the existing API files and storage intact.
3. Wait for the Vercel production deployment. Choose OEM parts from the storefront. Use the year/make/model dropdowns or your saved garage vehicle.
4. Sign in as the owner and open Owner dashboard → OEM catalog to import approved data.

## Important: catalog content and supplier accounts
This release implements a native graphical catalog viewer, vehicle lookup, owner-managed publishing and supplier links. No licensed OEM diagrams, real OEM part numbers, inventory, prices, provider credentials or live provider integration are bundled. Initially the public view will show a helpful no-assemblies message and ordinary links to MotoSport and Partzilla. Their pages require the customer to choose the vehicle there. These are not tracked links until you obtain and publish approved affiliate links.

- ARI DataSmart (licensed catalog data feed): https://arinet.com/powersports/ecatalogs/datasmart/
- ARI PartStream (hosted illustrated lookup for custom websites): https://arinet.com/powersports/ecatalogs/partstream/
- MotoSport Affiliate program: https://www.motosport.com/about/affiliate
- MotoSport B2B program: https://www.motosport.com/about/b2b-program
- Partzilla affiliate program: https://www.avantlink.com/programs/41877/

A provider account, written publication rights/contract, actual data format and API documentation are needed before building a direct automatic data synchronization connector. Affiliate approval is separate from permission to publish diagrams and fiche data. Do not copy or hotlink third-party diagrams without authorization. The existing vehicle list will continue to refresh independently; it does not automatically generate OEM part numbers or diagrams.

## Importing data
Use a licensed feed or your own authorized data. The included catalog-template.json is a blank schema example, not a real parts fiche. It will not publish until the required fields are filled with genuine data.
- Each import has an `assemblies` array; up to 20 assemblies per batch, 2.5 MB maximum, 250 part rows per assembly.
- Type must be "ATV" or "Dirt bike"; year must be within the existing vehicle selector's supported range.
- Use the exact make/model/trim shown in existing My Garage. Letters are matched case-insensitively, ignoring punctuation; distinguish variants explicitly by model text.
- Key is a stable lowercase identifier with letters, numbers, underscores or hyphens. Publishing the same normalized vehicle and key updates that assembly. Changing the vehicle/key creates a new assembly; remove the old record if it should no longer be public.
- Use a real assembly name, source/provider name and an authorized diagram URL. Use an HTTPS link or upload a licensed image to public/oem-diagrams/ in GitHub and reference e.g. /oem-diagrams/your-image.png.
- For every part, use the exact diagram reference, OEM number, description and quantity (null if unknown).
- Optional x and y are percentage coordinates (0 through 100) measured from the left/top of the exact displayed diagram; both must be present or both null. Clicking a numbered marker selects its part row. If no coordinates are provided, the diagram and part list still display.
- Optional supplier/supplier_url must be provided together. Use a real authorized direct product or affiliate link; set affiliate true only for a tracked approved link. These are external checkout links, not 725 Designs cart purchases; the site does not process supplier payments.
- Confirm that you hold publication rights, then publish. The owner can search the most recent 500 records, open Edit JSON, publish changes under the same vehicle and key, and remove assemblies.
- The public viewer lists up to 500 assemblies for the selected vehicle and searches part numbers within the selected assembly. Listings do not assert current stock or price.

## Verification
After deploying, verify the no-data screen and external links, then import one real authorized assembly to test diagram loading, zoom, markers, copy part number, supplier links and reload persistence. The API publishes data only through the existing verified owner login. Non-owners can read published assemblies but cannot import or delete them. No API tokens are stored in public data.
