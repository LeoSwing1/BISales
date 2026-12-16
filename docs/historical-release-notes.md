
## v0.4.4 — Vercel certificate configuration fix

This release adds BI_PG_CA_BASE64, a Base64 representation of the official public Supabase CA certificate. It replaces BI_PG_CA_FILE on Vercel and avoids depending on the function's working directory or certificate bundling. Local BI_PG_CA_FILE remains supported. Certificate and hostname verification remain enabled. No schema changes.

From Windows CMD at the project root, run:

```cmd
node -e "process.stdout.write(require('node:fs').readFileSync('certs/prod-ca-2021.crt').toString('base64'))" | clip
```

In Vercel production environment variables, add BI_PG_CA_BASE64 as Config and paste clipboard as value. Remove BI_PG_CA_FILE from Vercel only. Leave DATABASE_URL, BI_DATABASE_MODE and Brevo variables unchanged. Keep your local .env and certificate. Push v0.4.4 and redeploy, then test /api/health and login. Do not disable TLS or upload private keys. Tests validate certificate parsing and configuration, not live Supabase or Vercel connectivity.

# v0.4.2 deployment update

For Vercel and Supabase, follow **VERCEL-SETUP.txt** before the older local setup instructions below. Cloud startup no longer creates an admin or runs migrations. Run `npm run db:init` once locally with a verified database connection.

# Supabase database update — v0.4.1

Start with [SUPABASE-SETUP.txt](SUPABASE-SETUP.txt) for the provided project endpoint, Windows CMD instructions, fresh-install and existing-data migration paths. Both shared-pooler modes are supported at the adapter level using transaction-local schema selection; prefer session mode for this persistent server. The new `npm run db:check` command is read-only. Explicit PostgreSQL mode will stop rather than fall back to local SQLite. Remote TLS always verifies the certificate; optionally set `BI_PG_CA_FILE`. No password is packaged.

Verification: 30 automated tests passed (24 existing SQLite workflows and 6 new configuration/transaction mock tests). PostgreSQL connection and SQL execution against Supabase remain unverified pending your real database password and driver installation. No remote changes were made. The Phase 04 documentation below describes the retained features.

# BI Sales — Phase 04 (v0.4.0)

Standalone Bharat Infotechs sales operations web application. This is a complete cumulative upgrade from Phase 03; no OPDesk or Flutter dependency. Default startup remains zero-npm-dependency SQLite on Node.js 22.13+.

## Upgrade (Windows CMD)

1. Stop the old server with Ctrl+C. Back up the **entire existing data directory** and `.env` while the server is stopped. Retain WAL/SHM files if present. Do not replace these with an empty database.
2. Extract this archive into the existing project root (not an extra nested folder). Replace application files only. `.env` is not shipped.
3. `cd /d C:\CURRENT-PROJECTS\bi-sales` then `npm test` and `npm start`. Open the URL printed by the server and press Ctrl+F5. The sidebar should say Phase 04 • v0.4.0.
4. Existing SQLite tables are unchanged; eight new tables are created on startup. No migration command is required for an existing SQLite installation. See the earlier setup section for first-time installation.

## New screens and workflow

