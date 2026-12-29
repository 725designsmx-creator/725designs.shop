# 725 Designs — new parts price comparison

Install over the previous eBay new-parts update. The replacement files are:
- api/inventory-agent.js
- lib/ebay-browse.mjs
- public/ebay-inventory.js
- public/index.html (complete replacement from the last supplied index; eBay script is already included)

Commit all four files and wait for Production to deploy. No additional SQL, secrets or packages. Do not upload the validation folder. The previous supplier-management, notification, and inventory-monitor code and credentials remain installed.

## First scan
Owner Dashboard → Inventory Agent → eBay — new parts sourcing → Honda → CRF450R → cylinder head → Compare new-part prices. Optionally enter an exact OEM or manufacturer part number; each qualifying listing with a reported number has a Compare this part number button.

## Comparison behavior
- Three read-only Browse searches, ascending price, descending price and best match. Fetch up to 50 summaries per order; inspect up to eight unique details per order (24 total). This is a bounded sample, not a guarantee of the cheapest/most expensive listing on all of eBay.
- Factory-new as reported by condition ID 1000; fixed-price only; US item location; no used, refurbished, auction, variations or unknown brands/quantities. Existing configured min/max supplier cost limits still apply.
- Broad lowest delivered cost and highest item price among qualifying results are shown as context only. They may be different parts.
- Comparisons require matching manufacturer, reported part number, model evidence when provided, and title-derived bundle category (bare, loaded, kit, unspecified). Verify that a listing's reported number is a genuine OEM number when OEM is claimed, the model year fits, the assembly contents match, the shipping quote applies to your address, and the supplier can fulfill. If an exact matching pair is not found, narrow by part number. No across-part price targeting. Missing shipping excludes a comparable offer. Estimated stock and shipping are not guarantees.
- Cheapest supplier is ranked by delivered cost (item + known inbound shipping). Highest distinct competitor is ranked by item price only — store shipping is estimated separately. Suggested selling price equals that competitor's item price. The raw price spread is selling price minus cheapest delivered cost. Estimated contribution also subtracts configured fee percentage and extra cost; actual tax, outbound shipping, returns, other costs and actual fees can change it. Profit floors are displayed, not a promise of profit.
- Each comparison has an explicit manual review checkbox and a session-only selection button. No sale, purchase, publication, product photo upload or database write occurs. The existing eBay staging guard remains in place.
- Only internal live listing identifiers/links, listing titles, price, reported part number and other minimal factual fields are displayed. No seller images, seller descriptions or seller account identifiers are copied; use your own photo for each part number and write your own independent product content in the existing product editor when approved. No seller content is persisted.
- Before enabling the durable review queue, confirm eBay approval for the proposed resale/pass-through data use and implement deletion processing for the retained fields. Technical OAuth and Browse success alone are not approval.

Validation: run node validation/tests/comparison-tests.mjs and the other validation tests. All are deterministic/mock tests, not a new production deployment. The full index is based on the last saved replacement; independently made GitHub edits are not included.
