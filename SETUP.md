# 725 Designs — AVIF photo uploads

Based on the preceding manual eBay sourcing and delivery estimate update.

1. Run the complete allow-avif.sql in Supabase SQL Editor. This adds AVIF to the existing parts storage MIME allowlist if one is configured, without removing any previously allowed types.
2. Replace the entire public/index.html and api/router.js in GitHub with the included files.
3. Allow Vercel to redeploy.
4. Open the Owner Dashboard inventory editor and select an .avif photo less than 3.7 MB. Save a draft, reopen it, and verify that the image appears. JPG, PNG and WebP still work.

The original AVIF is uploaded directly with image/avif content type and .avif extension; there is no image conversion. The upload size limit remains unchanged. This patch does not change other inventory, sourcing or shipping features. If the preceding manual eBay sourcing update has not yet been installed, install it first.
