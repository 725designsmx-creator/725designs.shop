# 725 Designs — Owner dashboard & projects
## Installation
1. In Supabase, open **SQL Editor** → **New query**. Paste all of `projects.sql` and click **Run**. The script creates a new owner-only project table; it does not delete or modify existing tables. It is safe to rerun for this exact schema.
2. In GitHub, replace **public/index.html** and **api/router.js** with the corresponding files in this ZIP. Commit both together. Keep all existing files, including `public/models.js`, `public/vehicle-catalog.json`, catalog refresh workflow, and other API modules. The SQL file and these instructions are not required in the repository.
3. Wait for the Vercel production deployment to complete. Sign in as the owner and open **Owner dashboard**.
4. Choose **Projects → New project**, enter a customer name and project name, fill optional details, then save. Refresh, open the project, change its status, and save again.
5. Verify the existing Inventory and 3D model attachments, Requests, My Garage, and storefront. Try the Projects dashboard from a signed-out or non-owner account; access is not permitted.

## Tools
- Overview: open/overdue projects, new customer requests, active listings, open project estimate total, recent projects and quick actions.
- Projects: create jobs without a customer account or submission. Edit job type, contact, vehicle, due date, estimate, work description, internal notes and status. Search/filter and archive via the status menu. Archived projects can be reopened by using the Archived filter and changing the status.
- Requests: create a prefilled project from a purchase or service request (one project per request). Creating a project does not change the request's status.
- Inventory: search listings, add/edit/delete parts and attach STL models using the existing model tool.

All project records are private to the owner and stored in Supabase. No customer email, invitation, payment or customer project portal is triggered by creating a project. Estimates are not invoices or collected revenue.
No OEM catalog integration changes are included.
