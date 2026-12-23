# BI Sales integration checklist

Use the admin Settings → Integration checklist for configuration and queue status. A green database connection confirms only that the current environment answered a query. Provider configuration is not proof of delivery. Do not put credentials in Git or in this checklist.

| Area | Code status | Remaining acceptance |
|---|---|---|
| 06 Employee workspace | Implemented | Sign in as an associate, save a customer with status and notes, reopen My records on a second device; confirm another team cannot access it. |
| 07 Synchronization | Optional Realtime adapter and polling | Apply scripts/realtime.sql to the same Supabase project after backup; set BI_REALTIME_URL and BI_REALTIME_ANON_KEY (legacy public anon JWT). Redeploy and verify private channel joins and cross-device updates. |
| 08 Calling and transcription | Optional provider adapters | Obtain approved Exotel credentials and recording consent; verify a controlled call and recording. Configure OpenAI transcription only with authorization and check Hindi/English accuracy. Manual logging works independently. |
| 09 Audit and coaching | Human review and optional AI suggestions | Assign an audit, verify scoring and coaching with scoped accounts; validate AI evidence against the recording before approval. |
| 10 Notifications | Brevo queue, scheduled jobs and optional Web Push | Verify sender and API key, send a test to the registered admin, check provider delivery events and employee invitation. Set VAPID keys, subscribe a supported device and test background delivery. Confirm cron execution and queue drain capacity. |
| 11 Finance | Receipt and handover workflows | Verify partial receipt, duplicate rejection, balance and handover on a test sale. Confirm the business commission policy and reconcile actual payouts externally. |
| 12 Mobile | Responsive web and PWA | Test small Android/iOS screens, keyboard, upload and installation on actual devices. Browser permission is required for installation and notifications. |
| 13 Operations | TLS, session and role checks | Verify production migration, backups and a restore in staging; commission security review and load testing. Monitor errors, queue failures and cron executions. |
| 14 Flutter | Companion source | Generate platform projects as documented in mobile/README.md, run Flutter analyze/tests, sign a build and test on physical devices. |

## Safe rollout

1. Back up Supabase and verify the existing schema before applying additive migrations. Run npm test and npm run db:check from the project root with the approved environment.
2. In Vercel, verify production environment settings and redeploy after changes. Keep DATABASE_URL, BREVO_API_KEY, CRON_SECRET, VAPID private key and provider tokens secret. Use verified TLS.
3. Use separate admin, associate and auditor sessions for acceptance. Use test customers and obtain consent for any audio or external processing.
4. Record actual results and dates in your deployment log. A successful build does not verify provider delivery.
