# 725 Designs — supplier monitoring update (review-only)

This adds monitoring to the existing Inventory agent. It does not automatically publish, delist, buy, adjust stock or change selling prices.

## Install
1. Confirm the previous Inventory agent update is installed and its demo works. In Supabase SQL Editor, run **inventory-monitor.sql**. This creates private monitoring tables and updates the draft-creation guard. Do not rerun the older inventory-agent.sql afterward.
2. In your GitHub repository, replace **api/inventory-agent.js** and **lib/inventory-rules.mjs**, then add **lib/inventory-monitor.mjs** and **lib/monitor-demo.mjs**. Keep all other existing API files, package.json, assets and Vercel settings.
3. For the frontend, choose ONE option:
   - If your current public/index.html is unchanged from the inventory agent v1 update, you can replace it with the included public/index.html.
   - If other updates were made to the website, do NOT replace public/index.html. Copy apply-monitor-ui.mjs and the patch folder beside your current public folder in a local copy of your repo; run `node apply-monitor-ui.mjs public/index.html`. The script only inserts monitoring UI and changes six specific anchors, refusing to write if an anchor is missing or the update is already installed. Commit the resulting public/index.html. The patch folder and script do not need to be deployed.
4. Commit the changes; Vercel will redeploy. Open 725designs.shop → Owner dashboard → Inventory agent → Supplier monitoring.

## Verify before connecting a real feed
Click **Test alerts**. With default selection and alert settings, five fictional listings demonstrate:
- Vertex piston kit: stock falls from 5 to 1.
- Honda fork pair: supplier reports sold; verification required.
- KTM rear shock: supplier cost rises; existing manual selling price stays the same and estimated contribution falls below your minimum.
- Yamaha crankshaft: supplier cost drops and stock increases.
- Kawasaki fork pair: absent from a complete snapshot; verify with the supplier (not confirmed sold).

The demo uses no live supplier data and writes no database rows. If you changed selection settings, fewer demo rows can qualify. Click Refresh to exit the demo.

## Review workflow
- Real scans stage/refresh qualifying review candidates and keep private observations of tracked pending candidates and products created through the agent. Manually-added products are not currently tracked.
- Scan the same source_key and stable external_id values each time. A complete snapshot can be explicitly empty; an incomplete feed must not claim complete_snapshot. Absent records are *not* proof of a sale. A record absent from a complete snapshot requires verification; in an incomplete feed, absence means it was not checked.
- Filter unreviewed alerts, all tracked records, verification-needed records or reviewed alerts. Mark reviewed acknowledges the specific observation; a new material change reopens it. Edit product opens the existing listing editor. Changes to customer-facing price, stock and status remain manual.
- Source changes, ambiguous duplicate IDs, missing prices and explicit unavailable listings trigger verification alerts. Pending candidates with blocking observations cannot be converted to draft. Existing products are never automatically modified.
- Recommended prices consider the existing tier markup or saved automatic override and configured estimated profit floor. By default: $25 minimum contribution, 12% minimum margin, 2-unit low-stock threshold, $5 extra cost and 3% estimated selling fees. These are adjustable assumptions, not actual supplier/carrier fees. Unknown inbound shipping is provisional; verify before purchase. Actual tax, outbound shipping, labor and other costs are not calculated.
- Monitoring reads the latest 500 observations across configured sources. Each scan accepts up to 100 feed rows and tracks up to 1,000 existing records for that source.

## Live supplier connection
This update does not create an eBay API integration or obtain supplier data access. The current agent accepts authorized normalized JSON data or an already-configured authorized feed. The previous server-only environment settings continue to work: INVENTORY_FEED_AUTHORIZED=true, INVENTORY_FEED_URL (HTTPS), optional INVENTORY_FEED_TOKEN. The previously configured schedule continues to scan if enabled. No automatic orders or publication.

## Tests
Run `node tests/agent-tests.mjs`, `node tests/monitor-tests.mjs`, and `node tests/api-tests.mjs`. These are deterministic unit/mock API tests, not a real Supabase integration. The supplied HTML's inline scripts passed Node syntax checking and the merge script was tested against the prior HTML plus an unrelated change. Validate the SQL and owner login/dashboard after deployment.
