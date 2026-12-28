# 725 Designs: interactive STL previews

This is a standalone add-on for the existing GitHub/Vercel/Supabase store. It does not replace the current index.html, api/router.js, login, password reset, or email settings.

## Step 1 — Supabase
Open your existing 725designs project, go to SQL Editor, create a new query and paste all of models.sql. Click Run. It creates a private model storage bucket and a separate product_models table. It does not modify existing inventory records or authentication.

## Step 2 — GitHub
Extract this ZIP. Upload the following two files to their corresponding folders in the existing repository:
- api/models.js → api folder
- public/models.js → public folder

Then edit the CURRENT public/index.html on GitHub (after any password-reset update). Find the closing </body> tag near the bottom, and insert this single line directly before it, after the existing script:
    
    <script src="/models.js"></script>

Commit all changes to main. Do not replace index.html with an older copy. No new Vercel variables or packages are needed.

## Step 3 — Add a model
1. Sign in with your existing shop owner account.
2. Open Owner dashboard. Create and save a normal inventory listing first (for instance, choose Custom Parts).
3. Scroll to 3D model attachments. Select the saved part from the dropdown.
4. Choose a binary or ASCII .stl file (20 MB and 400,000 triangles maximum). Inspect the local preview and click Save model.
5. Visit the storefront, then choose View 3D on that part. Drag to rotate; scroll/pinch or use +/- to zoom; Shift-drag to pan. Reset view restores the original angle.
6. To replace a model, select another file and save. Remove model detaches it.

Model upload links require the verified shop owner account. Customer viewing is allowed only for active listings with stock available. The bucket is private and visitors receive short-lived signed URLs. A visible 3D model is not copy-proof: the geometry must reach the browser for rendering. If a CAD design is proprietary, export a simplified display STL rather than uploading the production file. No STL purchase/download button is added.

## Verification
The code passed syntax checks and binary/ASCII parser tests. Actual GPU rendering, real Supabase storage uploads and live storefront behavior still need a browser test after deployment. If a model is very large, simplify it when exporting.