- **Campaigns:** manager/TL creates team-specific campaign with objective and calling script. Open a lead in the same team, assign a campaign in its Campaign & research panel. Paused campaigns are excluded from the calling queue and call initiation is rejected. An immutable copy of the script is attached to each new call. Campaign counts respect the viewer's scope. Assign campaigns individually; existing bulk lead allocation still works.
- **Procurement:** structured form with business identity, service checkboxes, source reference, contact role, verification, research notes and contact clearance. Phone duplicates are rejected. Unverified leads cannot be called through the queue. Manager/TL can verify an existing structured intake from its lead page; ordinary lead editing cannot bypass blocked structured intake clearance. A public listing alone is not authorization to call. The basic Lead Studio and CSV import remain available for legacy workflows.
- **Call workspace:** campaign script stays visible during call, original manual notes/dispositions remain separate from AI transcripts. Manual sync now resets the polling retry schedule for unresolved provider calls. Provider calls and private recording retrieval are still optional and require live Exotel credentials. Device dialer mode does not capture phone audio automatically.
- **Quality coaching:** existing numeric audit scorecard is unchanged. Reviewers can separately assign coaching or a critical error with category and corrective feedback. Associate acknowledges with an action plan; reviewer closes. Critical flag does not automatically alter numeric score. Access is limited by existing call scope.
- **Speaker review:** reviewers assign transcript speaker labels to CUSTOMER, ASSOCIATE or UNKNOWN after listening. The UI displays separate role sections without altering original AI segments or manual voice notes. Default model remains `gpt-transcribe`; for genuinely dual-channel recordings set `TRANSCRIPTION_SPLIT_STEREO=true` with FFmpeg installed. A single unidentified speaker cannot be assigned a role through the review form. Legacy `gpt-4o-transcribe-diarize` compatibility exists but is deprecated (OpenAI shutdown announced for 2027-02-26); use the dual-channel workflow for new integrations. Actual Hindi/English accuracy and channel mapping must be validated using consented recordings. Transcription remains opt-in per recording and disabled by default to prevent charges.
- **Communications:** open any lead → Communications. Save consented email/WhatsApp drafts, copy to an approved business channel, then record an external send reference. No provider send, WhatsApp API, Brevo API or delivery confirmation is enabled in this build. Blocked contacts cannot receive new drafts. A recorded send is a user assertion, not a provider receipt.
- **Commissions:** scoped monthly leaderboard from verified sales; full commission payout ledger and CSV export (most recent 500 sales). Manager confirms actual external payout and records payment reference. Duplicate payout per sale rejected. Partial payouts and payment transfer are not implemented.

## Shared deployment preparation (not a deployed service)

The persistent Node server requires a long-running host; it is not a Vercel serverless app. New PostgreSQL tables and migration ordering are included. PostgreSQL and Docker were not live tested in this environment.

For cloud deployment use an HTTPS-enabled persistent container/VM host and a private PostgreSQL/Supabase database. Set `DATABASE_URL` (TLS), `HOST=0.0.0.0`, `PORT` as required by the host, `COOKIE_SECURE=true`, and initial `BI_ADMIN_PASSWORD` only on first boot. Supply credentials in the host's secret manager; remove bootstrap password after creating the first admin. Do not expose the `bi_sales` schema through public Supabase APIs. Do not set `COOKIE_SECURE=true` for plain HTTP local testing. Keep exactly one worker enabled initially. Do not expose the SQLite instance or use an ephemeral disk for business data.

Dockerfile provided: `docker build -t bi-sales:0.4.0 .`; use environment file with secrets kept outside the image, bind-mount persistent data only for local SQLite mode, and put HTTPS in front of the server. For example local Docker SQLite pilot (not production): `docker run --rm -p 127.0.0.1:3000:3000 --env-file .env -e HOST=0.0.0.0 -e COOKIE_SECURE=false -v bi-sales-data:/app/data bi-sales:0.4.0`. Check `/api/health` for database liveness. Cloud migration uses the existing `npm migrate:postgres` script (see detailed earlier notes); first run Phase 04 on the SQLite source, stop it, copy a verified backup, then inspect and migrate to a completely empty PostgreSQL destination. Never bootstrap an admin in the target before migrating an existing database.

Before production: verify actual cloud DB integration, TLS, database restore, multi-user load, worker/provider behavior, data retention, contact permissions, recordings and external provider onboarding. Current audio storage is database-backed and limited to 12 MB per file; external object storage and large-team load testing remain future work.

## Verification

