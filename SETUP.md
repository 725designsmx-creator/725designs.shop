# 725 Designs — standalone product pages
Upload both files in the existing GitHub repository, replacing the matching files in public/:
- public/index.html
- public/models.js

Commit both in the same deployment. No SQL, SMTP, auth or API changes are required if the existing STL viewer backend is already installed. If it is not, follow the original 3D viewer ZIP instructions for models.sql and api/models.js.

Product images, names and View part links now navigate to a dedicated #part/<id> URL instead of opening a dialog. Browser Back/Forward and direct product links use the new route. The product page has full-size media, condition, fitment, description, price, stock, Add to cart, View cart and View 3D controls for parts with models. The original model upload section, password reset and embedded STAR7 font remain intact. The file references the existing product and model endpoints.

Validated JavaScript syntax and simulated navigation, loading, missing listing, cart click and model events. Actual browser layout, signed model downloads and WebGL rendering require a live test after deployment; the local browser binary was unavailable. This is based on the last delivered full index.html and the original standalone STL viewer files, not a newly fetched live repository revision.
