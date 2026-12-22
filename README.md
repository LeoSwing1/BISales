# BI Sales by Bharat Infotechs — v0.8.2 server hosting

Cumulative update from v0.7.0. **Not all Phase 06–14 production acceptance criteria have been completed.** The web app is the immediate priority. Existing Supabase records, passwords, branding and Brevo integration are preserved. No production credentials are bundled.


## v0.8.2 — self-hosted server

The project includes a Docker Compose deployment with Caddy HTTPS, a persistent Node worker and Supabase PostgreSQL. Vercel remains supported. The application container exposes no public port and uses a read-only filesystem. Database records stay in Supabase.

### Deploy on a Linux server

1. Install Docker Engine and the Docker Compose plugin. Point a domain such as `sales.yourdomain.com` to the server's public IP. Allow inbound TCP 80 and 443, and UDP 443 if desired. Check for existing services using these ports.
2. Obtain the reviewed repository version and enter the web project root. Copy `.env.server.example` to `.env.server`. Set `BI_DOMAIN`, matching `BI_PUBLIC_URL`, your Supabase `DATABASE_URL` and the official CA configuration if required. Add your verified Brevo sender and API key. Keep this file private and out of Git. Percent-encode special characters in the database password. Quote values containing dollar signs with single quotes in the Compose env file.
3. Back up your existing Supabase data. Build and check configuration:

```bash
chmod 600 .env.server
docker compose --env-file .env.server build app
docker compose --env-file .env.server run --rm --no-deps app npm run server:check
docker compose --env-file .env.server run --rm --no-deps app npm run db:check
```

4. If the existing schema needs an update, run the additive migration once. The server runtime does not migrate production automatically.

```bash
docker compose --env-file .env.server run --rm --no-deps app npm run db:migrate
docker compose --env-file .env.server up -d
docker compose --env-file .env.server ps
docker compose --env-file .env.server logs --tail=100 app proxy
```

5. Open your HTTPS domain and verify `/api/health`. Sign in as administrator, check Settings → Server runtime and Integration centre. Register the administrator email and send an authorized test email from Email operations. Check provider delivery. Existing accounts and passwords remain intact.

Use `db:init` only for a genuinely new database with temporary bootstrap credentials in a protected environment. Remove those credentials afterward. Keep one persistent worker instance. The default Docker network is `172.30.80.0/24`. If it conflicts, change `BI_NETWORK_SUBNET` and `BI_PROXY_IP` together to an unused subnet and an address within it. The app trusts forwarded addresses only from the configured proxy. With an existing reverse proxy, configure its direct IP in `BI_TRUSTED_PROXY_IPS` and use a matching HTTPS origin. Self-hosted login location is unavailable unless a trusted location integration is added.

### Updates and recovery

Back up Supabase before updates. Pull the reviewed version, rebuild, run the configuration and database checks, apply any required additive migration, then run `docker compose --env-file .env.server up -d`. Keep the previous image and source revision for rollback. Database changes may require a separate recovery plan. Caddy certificate state is kept in named volumes. Monitor worker status and container logs. The included proxy needs a publicly resolvable domain for automatic certificates.

The worker processes queued mail and provider jobs every 30 seconds by default. Housekeeping runs at most every five minutes after a successful cycle. Each job handles failures independently. Provider configuration and real delivery still require verification.

## v0.8.1 — employee onboarding email

- New employee messages include their username and role. Secure invitations include a single-use password setup link. Temporary passwords are never emailed.
- Creating an account immediately queues an alert for each active administrator with a registered email. Account creation reports missing administrator addresses and provider outcomes.
- Team & users includes Send username for existing accounts and Send setup link for password activation. These actions require administrator access.
- Register the administrator's email in Team & users and the employee's unique email before creating accounts. Verify BREVO_API_KEY, BREVO_SENDER_EMAIL and BI_PUBLIC_URL in Vercel. Review Email operations for QUEUED, FAILED, UNCERTAIN, ACCEPTED or DELIVERED. Acceptance alone does not establish delivery. Use Check delivery for provider events and review Brevo logs for uncertain sends.
- Existing accounts are not emailed automatically on deployment. Use Send username or Send setup link for the affected employee after checking the address. The latter replaces any unused welcome link. No new database migration or environment variable is required.

## v0.8.0 — mobile sales workspace and follow-up agenda