24/24 backend integration tests pass with isolated SQLite fixtures (16 inherited checks plus 8 new workflow checks). Real browser DOM rendered through a test transport to a real isolated backend; direct browser navigation remains restricted in the test environment. 16 sidebar destinations rendered; campaign creation, procurement, lead assignment, manual calling/disposition and HOT pipeline tested. No uncaught browser errors in the smoke test, no horizontal overflow at 390px on the dashboard. Test data not included in the archive. Phase 03 to Phase 04 additive migration smoke test preserved an existing administrator and lead, with new schema available. No paid provider request or live customer message made. See tests/workflow.test.mjs.

---

## Earlier release documentation (historical; Phase 04 notes above take precedence)

# BI Sales — Bharat Infotechs

Version 0.2.0 | Phase 02 | Standalone responsive web application

BI Sales is a functional single-server pilot for a sales team. It is intentionally independent of OPDesk. No Flutter app, OPDesk integration, sample users/leads, or required paid APIs are included. SQLite is the default; PostgreSQL is optional. The first administrator is created with your own password. All actual sales records persist in the local database.

## Windows CMD — first run

Requires Node.js 22.13 or later (the built-in SQLite module may print an experimental warning in Node 22). Extract the archive into a new folder, e.g. `C:\CURRENT-PROJECTS\bi-sales`. The archive contains the project files at its root.

```cmd
cd /d C:\CURRENT-PROJECTS\bi-sales
node -v
copy .env.example .env
notepad .env
```

Set `BI_ADMIN_PASSWORD` to your own unique 12–128 character password, save and close Notepad. The default username is `admin`. Then:

```cmd
npm start
```

Open http://127.0.0.1:3000 in your browser. No `npm install` is required. On subsequent starts, use `npm start` or double-click `start.cmd`. After the initial administrator is created, remove `BI_ADMIN_PASSWORD` from `.env`. Do not delete `data/sales.db`; it holds your data. To change the port, set `PORT` in `.env`.

## Upgrade from Phase 01 (do not reset your data)

1. Stop the existing server (Ctrl+C). Back up `.env` and the entire `data` directory to a separate secure location.
2. Extract this complete ZIP into the existing project root, replacing the program files. It contains no `.env`, database, credentials or real customer data. Do not replace your existing `.env` with `.env.example`.
3. Run `npm start`. Additive schema changes are applied automatically; existing users/passwords/leads/calls remain.
4. Run `npm test` for isolated SQLite verification. If you have set DATABASE_URL in Windows environment, clear it first (`set DATABASE_URL=`) before running tests; the tests are SQLite-only.

## Phase 02 workflows

- Allocation: select up to 200 visible leads and 50 active associates; least-loaded assignment uses current open lead counts. DNC, closed, pending sale and open-call leads are skipped. Team scope is enforced.
- Follow-ups: due reminders are stored idempotently, with read state, and disappear when the lead is rescheduled or blocked. The inbox is in-app only (no external email or SMS).
- Reports: today/this week (Monday start)/this month, IST; call counts, connected/completed counts, recorded duration, latest QA score by call, reviewer audit counts and unique calls, verified sales and estimated commission. Monthly targets are configurable by manager/admin/TL. Reports use current user team membership and call/sale team snapshots; historical transfers require additional reporting logic. Export CSV opens in Excel and escapes formula-like values.
- Sales: approval value and commission rate are recorded in integer paise and basis points. Duplicate sale approval is blocked. The prior status-only approval API remains compatible but is not a verified financial record. Estimates are not cash collected, payroll or automatically payable commissions.
- Cloud calls: one worker polls persisted pending jobs, up to four per tick, retries with backoff (maximum 30 attempts). Existing calls are recovered on start. Manual sync remains available after retry exhaustion. Actual call completion, provider recording URL and audio formats must be tested against your account. No live listen-in or webhook endpoint yet. Provider status refresh does not overwrite draft notes.

## Optional PostgreSQL / Supabase migration

