# 725 Designs — pricing, shipping, backup suppliers and tax estimate

## Installation
1. Open the existing Supabase project → SQL Editor, and run the entire `pricing-shipping.sql` file. This cumulative migration includes the earlier special-order schema; it is safe to run after the previous special-order SQL. It preserves existing listings and adds the new fields.
2. Replace `public/index.html` and `api/router.js` in your existing GitHub repository. Replace `api/models.js` as well if you have not already installed the previous special-order update (the included model API is identical to that update). Commit the files together and wait for the Vercel deployment.
3. Keep the rest of the repository, including public/models.js, the logo, vehicle data, OEM catalog and workflows.

## Owner product editor
- Choose Special order privately. Customers no longer see special-order labels, a claim of in-stock inventory, supplier links, or supplier costs. Products eligible for requests display "Available to request." Shipping details and realistic lead-time estimates are displayed to shoppers.
- Enter the primary supplier and cost, estimated inbound shipping, and optionally up to 10 matching backup supplier links. Backup links share the intended supplier cost/markup. Verify that the exact product, price, shipping and availability still match before ordering. This is manual backup sourcing, not automated supplier monitoring.
- New sourced listings default to Auto calculate with a 20% markup on entered supplier cost plus inbound shipping. The result is rounded to the nearest whole dollar. The markup can be adjusted from 0–500%. Enter Set price manually to override the calculated selling price. Existing listings retain manual prices unless you choose automatic pricing.
- Example: $228.77 supplier cost and no entered inbound shipping × 1.20 = $274.524, rounded to $275.00.
- If inbound shipping is not entered, the formula assumes $0 for that input and the profit display flags that shipping was not entered. The profit estimate excludes outbound shipping, taxes, payment fees and other expenses.
- Enter Shipping type and Estimated delivery (ETA) for either stocked or sourced products. These fields are displayed on product cards, individual pages and the cart; values are saved with new customer requests.

## Customer checkout and tax
- Customer chooses their shipping state/destination. The cart shows the parts subtotal, estimated sales tax, shipping confirmation note and estimated total before shipping.
- Massachusetts destinations (including Massachusetts pickup): a 6.25% estimate on the parts subtotal, rounded to cents. Other destinations show tax to be confirmed, not zero or tax-exempt.
- The server calculates and stores the tax estimate independently using actual listing prices. The owner sees it separately in Requests.
- Tax is not included in the owner's product markup/profit calculation. Customer sales tax is not retained as profit. Shipping charges and any tax on those charges are finalized at payment confirmation.
- Source: Massachusetts Department of Revenue Sales and Use Tax guide: https://www.mass.gov/guides/sales-and-use-tax
- This remains a purchase-request workflow. No payment or sales-tax collection/remittance happens automatically. Confirm your applicable sales-tax registrations and destination-specific rules before taking payment; a dedicated tax service is needed for reliable multi-jurisdiction automatic calculation. Any supplier sales tax charged to you is separate and not automatically excluded.

## Verification
- Test a new sourced product with cost $228.77, no inbound shipping, and 20% markup: $275 displayed.
- Change to Set price manually and save a different amount; reopen to confirm it persists.
- Add a backup link and ensure it is only in the owner editor and purchase request sourcing view, not public listing API or UI.
- Set shipping method and ETA, then test customer cart with Massachusetts selected ($17.19 estimated tax on $275), and another state (tax to be confirmed).
- Verify existing inventory, OEM catalog and model viewer.
