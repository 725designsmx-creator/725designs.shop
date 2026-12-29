# 725 Designs — eBay account deletion endpoint

This is an additive patch, not a replacement website. It implements the eBay GET challenge and a verified POST notification intake. It does not connect the live Browse API, publish products, or claim all data-deletion obligations have been completed.

## Deploy
1. In the existing Supabase SQL Editor, run ebay-deletion.sql. This adds a private RLS-protected queue. No existing tables are changed.
2. In the existing 725designs Vercel project, add Production environment variables:
   - EBAY_NOTIFICATION_ENDPOINT = https://725designs.shop/api/ebay-deletion
   - EBAY_VERIFICATION_TOKEN = a private random 32–80 character token using only A–Z, a–z, digits, underscores or hyphens. Generate locally with your password manager; do not share it in chat or commit it.
   Leave EBAY_CLIENT_ID, EBAY_CLIENT_SECRET, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY as already configured.
3. Upload only api/ebay-deletion.js to the api folder in the existing GitHub repository. Commit, then wait for the production deployment. No extra npm dependencies.
4. Visit https://725designs.shop/api/ebay-deletion?challenge_code=test in a browser. Expected: a JSON object with a 64-character challengeResponse, not the shop homepage, login page or 404.
5. In eBay Alerts & Notifications (Production), select Marketplace Account Deletion. Leave the exemption toggle off. Enter your monitored alert email and save it.
6. Click Edit. Use the exact endpoint above (no trailing slash) and the exact same private verification token. Save, then use Send Test Notification. Verify the production keyset status on the Application Keys page.

## Handling account deletion requests
The endpoint checks the signature against eBay's public key API, then acknowledges only after a durable queue insert. It retains only identifiers necessary for deletion and a hashed event ID. Failed writes are not acknowledged. Queue entries are visible to administrators in Supabase Table Editor; no customer or ordinary authenticated app user has privileges. Monitor this queue daily and resolve requests promptly.

Currently the previous inventory agent does not have a live eBay adapter and does not intentionally store eBay account identifiers. Review existing data for the affected identifiers and remove any eBay account-related data, including retained copies as required; after resolution delete the request row itself. Do not delete unrelated customer orders or lawful required records without checking retention obligations. Test notifications may also create a queue row.

Before enabling live eBay storage, implement and verify data-minimizing ingestion, identification and deletion of all affected eBay-derived data, and a reliable owner review/alert process. This patch intentionally does not automatically delete shop products, orders, or other records and does not by itself prove compliance. eBay Browse production access also requires approval for the proposed business use; a working keyset is not approval. Do not enable live resale ingestion until that permission and deletion processing are in place.

## Local tests
Run node tests/endpoint.test.mjs. Tests use mocked eBay/Supabase responses and locally signed messages. The actual eBay test notification and Supabase migration remain to be verified after deployment.

References:
https://developer.ebay.com/develop/guides/buy/marketplace-user-account-deletion
https://github.com/eBay/event-notification-nodejs-sdk
https://developer.ebay.com/api-docs/buy/static/buy-requirements.html
