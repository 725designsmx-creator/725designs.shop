# 725 Designs — eBay new-parts live preview

This additive update connects your existing Vercel eBay production credentials to the Inventory agent. It is intentionally read-only for eBay: the new tab searches eBay Browse, checks up to eight item details, and runs existing manufacturer, part-category and markup rules. It does not save eBay results, copy seller photographs or descriptions, create products, place orders, alter prices, or schedule searches. Existing manual authorized non-eBay feeds are unchanged.

## Install
Prerequisite: the inventory-monitor and supplier-management updates are already installed (including their SQL migrations). The previous eBay notification webhook continues unchanged.

1. In GitHub, replace **api/inventory-agent.js** and **lib/supplier-rules.mjs**.
2. Add **lib/ebay-browse.mjs** and **public/ebay-inventory.js**. These are the only four deployable files in this update.
3. Edit the existing **public/index.html** in GitHub. Insert exactly one line immediately above the final closing body tag:
   <script src="/ebay-inventory.js"></script>
   Alternatively, in a local repo, copy apply-ebay-ui.mjs and run node apply-ebay-ui.mjs public/index.html. Do not replace your existing HTML or unrelated files.
4. Commit and wait for the Production deployment. No new SQL, environment variables, dependencies or configuration changes are required.
5. Sign into 725designs.shop as owner, then go to Owner Dashboard → Inventory agent → eBay — new parts only. Select Honda, model CRF450R, cylinder head, and click Search new parts.

## What the scan checks
- Only condition ID 1000 (New as represented by eBay); no auctions, used, open-box, refurbished or remanufactured items. Seller-reported condition is not a guarantee.
- US marketplace and US item location, fixed-price listings, USD item details, approved vehicle makes and trusted manufacturers, existing min/max cost and markup rules.
- The search fetches the first 20 records and checks up to 8 unique non-variation listings; it is a bounded first-page preview, never a complete inventory snapshot.
- Item details must reconfirm listing identity, new condition, fixed-price purchase, part type, brand, price and estimated available quantity. If quantity is absent, the candidate is rejected rather than fabricated. Quantity is an eBay estimate, not guaranteed.
- Exact fitment is not inferred. Ambiguous titles/accessory listings are intentionally rejected, which can exclude legitimate kits. Inbound shipping is provisional until verified for your shop address; unknown shipping remains unknown. The initial price estimate uses existing markup tiers, not final shipping/tax/fee/profit calculations.
- Listings are displayed for private internal review only. The original eBay listing link is shown on matches. The existing eBay source cannot be staged through the manual feed endpoint in this version.
- Credentials are server-side and short-lived access tokens are cached/renewed automatically. The client never receives credentials, seller identifiers, photos, seller descriptions or raw API payloads.

## Before enabling persistence
Verify the eBay test notification and approval for your specific resale/data-use business model, not just technical Browse access. New condition does not remove data rights requirements. Implement reliable deletion processing before enabling persistence; this update explicitly blocks eBay staging. We can then add approved sourcing, monitoring, and independent descriptions/photos to the review queue. For affiliate-only sourcing, use the permitted referral workflow instead of advertising supplier inventory as owned stock.

## Tests
Run the tests in validation from the archive: node validation/tests/ebay-tests.mjs etc. All tests use mocks or fixtures, not actual eBay credentials/Supabase. The live owner-dashboard scan needs verification after deployment. The actual production website is not edited by this package.