The runtime can connect to a PostgreSQL database using `DATABASE_URL`; if configured it will not silently fall back to SQLite. PostgreSQL SQL lives in `schema.postgres.sql` under private `bi_sales` schema. Use a dedicated database and a server-side account with permission to create that schema. Do not expose the schema through Supabase's public Data API. Use the direct or session-pooler connection string (recommended) or the transaction pooler with TLS; never place credentials in client JavaScript. A single persistent Node server and worker is the supported architecture; serverless Vercel is not suitable unchanged.

Install the optional driver (internet required):

```cmd
npm install pg
```

First upgrade the SQLite database using Phase 04 or later, then stop the server. Back up `data`. With `DATABASE_URL` blank, inspect the existing database:

```cmd
npm run migrate:postgres -- data\sales.db --inspect
```

Set `DATABASE_URL` in `.env` to the Supabase PostgreSQL connection URL. **Do not start the server before migration** (startup can create an admin in the destination). Then run:

```cmd
npm run migrate:postgres -- data\sales.db --apply
npm start
```

Migration rejects non-empty destination tables, copies records inside a transaction, verifies table counts, preserves IDs and resets identity sequences. Session tokens are intentionally not migrated; users sign in again. Source is read-only. The `--apply` path and PostgreSQL runtime could not be exercised in this environment: no PostgreSQL server or installable `pg` driver was available. Test against a separate staging database before migration. The `--inspect` path is safe to run locally. For shared access, deploy on a persistent Node host behind HTTPS with secure cookies, restricted network access and protected backups. Keep exactly one worker; cloud integration and production scale remain unverified.

## Optional AI transcription

In `.env`, set `TRANSCRIPTION_ENABLED=true` and `OPENAI_API_KEY` only after receiving permission to send consented recordings to an external AI provider and reviewing the provider's data handling and charges. Default model is `gpt-transcribe`, which transcribes in the original language; Hindi/English accuracy has not been measured. For verified dual-channel recordings, install ffmpeg/ffprobe and set `TRANSCRIPTION_SPLIT_STEREO=true`; stereo channels are transcribed independently as Channel 1/2, with reviewer verification required for customer/associate mapping. Mono audio is labeled Unidentified by default. The optional legacy `gpt-4o-transcribe-diarize` setting is supported for compatibility only; OpenAI documents its shutdown on February 26, 2027. Do not rely on it long term. Dual-channel separation produces separate text, not an interleaved timeline. No fabricated role labels are used. A completed call must have a consented audio attachment and a separately authorized transcription request. A persisted queue runs in the server and retains completed/failed status. AI text does not change disposition, QA score or lead classification. No external AI API request was made in testing.

Official transcription docs: https://developers.openai.com/api/docs/guides/speech-to-text

## First working session

1. Sign in as admin. Open Team & users, create a team and create a manager, TL, auditor and associate as needed. Team membership is mandatory for TL, auditor and associate. Use unique temporary passwords and ask each user to change theirs from Settings. Admin can disable other users or reset passwords, revoking their sessions.
2. Open Lead Studio. Create leads or import CSV; `lead-import-template.csv` contains headers. For Excel/Google Forms, export to CSV first. Use approved contact data only. Verify the contact's calling eligibility and source before enabling calls. Phone numbers are normalized and globally unique.
3. Assign leads to an owner or team. Associates see their own leads; TLs and auditors see their assigned team; managers/admin see all. Associates can add their own leads. Auditors cannot edit leads or initiate calls.
4. Sign in as an associate. Open a lead, choose Manual / device dialer, start a call record, then click Open phone dialer. On desktop a compatible dialer handler is needed; otherwise dial on the phone and log the attempt. The platform cannot control calls made outside it. Record the actual customer and associate statements in the separate live notes fields. Save notes before refreshing/navigating. You can update customer contact, budget and requirement fields while the call is open.
5. After the call, complete the disposition. Connected calls require both voice notes and lead classification. All unsuccessful attempts require remarks. The backend prevents another open call until disposition is saved, including across tabs and page refresh. A contact marked DNC/wrong number is blocked from future portal calls. Manual call duration is self-reported, not carrier-verified. Follow-ups appear on the dashboard, including overdue items.
6. If a recording was made with appropriate prior disclosure/permission, attach the audio (up to 12 MB, supported audio formats). The server prevents overwriting attached recordings. Audio is private, access-controlled and supports browser range requests. In manual mode this is an upload, not automatic recording.
7. Sign in as auditor or TL. Open the Audit queue and select a completed team call. Review notes and audio if present; submit the 100-point audit, quality tags and remarks. Timestamp comments support @username mentions; eligible recipients get in-app notifications. A reviewer cannot audit their own call. Filter call history by outcome or disposition/audit tag. Filter lead studio by status, search text and exact tag.
8. Mark a connected lead SALE_PENDING via disposition. Manager/admin selects Record verified sale in the lead profile, enters the verified project value, commission rate and agreement/payment reference. This records an approved commercial value, not actual cash collection or payout. Legacy Phase 01 SALE statuses have no financial amount until a manager records one.

