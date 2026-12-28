# 725 Designs — Account and hero update

Before uploading:
1. Supabase → Authentication → Users: copy the User UID of your existing owner login (the one already created).
2. Vercel → 725designs → Environment Variables: add OWNER_USER_ID with that exact UID for Production and Preview. Keep OWNER_EMAIL and the other three existing variables. Do not expose your API secret or password.
3. Supabase → Authentication → URL Configuration: set Site URL to https://www.725designs.shop (the production address). Use the current site URL if you changed the primary domain.
4. Supabase → Authentication → Email provider settings: enable signups and keep email confirmation enabled. Configure a custom SMTP email sender before allowing public customer registration (Supabase's default SMTP only sends to project team addresses). Until the sender is configured keep registration disabled in Supabase. A production email sender and anti-abuse controls such as CAPTCHA/rate limits should be configured before public promotion.
5. Extract this ZIP and upload only the api and public folders to the root of the existing GitHub repository. Confirm replacement of api/router.js, public/index.html, and public/hero.jpg in a single commit. Do not upload the ZIP or this instructions file. Vercel should automatically deploy the main branch. No database SQL migration is required.
6. Open the deployment after it is Ready. Sign in as the existing owner; Owner Dashboard should appear. Create a separate customer test account, confirm its email, sign in, verify that owner dashboard is absent, and test purchase/service request forms. Do not test using real payment data. No card payment functionality is included.

Only the existing Supabase user with the configured UID and verified owner email can access the owner's management API. Other verified accounts have normal shopping access and get their email prefilled in request forms. Existing sessions will require signing in again after the update. Sign up uses email/password and Supabase confirmation; no customer order history or password-reset flow is added. Authorization is checked server-side; it is not based only on hiding a button.

Local server-side mock checks passed for customer vs owner authorization, unverified account blocking, signup and cookie attributes; browser and live Supabase email delivery still need end-to-end testing. The earlier photo remains in previous GitHub commits/deployments unless those are separately cleaned up.
