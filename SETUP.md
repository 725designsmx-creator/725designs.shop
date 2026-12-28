# 725 Designs — password reset codes

## 1. Configure branded email delivery (one-time setup)
Use your existing verified email provider if you have one. Otherwise use Resend at https://resend.com/.
- Add and verify the sending domain 725designs.shop (or a dedicated sending subdomain if you prefer) with your email provider. Add the exact DNS records given by that provider in Porkbun. Do not remove or change your Vercel website A/CNAME records. Do not duplicate existing SPF records.
- Create an SMTP credential/API key in your provider.
- In the 725designs Supabase project, open Authentication > Emails > SMTP Settings (or the Custom SMTP section in project authentication settings). Enable custom SMTP.
- For Resend on the verified root domain, enter:
  - Sender email: accounts@725designs.shop
  - Sender name: 725 Designs
  - Host: smtp.resend.com
  - Port: 465
  - Username: resend
  - Password: the Resend API key (keep private; never commit to GitHub)
- Save. Other Supabase authentication emails will also use this sender.

## 2. Set the password recovery email template
In Supabase, open Authentication > Emails > Reset password.
Set subject to: 725 Designs - Your password reset code
Open reset-code-email.html in a text editor, copy all its source into the message/template editor, and save.
The literal {{ .Token }} is required. Do not use {{ .ConfirmationURL }} in this recovery template.
Keep your site URL and redirect settings intact; this recovery flow does not require a reset link.

## 3. Upload website changes
Extract the ZIP and upload only the contents of the api and public folders, preserving the paths:
- api/router.js
- public/index.html
Commit to main in the existing GitHub repository. Allow GitHub/Vercel to deploy. No database migration or new Vercel variables are required. Preserve existing owner ID/email settings.

## 4. Test
Use Login > Forgot password? > Send reset code. Check the mailbox (including spam). Enter the code, email, and new password. Log in with the new password. Verify owner access remains restricted to your existing owner account.
The website code was syntax-checked and mocked recovery tested. Actual SMTP delivery and live Supabase authentication require your configuration and a real test. The previous link-based recovery no longer works with this patch; update the email template and website together.
