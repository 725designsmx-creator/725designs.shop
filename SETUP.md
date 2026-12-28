# 725 Designs — STAR7 typography update

This is an independent, CSS-only update for the existing GitHub/Vercel website. It does not replace index.html, the password reset code, the STL viewer, the API, or Supabase settings.

1. Extract this ZIP and upload both files to the existing GitHub repository's public folder:
   - public/STAR7.ttf
   - public/brand-font.css
2. Edit your CURRENT public/index.html on GitHub. Find the closing `</head>` tag, and paste this line directly before it (after the existing `</style>` tag):

        <link rel="stylesheet" href="/brand-font.css">

3. Commit the three changes to main. Wait for the Vercel production deployment, then refresh the live site (Ctrl+F5).

STAR7 now styles the 725 Designs wordmark, hero headline, primary section headings, and service cards. Product details, navigation, forms and account controls retain the existing readable font. The font is provided as supplied, with an Arial/Helvetica fallback. The included font is marked copyright GFRcreative; confirm you have a license covering commercial web embedding before deploying it publicly. No additional font provider is required.
