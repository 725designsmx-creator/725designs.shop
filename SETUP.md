# 725 Designs — manual eBay sourcing and delivery estimates

## Install
1. In Supabase SQL Editor, run the complete `manual-sourcing-shipping.sql` migration. The existing purchase requests table gains a private structured shipping address. Run it before deploying the new frontend/API.
2. Replace these complete files in the GitHub repository (keep the folder paths):
   - public/index.html
   - public/ebay-inventory.js
   - api/router.js
   - api/inventory-agent.js
   - lib/ebay-browse.mjs
   - lib/delivery.mjs
3. Commit, allow Vercel to deploy, and verify production. Keep the existing eBay client ID and secret in Vercel. No other project files should be removed.

## New sourcing workflow
- Owner Dashboard > Inventory Agent > eBay new parts sourcing.
- Search anything: e.g. Vertex Suzuki LTR450 piston kit 23553B. Optional exact manufacturer/supplier number: 23553B. A number reported in the title can pass manual review even if eBay's structured MPN conflicts. Verify the actual part, brand, fitment, size and package contents. Search is restricted to new, fixed-price offers.
- Compare low and high prices within checked comparable offers. The lowest delivered source cost and highest competitor item price are preliminary suggestions, not guarantees. A limited number of results are checked; prices can change.
- Click Add to my inventory. Opens an unsaved draft in the owner inventory editor. Private source URL, source cost, part number, shipping estimate and optional comparison target are prefilled. Enter your own title, description, photo, category/fitment, quantity and price. Save as draft and publish manually only when ready. No eBay content/photo is copied to the customer-facing listing.
- Enter the delivery start/end dates quoted to ZIP 01515 in the product editor. Supplier direct is the draft default; change it when shipping via your shop.
- Customer enters their address and clicks Check delivery estimate. The order request saves the shipping address and private supplier URL snapshot; no automatic purchase/payment occurs.
- The 01515 date window is only a reference for that ZIP, not a nationwide transit-time estimate. For live supplier-direct delivery quotes to customer ZIPs, verify that your eBay API usage/supplier arrangement permits it, set the eBay supplier profile to approved resale with catalog/data permission confirmed, then set Vercel Production environment variable EBAY_CUSTOMER_ETA_ENABLED=true and redeploy. Do not mark permissions confirmed if they are not. Owner can test an estimate without publicly enabling live quotes. eBay receives only the destination ZIP for this quote. A quote must be explicitly associated with that ZIP; otherwise the customer sees delivery to be confirmed. No guaranteed date or invented estimate. Non-US destinations are manual confirmation.
- The endpoint's basic rate limit is per running instance; use a shared rate limiter before high-volume public usage.

## Verification
- Search 23553B and check that a new listing containing it in the title is reviewable even if its structured number disagrees. Check warning and original listing.
- Click Add to my inventory, verify the unsaved draft fields and enter your own listing details. Save and reopen the draft.
- Publish a test listing manually, add it to cart, enter ZIP 01515 and a complete address, check delivery; try a different ZIP. Expect a live verified supplier quote only where configured and available, otherwise a confirmation notice.
- Make a test purchase request. Confirm the owner Requests view shows the shipping address and original supplier URL. Confirm the public products API does not include source data.
- Retest existing inventory, account, OEM, supplier, model-viewer and request flows.

Local automated tests passed for the Vertex title mismatch, free search, exact MPN boundaries, original URL validation, verified ZIP delivery, expiry/address checks, mock API ownership, supplier tooling, comparison logic and prior agent/monitor tests. Inline frontend JavaScript syntax checked. Live deployment, real eBay destination-specific response, and full browser checkout still require verification in your project.
