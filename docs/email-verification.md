# Email verification

Production website: https://lyceum-x.vercel.app

The hosted Supabase Site URL must be the production website. Its exact allowed
redirects include /auth/verified, /auth/sign-in, and /auth/reset on that domain.
These were updated in the hosted project during this fix. The localhost entries
in supabase/config.toml belong to the local development environment.

Signup and confirmation resends request /auth/verified on the current origin.
The Supabase SDK handles the existing PKCE exchange once during initialization.
The page waits for initialization, then checks the user with Supabase before
showing Email Verified and the dashboard button. It never treats a query-string
flag as proof of verification.

Expired links show recovery options. A link opened in a different browser may
confirm the email without establishing a session, because PKCE uses the browser
that started registration. In that case, signing in and returning to the page
confirms the email status. The page supports requesting a fresh signup link.

Deploy the frontend change to production before testing a new signup or resend.
Already-sent emails can retain their original redirect URL and are not rewritten.
Keep the confirmation email template's link as {{ .ConfirmationURL }}.

Manual checks:
- A fresh signup link in the same browser reaches /auth/verified and shows the
  success page, then Go to dashboard opens /dashboard.
- Direct signed-out visits do not show a false success.
- Expired links show recovery controls.
- A confirmed user signing in through the recovery link reaches the success page.
- Password recovery still goes to /auth/reset.