- Role-aware bottom navigation, responsive records and full workspace menu on mobile; desktop retains its full sidebar.
- The mobile calling workspace includes quick callback scheduling in India Standard Time (regardless of the device time zone), collapsible customer details, explicit server-save status and draft protection on navigation.
- Follow-ups are retrieved from the server, scoped to the current user or team/management authority. Open callbacks can be filtered by overdue, today and upcoming; opted-out and closed leads are excluded.
- Administrators can update existing staff names and phone numbers through an audited, narrowly scoped profile endpoint. Role, team, credentials and email changes remain separate.
- Existing daily targets, tagging, notes, audit, productivity, integration and notification features remain available. No new environment variables or database schema changes are required for v0.8.0. If earlier migrations have not been applied, follow the existing upgrade procedure.
- This is a responsive web/PWA update, not a compiled Flutter mobile release. Native installation still requires the browser's permission and support. If the browser cannot offer a native prompt, choose Install BI Sales in the workspace menu for the appropriate manual instructions.
- Mobile smoke test: install Python Playwright and Chromium, then run `python tests/ui-mobile-smoke.py` from the web root (optionally set `BI_TEST_CHROMIUM` to an existing Chromium executable). It starts a local server using a temporary synthetic SQLite database, never the production database or credentials. The smoke test verifies role navigation, admin profile editing, associate call drafting and completion, IST callbacks and the mobile layout at 320/390/768 pixels plus desktop at 1440 pixels. Node 22 is the production target; live provider and physical-device acceptance remain separate.

## v0.7.1 — integration readiness and daily exports

- Admin Settings now includes a read-only **Integration centre**. It checks server configuration (not secret values), the active database connection, optional Realtime schema objects and Web Push dependency, and counts queued/accepted/delivered/failed/uncertain emails, pending provider jobs, transcription jobs and users missing email addresses. A configured provider is not a verified provider.
- Run the following from the web project root to check local configuration without revealing any credentials:

~~~cmd
npm run env:check
npm run db:check
npm test
~~~

- Use the existing Vercel project settings to retain all working credentials. No new production environment variables are required. Missing optional features are explicitly distinguished from invalid or missing configuration. Setting up integration credentials remains separate from the actual delivery and provider verification.
- My/Team productivity includes an authenticated, date-scoped CSV download. Associates see only their own rows, TLs their team's rows, managers/admins the authorized organization rows. Exports contain operational counters and submission state, not free-text notes, session identifiers, or current device signals. Spreadsheet formulas are escaped.
- The optional Web Push dependency tree is now represented in the lockfile; a clean npm install is supported. Node 22 remains the production target.
- No database schema change in v0.7.1. Existing v0.7.0 data, account credentials, email queues, recording storage and mobile source remain unchanged. This update does not activate paid integrations or change scheduled jobs. Full live acceptance still requires access to the actual Vercel and Supabase projects, and an authorized test of provider delivery.
- The exposed historical Brevo key should be revoked/rotated in Brevo; update its existing Vercel Secret through the dashboard. Do not paste new API keys into GitHub, reports or chat.

## Upgrade the current Windows project

1. Back up your existing Supabase database using an approved secure backup process. Stop the local server. Preserve `.env`, official CA files and data backups. Extract the ZIP contents directly into `C:\CURRENT-PROJECTS\BISales`.
2. From Windows CMD:

```cmd
cd /d C:\CURRENT-PROJECTS\BISales
npm install
npm test
npm run db:migrate
npm run db:check
```

The final check should show **All 39 BI Sales tables are present.** Four new additive tables (`work_sessions`, `employee_availability`, `daily_workdays`, `incentive_awards`) and indexes are created. The optional Realtime setup creates a separate 40th table. Do not run `db:init` again for an existing administrator. The existing local `.env` must select PostgreSQL and have a working verified TLS connection before migration. Existing passwords and data are not reset. If a migration fails, do not deploy until fixed. No SQLite fallback in Vercel.

3. Check `git check-ignore -v .env` and `git status`. Never commit `.env`, API keys, database dumps or recordings. `npm install` generates/updates the lockfile. Push the reviewed source and lockfile:

```cmd
git add .
git status
git commit -m "BI Sales v0.8.1 - Employee onboarding email"
git push origin main
```

4. Vercel: existing project, Other framework, public output, npm install, Node 22, root `./`, function region `dub1`. Existing 7 environment variables are enough for the core app. Verify `https://bi-sales.vercel.app/api/health` returns version 0.8.1, then test login with admin and associate accounts. Do not add permanent administrator credentials.

## v0.7.0 productivity changes

