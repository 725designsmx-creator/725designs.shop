# 725 Designs — My Garage and verified part fitment

1. In Supabase, open SQL Editor, paste garage.sql and Run. It adds a structured fitment field to products and an account garage table with RLS enabled. Existing products default to Not verified; no listings or accounts are modified otherwise.
2. In GitHub, replace only `public/index.html` and `api/router.js` with these two files. Commit together to main. Leave `public/models.js` and `api/models.js` in place. No new environment variables are needed.
3. Visit the website and use Add vehicle / My Garage. Enter vehicle type, year, make and model, add it, then choose Shop matching parts. A guest garage is saved in that browser; logged-in customers have a separate account-synced garage (guest vehicles are not automatically imported). Multiple vehicles are supported, up to 15.
4. In Owner dashboard, edit your test product. Under Garage compatibility select Specific vehicles and enter the confirmed make, model, type and inclusive year range. You can add multiple rules. Universal parts may be explicitly marked Universal. Existing fitment notes remain visible and Not verified listings never count as confirmed matches. Customers can switch off matching-only to browse every part.

This is a manually entered make/model system with common-brand suggestions, not an exhaustive OEM year/make/model catalog. Matching is exact after removing punctuation and case for make and model, plus type and year range.

Validation: syntax checks and simulated API tests of account isolation, authentication, origin, input and fitment validation; matching tests for exact normalized models, wrong years/types, universal and unknown. No live Supabase migration or browser deployment was performed. Built from the last delivered deletion/contrast update, preserving product pages, password reset, STAR7 and existing model script references.
