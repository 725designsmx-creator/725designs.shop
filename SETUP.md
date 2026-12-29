# 725 Designs — product specifications, detailed descriptions and technical advice

This update builds on the AVIF photo update and manual eBay sourcing/ETA update. It keeps their existing features.

## Install
1. Open Supabase SQL Editor and run the entire product-details.sql file. The migration adds three public product fields with empty defaults; existing listings and private source records are retained. It creates a service-role-only wrapper around the existing atomic listing/source save function.
2. Replace the whole public/index.html and api/router.js in GitHub. Do not remove the other API or lib files.
3. Let Vercel deploy to Production.

## Owner Dashboard > Inventory
- Short description / condition notes: existing listing description, useful for condition and quick overview.
- Product specifications: add up to 30 custom name/value pairs. Use a suggested name (Compression ratio, Bore diameter, etc.) or type any label. Enter verified values; the sample values are just placeholders. Remove rows as needed.
- Detailed part description: up to 12,000 characters. Paragraph breaks are preserved.
- Technical advice from 725 Designs: up to 12,000 characters of your own public installation/setup/maintenance advice. Use only verified, part-specific information.
- Save as draft, reopen, and manually publish once reviewed. Blank new sections stay hidden; existing listings still display as before.
- The product detail page displays a specifications table and separate detailed description/advice panels. Product search also matches specification names/values and detailed descriptions.
- These fields are public once the product is published; private supplier notes are unchanged.

## Verify
Create a draft test with a custom spec, a detailed description and a multi-paragraph advice write-up, save and reopen it, then publish manually to confirm all three sections display. Remove the test listing or set it back to draft. Also test an existing product, a private source link and an AVIF upload.

Local syntax checks and mocked save/render tests passed for data validation, old-client compatibility, clearing, and safe text display. Database migration, live checkout and real browser testing not executed here; the local Chromium binary was unavailable.