## Optional Exotel cloud calling (not enabled by default)

This release includes a server-side adapter for Exotel's Connect Two Numbers and Call Details APIs. It has NOT been tested against a live account and is not a claim of approved/operational telecom service. Use only a provider-approved commercial calling account and registered agent/customer numbers as applicable. Do not use an ordinary transactional configuration to bypass commercial calling requirements.

Official references:
- https://developer.exotel.com/docs/voice-v1/api-reference/connect-two-numbers
- https://developer.exotel.com/docs/voice-v1/api-reference/call-details

In `.env`, set `EXOTEL_HOST` to the actual approved cluster (`api.in.exotel.com` or `api.exotel.com`), `EXOTEL_SID`, `EXOTEL_KEY`, `EXOTEL_TOKEN`, and `EXOTEL_CALLER_ID`. Only after account approval and testing, set `EXOTEL_ENABLED=true` and restart. Add each agent's registered phone when creating the user. The Exotel mode rings the agent first, then the customer. The recording toggle defaults to off and should only be enabled when appropriate prior recording disclosure/permission is documented. Use a provider-approved notice/consent flow before recording; the checkbox by itself is not a legal consent mechanism.

The call SID and provider status are retained. After a call, the persistent worker polls call details and attempts to cache consented recordings; **Sync provider status** is a manual fallback. Calls stay locked until disposition is completed. Details may be delayed; retry status sync, not the outbound call. If the initial request is uncertain, the portal leaves the record open; check the provider dashboard before completing it. For consented recordings, sync attempts to download audio from allowlisted HTTPS storage hosts (Exotel recordings or AWS S3), capped at 12 MB. If the provider URL is private/expired/unsupported, download via the approved provider interface and upload manually. The provider adapter has no automatic webhook reconciliation, live browser softphone, inbound call capture or live listen-in yet. Audio playback is after the call. AI transcription is optional in Phase 02; see below. Manual notes remain independently required.

## Data, hosting and expansion

