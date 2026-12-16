# BI Sales by Bharat Infotechs — v0.5.2

Cumulative upgrade from v0.4.4. Standalone web CRM; Vercel serves the UI and Node API, Supabase PostgreSQL stores persistent business data. No OPDesk or Flutter integration. SQLite remains an explicitly selected isolated local test mode; production will refuse to use it. No production secrets are included.

## v0.5.2 — security emails and branding

- Original supplied seal and monogram are included as public WebP assets. A full-page branded splash is present in initial HTML, with a minimum 1.5-second startup presentation and separate sign-in loading state; the login brand animation starts on reveal. Reload fallback is available for network/JavaScript failures. Reduced-motion settings disable animation.
- Every successful credential sign-in writes a LOGIN_SUCCESS event and queues a LOGIN_SECURITY email to that account's registered address, then attempts Brevo delivery immediately. Page reloads/session checks and failed passwords do not send login emails. Email absence is reported without locking existing accounts out; register each staff member's unique verified/controlled email in Team & users. Provider failure does not block a committed session; uncertain delivery needs review in Email operations. No recipient other than the account owner is emailed for this event.
- Device category, OS and browser are inferred from the user-agent (not verified device identity). Approximate network city/region/country use Vercel's location headers only in Vercel; unavailable location is explicitly labelled. VPNs and mobile networks may report a different location. No GPS, street address, IP storage in login events, continuous tracking or additional location service is used. Login page discloses the collection. Admin sees organization sign-ins; other roles see only their own. Existing events and email_outbox tables store these records in Supabase. Review retention requirements for these security records before broad rollout.
- No new environment variables or schema change relative to v0.5.1. If you have already migrated to 28 tables, db:check is sufficient. Otherwise apply the earlier additive migrations. Existing database credentials and user accounts are preserved.
- 54 automated tests pass on Node 22.16.0; Brevo is mocked. Direct Chromium navigation was blocked by the environment, so browser motion, real Vercel geolocation, Supabase execution and live email delivery need production verification.

## Upgrade an existing Supabase deployment (Windows CMD)

Back up your Supabase database before applying schema changes. Stop any local BI Sales server. Extract this master ZIP into `C:\CURRENT-PROJECTS\BISales`, retaining `.env`, the downloaded public CA certificate, and any legacy local data/backups. Do not replace your working database URL or delete tables. Do not open the HTML files directly.

```cmd
cd /d C:\CURRENT-PROJECTS\BISales
if exist server.ts del server.ts
npm install
npm test
npm run db:check
npm run db:migrate
npm run db:check
```

The first check may report new tables missing. `db:migrate` is additive and preserves existing users, password hashes and business data. It adds `users.email`, a unique email index, `auth_limits`, `password_tokens`, and `email_outbox`, plus `daily_targets`, `recording_drafts`, and `activity_alerts`. It does not create/reset an administrator. The final check should show all 28 tables. On a genuinely new database only, run `npm run db:init` with a strong temporary local bootstrap password and remove it afterward. If important legacy SQLite records have not yet been moved to PostgreSQL, use the documented existing migration tooling first; never copy into an already populated destination blindly.

## Production environment (Vercel)

Keep existing `DATABASE_URL` (Supabase transaction pooler, port 6543, percent-encoded password, `sslmode=verify-full`), `BI_DATABASE_MODE=postgres`, and `BI_PG_CA_BASE64` (official public CA, Config). Keep `BREVO_API_KEY` as Secret, `BREVO_SENDER_EMAIL=infotechsbharat@gmail.com` (verified sender), `BREVO_SENDER_NAME=Bharat Infotechs` (optional default). Rotate previously exposed database and Brevo credentials before production use; do not paste secrets in screenshots or source files.

Add `CRON_SECRET` (Secret, Production) only if enabling scheduled email jobs; generate with `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | clip`. The included scheduled job is daily at 03:30 UTC (09:00 IST target, timing is not exact on lower plans). For commercial production, choose an appropriate Vercel plan; a Pro configuration can change the schedule to `*/5 * * * *`. The job processes up to nine queued messages per invocation, in groups of three. Admin can process batches manually. Without a valid secret cron returns 401; immediate recovery and invitations are independent of cron. `BI_PUBLIC_URL` is optional, defaults to `https://bi-sales.vercel.app`; if you use another domain set its exact HTTPS origin. Do not set permanent admin passwords, local Windows certificate paths, HOST/PORT, or unnecessary disabled-provider flags on Vercel. PostgreSQL never falls back to SQLite in production.

If you need the public CA Base64 value: `node -e "process.stdout.write(require('node:fs').readFileSync('certs/prod-ca-2021.crt').toString('base64'))" | clip`. Keep TLS verification enabled.

Vercel project: Other, root `./`, output `public`, Node.js 22.x, npm install, default build, Fluid Compute, `dub1`. Existing `vercel.json` supplies rewrites and function duration. Commit source, not .env, data or credentials. Remove any old `server.ts` entry point before push. Redeploy after changing environment variables.

## Verify in production