- **My Sales Desk:** availability buttons (Available, On break, Busy, Off duty), recent device signals and cross-device open-call change warning. Server state is shared; a form in progress is not overwritten. Reload the sales desk to resume a changed call after reviewing the warning.
- **My productivity / Team productivity:** date selector, current device signal, daily connected-customer target, completed attempts, documented data events, open calls, daily report status, employee comparison, hourly completion counts, activity timeline, login/logout session history and monthly performance calendar. Managers and TLs can review team records within scope; associates can review only their own. Auditors retain their quality-audit screens and do not receive productivity access.
- **Daily submission:** notes plus server-calculated counters; a pending call prevents submission. Further calls flag the report for an update. Current default is 30 distinct completed connected customers, not 30 repeated calls. Historical target values are only available after recording began; do not infer missing history.
- **Incentives:** supervisors with ADMIN/MANAGER role can approve one positive incentive per employee/day, with a reason. Approval is not a payout, and there is no automatic financial award policy. Existing commission and payout modules remain unchanged.
- **Presence semantics:** browser sends an authenticated heartbeat every 45 seconds when visible. The recent-device count includes valid sessions seen in the preceding 120 seconds. Browser backgrounding or a network issue can remove this signal. Explicit sign-out timestamps are distinguished from expiry/revocation and lack of signal. No keystroke, screen or GPS monitoring; do not equate online time with attendance or working time. Older pre-upgrade sessions are first-observed on heartbeat; historic logins are not backfilled into session spans.
- **Alerts:** dashboard shows incomplete records over 30 minutes and zero completed calls/data entries; scheduled processing queues deduplicated employee/supervisor emails and portal alerts for overdue records. Prior weekday performance summaries and missing-submission review emails respect approved exceptions. Current cron is still daily, with a nine-email drain limit; backlog is persistent. Use an appropriate commercial Vercel plan and shorter schedules (and monitor queue capacity) for timely operation at scale. Manual admin processing remains available. No automatic disciplinary action.
- **Sync:** dashboard and desk polling remains eight seconds; productivity overview 12 seconds, safe list refresh and notification count 15 seconds, heartbeat 45 seconds. Optional Realtime adds refresh-only signals for relevant CRM events, previous/new lead owners, reviewers, session changes and notification insert/read updates. Private channel setup and live acceptance remain required. Refreshes preserve forms and filters. Session revocation is recognized on the next authenticated check; individual logout affects only its own session.
- **Storage:** production data and session records remain server-side in PostgreSQL. No local storage of business records is introduced. Existing PWA and Flutter source are retained; Flutter did not receive a new productivity screen in this block.

### Acceptance checklist
1. Run `npm test` (71 tests); apply the migration and check all 39 core tables before deployment.
2. On Vercel check `/api/health` reports `0.8.1`. Open admin and associate sessions in separate browser profiles/devices.
3. Associate sets On break. Supervisor sees the change automatically. Sign in on a second device and verify two recent signals; log out there and verify history, not a guessed logout on the first device.
4. Complete two connected calls to one customer: daily distinct target increments once; hourly completed attempts count twice. Open a call and try daily submission (blocked), complete it, submit notes, and confirm supervisor detail view and calendar.
5. Assign or reassign a lead, change a tag and mark notifications read. Verify the other session updates without losing entered form content. Use `scripts/realtime.sql` and the two optional public Realtime variables below for event-driven refresh; fallback polling is not push.
6. Test Brevo scheduled queue and recipient delivery. Verify an approved absence is not treated as a missed daily target. The dashboard's zero-activity flags require managerial review.

### Test scope and limitations
The earlier v0.7.0 release had 71 Node tests passing on Node 22.16.0; this v0.7.1 update passed 77 tests on Node 24.24.0 (Node 22 remains the supported production runtime), including HTTP integration, cross-device session tests, scoped reports, prior-schema upgrade and deduplication. Chromium direct navigation and the intercepted test origin were blocked by environment policy, so rendered browser acceptance was not completed. Real Supabase PostgreSQL execution, Realtime SQL authorization/socket joins, production Vercel and live Brevo delivery have not been tested in this release. Provider-dependent cloud telephony remains unchanged. No load or security audit was performed. See `docs/backend-test-results.txt` and `docs/ui-test-results.txt`.

## What was added and what is still pending