- Node HTTP + SQLite (WAL, indexed tables), vanilla HTML/CSS/JS; no application package dependencies. Server and UI are separated by JSON APIs. The app is not tied to OPDesk, Flutter or a third-party account.
- Default binding is localhost. This is a local pilot, not a public production deployment. A shared team deployment requires a persistent Node host/volume, HTTPS reverse proxy, `COOKIE_SECURE=true`, backups, monitoring and appropriate access control. Do not expose this HTTP server directly to the public internet. SQLite is appropriate for the first small-team pilot; it is not designed here for multiple app instances or serverless ephemeral storage. This release cannot be deployed to Vercel unchanged. The optional PostgreSQL adapter and migration tool are included. Live PostgreSQL validation, private object storage, multi-instance job leases, centralized rate limiting and operational monitoring are still required before a large production rollout.
- Customer details and audio are stored in the local SQLite database. SQLite is not encrypted at rest by this application. Use encrypted disks/volumes, access-controlled backups, a documented retention/deletion policy, and explicit recording disclosures for agents/customers. Use approved lead sources and follow applicable Indian commercial calling/DND requirements. Automated regulatory/DND checks and retention/deletion workflows are not implemented in this pilot. The `eligible` checkbox records a manual verification, not a registry lookup.
- For backup: stop the service before copying the entire `data` directory to secure storage (includes SQLite WAL/SHM if present). Never publish `.env` or the database. No external lead harvesting or automated spam dialing is provided.
- Later phases: native mobile app, provider webhooks and live supervisor listen-in, verified speaker-role mapping, private object storage, multi-instance worker coordination and large-team load testing.

## Verification

```cmd
npm test
```

The tests start a separate server with a disposable SQLite database, create test accounts, and do not make external calls. Fourteen integration tests passed in the build environment: authentication, role isolation, duplicates/CSV imports, mandatory call logging, notes and dispositions, consented recording upload/range retrieval, audit tags and mentions, sales/DNC, session revocation, manager/TL scope, bulk allocation, verified sales and commission calculation, follow-up reminders, transcription authorization, and concurrent call protection. JavaScript syntax checks passed. Browser end-to-end testing was attempted but the environment's managed Chromium blocked localhost navigation; desktop/mobile rendering and UI workflow are therefore not browser-verified. The live Exotel integration also remains unverified until your credentials and approved account are available.

## Project files

- `server.mjs` — HTTP server, persistence, session authentication, business rules and optional provider adapter
- `public/` — responsive web interface
- `tests/workflow.test.mjs` — backend integration tests
- `.env.example` — environment configuration template
- `start.cmd` — Windows launcher
- `lead-import-template.csv` — CSV headers

## Phase 03 — interface and operational workflow update

Read `START-HERE.txt` first. This is an additive, cumulative release; preserve the existing `.env` and database. No seeded data is included.

- Static first-paint fallback, versioned assets, deferred classic script, visible startup failure/retry, and navigation-level error recovery. The exact cause of any blank page on a user's machine is not known without its console output.
- New command-centre dashboard with role-specific quick actions and first-use onboarding.
- Pipeline board: scoped real lead counts, ten recent cards per classification, and stage filters linking to full Lead Studio.
- Calling queue: only eligible, non-frozen/non-terminal records, excluding future callbacks and leads with open calls. Due callbacks precede other leads. Open next lead is a navigation action, not automatic dialing. The mandatory disposition lock remains server-side.
- Supervisor floor: role-scoped open call records, elapsed portal-record time, provider status and review links; manual refresh. This is not real-time audio monitoring or verified employee availability.
- Live call notes entered in the notes form are copied into the disposition form while typing. Actual talk time remains a separate manually entered field in manual mode.

Verification: 16/16 backend tests passed in Node 22.16. Chromium rendered all 12 linked admin subpages and completed the create-lead / manual call / notes / disposition / HOT pipeline workflow using an isolated API and explicit test transport. A 390px mobile viewport had no document-level horizontal overflow. Direct loopback browser navigation was blocked by environment policy, so the browser test did not verify direct HTTP asset loading or browser cookie transport; HTTP asset checks and backend session tests passed separately. No live telephony, transcription, or PostgreSQL verification was performed. No actual customer was called.

## v0.4.3 — Brevo and minimal Vercel configuration
See VERCEL-SETUP.txt for the current production settings. Secure cookies and a two-connection pool are automatic on Vercel by default; continuous workers do not run there. Brevo is enabled when API key and verified sender email are configured. Manual, explicitly confirmed transactional email sends use the existing communications table. Provider acceptance is not delivery. The 34 local automated tests include mocked provider responses; no real email or cloud connection was tested.