1. `https://bi-sales.vercel.app/api/health` should return HTTP 200, `{ "ok": true, "version": "0.5.2" }` after migration and administrator provisioning. Verify on the actual deployment, not just a successful build.
2. Sign in with the existing admin account. `/api/me` before login returns 401 by design. If `/api/login` returns 500, check Vercel Runtime Logs for `BI login stage: parse / rate_limit / lookup / session / response` and the sanitized error code. The new parser supports parsed JSON, strings, buffers and streamed request bodies; session writes and attempt limits use the database. This is a targeted compatibility update, not a verified fix for the unknown original production exception.
3. Team & users → Edit email for your admin account. Use your own verified and controlled address. Do the same for existing employees; avoid assigning a shared mailbox to multiple accounts.
4. Email operations → Send test to my email. Check actual receipt and then Check delivery. Accepted means provider acceptance only. Delivery status can be refreshed using the stored Brevo message reference. Customer communications has a separate delivery refresh with lead scope permissions.
5. Create a test associate using the invitation option and a controlled test mailbox. Test setup link, sign in, forgot password, new login, and invalidation of the old link/password. Welcome link expires 24h after generation; recovery link expires 30 minutes after generation. No plaintext password is emailed; a random temporary password hash is stored for invited accounts. Reset tokens are hashed at rest, one-use, and sessions revoked after resetting.
6. Exercise lead assignment, a manual call and required disposition, audit/coaching, verified sale and commission, payout record. Check Email operations and process the queue. Scheduled reminders and daily summary are batched. Only registered, active staff with email addresses receive these internal notices. The daily summary is organization-wide for Admin/Manager only.

## Email behavior and limitations

- Welcome/invitation and recovery requests attempt delivery immediately if configured. Account-created notices without invitation, activation/security, allocation, follow-up, audit, coaching, sale, commission, payout and daily summary are queued in PostgreSQL; cron or admin batch dispatches them. No claim of instant scheduled delivery. Delayed follow-ups are revalidated against current owner, due date and contact restrictions before send. Queue claim and deduplication guard concurrent dispatches. Failed/uncertain sends are not automatically resent; review the provider and use a new authorized setup/recovery request where applicable.
- Internal notifications use branded HTML with links to the portal, not customer transcripts or financial credentials. Customer emails require existing consent and manual confirmation. Manual WhatsApp remains unchanged. Delivery status refresh is manual, not webhook-driven; the provider message ID is recorded and status is updated from matched provider events.
- Password recovery gives a generic response and uses persistent limits. Existing accounts require an administrator-registered email to recover. Users without email retain their current login. No live credentials were used in the build. No real emails were sent. Live PostgreSQL, Vercel, browser rendering, email acceptance/delivery and concurrent-user load are unverified in this environment. Cloud calling and AI remain disabled unless separately configured; Vercel continuous call processing and large recording transfers remain future work.

## Source files and tests

`server.mjs`, `database.mjs`, `postgres.mjs`, `request.mjs`, `mail.mjs`, `brevo.mjs`, `operations.mjs`, `public/`, `api/handler.mjs`, `schema.postgres.sql`, `scripts/migrate-schema.mjs`. Run `npm test` (uses temporary isolated SQLite fixtures and mocked Brevo transport, never the production database). See `docs/backend-test-results.txt` for this build. Historical notes in `docs/historical-release-notes.md` are retained for reference only; follow this README for the current upgrade.

## v0.5.1 employee workspace and attention alerts
- Run `npm run db:migrate` before redeploying; 28 tables expected. No new production environment variables.
- Associates land in My sales desk; managers can set a daily distinct-connected-customer target (default 30). Only completed connected calls count; attempts and current-day classifications are separate. Number lookup is scoped and duplicate-protected.
- Browser prompts are replaced by accessible in-portal dialogs. The login uses a temporary BI monogram and CSS animated brand panel; official logo artwork was unavailable in the container.
- Disposition drafts and customer details save to the database after edits. Check the server-saved indicator; if disconnected, retry rather than assuming unsent edits survived. Classification tags are added automatically. Notes are human-entered.
- Mobile audio uploads use 384 KiB chunks, up to 12 MiB; authorized recordings and drafts are database-backed. The website cannot record ordinary phone calls automatically or read the phone's call history. Staff must attach a recording made with permission. Playback is private with range support.
- Enable notifications via the user gesture on My sales desk. While the page is open, it polls portal notifications every 30 seconds. No background Web Push service is included. Email alerts are independent.
- Scheduled `/api/jobs/email` evaluates the previous IST weekday at the configured 09:00 IST schedule, adds deduplicated attention notices for missing call records, missing data and under-target connections, and queues Brevo emails to the associate and authorized supervisors. Weekend checks are skipped; no leave calendar is integrated, so managers must review approved leave and data gaps before action. Batch processing is limited to 9 emails per run; use Email Operations to process further batches or configure an appropriate more frequent schedule. Live provider delivery is not tested.
- Test evidence: 51 backend tests pass locally on Node 22; Chromium interface flow against a local test backend via a test transport. Production PostgreSQL/Vercel and live Brevo need verification.