| Area | Implemented in this build | Remaining |
|---|---|---|
| 06 Sales desk | Number pad, direct call flow, quick tag catalogue, customer history within call, outcome guidance, server drafts and targets | Device/production browser acceptance; native cellular recording is not automatic |
| 07 Management | Command centre, pending audits, overdue callbacks, open calls, sales and target metrics; optional scoped private Supabase Broadcast invalidation with polling fallback | Apply optional SQL and verify two live browser sessions, load/fan-out testing |
| 08 Calling | Existing Exotel adapter, bounded DB-claimed provider job; serverless mono transcription processing; existing consented recording uploads and playback | Provider account, live call, recordings, Hindi/English accuracy; dual-channel FFmpeg requires persistent worker; no live supervisor audio/hold/transfer |
| 09 Quality | Audit assignment, coaching, scorecards and optional AI-assisted evidence review | Automatic sampling, customizable scorecards, disputes and full provider validation |
| 10 Alerts | Existing Brevo, approval exceptions, server-backed optional Web Push subscriptions, protected scheduled processing | Browser/device permission and provider testing, faster cron for production, WhatsApp API not added |
| 11 Revenue | Verified project receipts, duplicate/overpayment protection, balance, handover notes/status | Payment gateway/bank reconciliation, receipt-based commission policy, quotations and statements not completed |
| 12 UI/PWA | Official brand, purple UI refinements, install button/banner, web manifest, 192/512 icons, service worker, offline error page | Native browser install/device acceptance and complete UI audit |
| 13 Security | Scope checks, migration indexes, private realtime invalidation, bounded provider queue, push endpoint allowlist, no local business data cache | Independent security review, live PostgreSQL, load/backup restore tests and private object storage for large recordings |
| 14 Flutter | Native associate companion source under `mobile/` | SDK, platform generation, analyze/build/signing and real device tests; managers remain on web, no APK bundled |

## Install the web app (no Flutter needed)

Open the deployed HTTPS portal in Chrome or Edge on desktop or Chrome on Android. When supported, the portal shows an Install BI Sales banner. Tap Install, then approve the browser's native prompt. The browser handles installation and creates the app icon; it cannot be installed silently. If the event is unavailable, the install control provides browser-menu instructions. On iOS Safari use Share → Add to Home Screen. This is a PWA, not an APK. The service worker is network-only and does not intentionally cache CRM records, sessions or recordings; it shows an offline reconnect page instead of saving unsent business data locally. Browser/OS may keep ordinary static asset caches. Test the native install prompt on a real browser: headless automated tests only exercised the consent flow with a mock.

## Required existing production variables

| Key | Type / value |
|---|---|
| BI_DATABASE_MODE | Config: postgres |
| DATABASE_URL | Secret: working Supabase transaction pooler URL, port 6543, verified TLS |
| BI_PG_CA_BASE64 | Config: official CA Base64 (keep working value) |
| BREVO_API_KEY | Secret: rotated, valid key |
| BREVO_SENDER_EMAIL | Config: verified sender address |
| BREVO_SENDER_NAME | Config: Bharat Infotechs |
| CRON_SECRET | Secret: existing secure random secret |

No new mandatory variables. Do not use `BI_PG_CA_FILE` on Vercel if the inline CA is already working. Production uses the existing private PostgreSQL schema and cookie sessions, not Supabase Auth.

## Optional Supabase Realtime (Phase 07)

Read `scripts/realtime.sql` before applying it. Use the **same Supabase project** as the database. In Supabase SQL Editor run the full file again as database owner (even if the v0.6.0 script was already applied) after the base migration. It creates a capability topic table tied to active server sessions, a scoped Realtime authorization policy, and a trigger that emits only `{}` refresh messages to authorized session topics. No customer records are sent over the socket. The browser must re-fetch the permission-checked API. Topic secrets expire after 15 minutes and session deletion stops future broadcasts. Existing broad Realtime policies in your project must be reviewed; do not add public data table permissions or grant access to the private CRM schema. The public legacy anon JWT is intentionally exposed to the browser, not a service-role credential. If the project does not offer legacy anon JWT or private channel joins reject it, keep fallback polling until the authentication setup is verified.

Vercel optional Config variables:
- `BI_REALTIME_URL=https://unensemlknyquckagzob.supabase.co` (use the project URL shown in your dashboard).
- `BI_REALTIME_ANON_KEY`: that project's **legacy anon public JWT**. Never use a secret/service-role key or JWT signing secret. The adapter rejects other roles or project refs.

Redeploy. The management/associate sync label should say Realtime after a successful private join; otherwise it says Auto-sync. Polling continues every 8 seconds as a recovery mechanism. Open admin and employee in separate browser profiles, complete a FROZEN disposition, check immediate manager counter and filter. Realtime authorization, trigger execution and live socket connection were not tested in the development environment. If needed, disable the optional feature by removing the two environment variables and run `DROP TRIGGER IF EXISTS bi_sales_refresh ON bi_sales.events;` in SQL Editor. Do not delete base CRM data.

