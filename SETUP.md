# 725 Designs — Special-order product listings
## Install
1. In Supabase, run all of `special-orders.sql` in SQL Editor. It adds public fulfillment/lead-time/part-number fields to existing products and creates a private sourcing table and an owner API save function. Existing listings default to In stock. It does not delete existing products, requests, OEM data, or projects.
2. In GitHub, replace the three files from the ZIP: `public/index.html`, `api/router.js`, and `api/models.js`. Commit together. Keep existing `public/models.js`, `public/725-logo.webp`, vehicle catalog, OEM catalog, and other files.
3. Wait for Vercel to deploy. Sign in as the owner and open Owner dashboard → Inventory.

## Adding a special-order item
- Select Special order under Fulfillment type.
- Enter the product name, manufacturer part number, selling price, condition, description and verified fitment as usual.
- Enter the private supplier name or product URL, optional sourcing cost, inbound shipping estimate and notes.
- Choose an honest customer-facing lead time and maximum number of units allowed per purchase request (not supplier stock). The physical stock is automatically zero.
- Upload a photo you own or have permission to use; the system does not scrape product descriptions, photos or supplier listings.
- Save as Active. This listing can appear in the shop with a Special order badge even though no stock is held.
- Customers add the item to their cart and request purchase. Special orders require an acknowledgement. The site's existing flow takes no payments.
- In Requests, the request shows the special-order item with its captured selling price, lead time and current private supplier link/cost. Review supplier price, availability and shipping before confirming customer payment; then buy and ship manually. A request can be converted to a project to track fulfillment. No supplier purchase is placed automatically.

## Privacy and calculations
Only public listing fields are returned to ordinary shoppers. Source name, link, cost and private notes are in a separate RLS-protected service-role-only table. The existing verified owner is required for source management and request details. Public and private records save atomically. The request stores the customer's listing snapshot but displays CURRENT sourcing information from the source table when you review it. If a listing is deleted or switched to stocked, its private sourcing record is removed.
Estimated gross profit per unit is selling price minus entered supplier cost and estimated inbound shipping. It excludes outbound shipping, sales taxes, payment fees, returns and other costs. It is not a guarantee or a recorded payment.
Actual supplier availability and cost are not synced. Update these values yourself, and do not advertise a part as stocked or shipped before confirming.

## Verify
Test one stocked listing and one special-order listing, including edit, cart quantity, acknowledgement, and the request screen. Sign out to ensure sourcing details are not visible on the listing. Confirm existing STL attachments still display on active listings. The SQL migration must be run before deploying.
