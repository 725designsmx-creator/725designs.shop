# 725 Designs
Independent storefront build for GitHub, Vercel and Supabase. The design and hero image are carried over from the private preview.

## Setup
1. Upload these files (including public and api directories) to the root of your new GitHub repository.
2. In the Supabase project SQL Editor, run supabase.sql once. This provisions products, requests and the parts photo bucket. Access to both tables is restricted to the server; photos are publicly readable.
3. In Supabase Authentication > Users, add your owner account with the email and a strong password. Do not enable public registration unless you intend to implement customer accounts.
4. Import the repository in Vercel. Select Other as the framework. Use the configured public output folder; no build command is needed.
5. In Vercel project environment variables, configure SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY, and OWNER_EMAIL. The service-role key is a server secret and must never be in GitHub, client HTML, screenshots, or shared chat. Redeploy after adding environment variables.
6. Open the Vercel preview URL and scroll to the footer; choose Owner sign in. Add a test draft or active part, test service and purchase requests and verify that only the owner can see requests.
7. Once hosting is verified, configure 725designs.shop as a Vercel custom domain; use Vercel's exact DNS instructions instead of the existing ChatGPT Sites DNS records. Do not change flatratepro.org. Keep the private preview until the new production site is verified.

Owner login uses Supabase Auth and a secure HTTP-only session cookie. The owner may need to sign in again when the token expires. Parts and requests are stored in Supabase. Photos are limited to JPG/PNG/WebP under 3.7MB. Purchase requests do not reserve stock or charge money; Stripe, shipping, taxes, order confirmation emails and a public privacy/return policy still require configuration. Use an appropriate anti-spam solution before going public.

This package starts with an empty database; existing preview data is not transferred. The production endpoints have been syntax-checked, not tested against a live Supabase project or Vercel deployment.