## Optional background Web Push (Phase 10)

`npm install` installs the optional `web-push` dependency where available. Generate VAPID keys locally:

```cmd
npm run push:keys
```

Enter `BI_PUSH_PUBLIC_KEY` (Config) and `BI_PUSH_PRIVATE_KEY` (Secret) in Vercel. `BI_PUSH_SUBJECT=mailto:infotechsbharat@gmail.com` is the default and may be omitted. Never commit the private key. Users must enable background alerts in Settings and grant the browser permission. Browser support and, on iOS, a home-screen-installed PWA may be required. Only generic notifications are shown, not customer names or sensitive notes. Push subscriptions are stored on the server, removed on sign-out/password resets, and disabled users are not sent alerts. The admin Settings page has a process-push-queue button. The default daily schedule is intentionally limited; faster alerts require a supported plan and suitable schedule. Push provider delivery and dependency installation were not verified here.

## Optional Exotel and OpenAI (Phases 08–09)

Existing account credentials are **not** embedded. Configure only after commercial calling and consent requirements are met:
- `EXOTEL_ENABLED=true` (Config), `EXOTEL_SID`, `EXOTEL_KEY`, `EXOTEL_TOKEN` (Secret), `EXOTEL_CALLER_ID` (Config), optional `EXOTEL_HOST` (default api.in.exotel.com).
- `TRANSCRIPTION_ENABLED=true` (Config), `OPENAI_API_KEY` (Secret). Default model `gpt-transcribe`; optional `TRANSCRIPTION_MODEL`. Leave `TRANSCRIPTION_SPLIT_STEREO=false` on Vercel. Speaker separation for dual channels uses the existing FFmpeg worker on persistent compute and verified channel roles; mono audio does not claim speaker identity automatically.
- `AI_INSIGHTS_ENABLED=true` (Config), same `OPENAI_API_KEY`; optional `AI_INSIGHTS_MODEL` default `gpt-5-mini`. Completed call detail offers an explicit authorization checkbox, review summary, suggested classification, objections, evidence and quality review points. Suggestions are not automatically applied to records or employee evaluations. External processing can incur costs; only submit authorized customer data.

Admin Settings: Process one provider job. Protected scheduled provider job handles one due sync or transcription per invocation. Serverless transcription requests are time-bounded; long audio and dual-channel processing may require persistent workers. Do not enable paid integrations until accounts, permissions and pricing have been checked. No actual provider requests were made during this release test.

## Scheduled jobs

Included `vercel.json` defines daily 09:00 IST email, 09:15 IST push, 09:30 IST provider schedules (UTC configuration). These are best-effort timing, not exact delivery promises. With the current daily schedules, closed-browser push and automated call sync are not instant. For business use, select an appropriate commercial Vercel plan and configure more frequent, bounded jobs with monitoring. All endpoints require `CRON_SECRET`. Disabled optional integrations return safely. Manual controls are available to admins.

## Production acceptance (not yet verified)

- Health and login (admin, manager/TL, auditor, associate); password recovery; actual Brevo security email.
- Associate direct call → choose FROZEN → save notes → upload authorized audio → complete. Reopen another device to confirm server persistence. Admin checks counter and same customer in FROZEN filter. Confirm duplicate records and cross-team access are blocked.
- Install on Android/desktop; launch standalone, sign in, verify no offline data entry; test iOS add-to-home-screen if used.
- Create a custom tag; verify it appears in associate call workspace; approve a workday exception and confirm the alert checker skips that day.
- Assign completed call to an auditor; verify playback, audit/coaching, and role restrictions. Record a verified partial client receipt, reject duplicate/overpayment, record handover. Existing commission policy is unchanged.
- Test optional Realtime, push, provider jobs, actual audio transcription and AI suggestions only after configuration. Validate Supabase backup restore, load, RLS, permissions, scheduled job throughput and security before large-team rollout.

## Verification and limitations

Local Node.js 22 regression and integration tests exercise the SQLite test backend plus mocked providers/configuration and frontend template contracts. `docs/backend-test-results.txt` is the current test output. Browser smoke navigation was blocked by the testing environment (ERR_BLOCKED_BY_ADMINISTRATOR); no screenshot, browser installation or production Vercel success is claimed. PostgreSQL migration, live Supabase Realtime, optional Web Push dependency/provider, Exotel, OpenAI, real Brevo delivery, Flutter analysis/build and production scale tests have not been executed. See `mobile/README.md` for the separate native source setup. Prior release docs are historical.
