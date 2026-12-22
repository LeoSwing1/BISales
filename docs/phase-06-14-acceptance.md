# BI Sales deployment and acceptance

This release adds quotations, statements, optional receipt-based commission, human AI evidence review, transcription language selection and native customer entry. Local tests use synthetic SQLite data and mocked providers. Production checks remain necessary.

## Upgrade

1. Back up the Supabase database using your approved encrypted backup process. Test restoration into an isolated project before a production rollout. Keep the previous application revision and image available for rollback.
2. Review and merge the development PR into the deployment branch. On the server pull the reviewed revision. Keep .env.server private and unchanged.
3. From the project root run:

```sh
docker compose --env-file .env.server build app
docker compose --env-file .env.server run --rm --no-deps app npm run db:check
docker compose --env-file .env.server run --rm --no-deps app npm run db:migrate
docker compose --env-file .env.server up -d
docker compose --env-file .env.server ps
docker compose --env-file .env.server logs --tail=100 app
```

The migration adds tables and indexes. It does not reset accounts or existing commissions. Do not run db:init on an existing database. For Vercel, run the migration in a trusted environment before deploying the new revision.

## Verify without changing business data

Set BI_VERIFY_URL to the HTTPS origin and run `npm run verify:live`. It checks the public health endpoint. An optional `-- --authenticated` checks login and admin report health using BI_VERIFY_USERNAME and BI_VERIFY_PASSWORD supplied securely through the environment. This creates and then closes a session and may trigger a security email. Never commit these values.

## Acceptance checklist

- Phase 06: In two scoped accounts, save phone, name and notes, update tags and confirm another team cannot read the record.
- Phase 07: Configure the private Supabase Realtime SQL and public anon key as documented in the README. Verify two signed-in sessions receive a tag change. Check the Auto-sync fallback if private joins fail.
- Phase 08: With authorized test numbers and recording consent, verify Exotel status and recording retrieval. Test Hindi, English and mixed audio. Provider credentials and billing require separate configuration.
- Phase 09: Compare generated suggestions with original evidence. A separate reviewer records a decision and notes. Review does not change call scores or classifications automatically.
- Phase 10: Verify the persistent worker or scheduled jobs, Brevo delivery events and Web Push permissions. Check Email operations for report status. Confirm no duplicate report after restarting the worker.
- Phase 11: Create and edit a draft quote, issue it and confirm it is locked. Download a statement. On a test sale choose receipt-based commission and confirm full payout is blocked until collection is complete. Existing sales default to approved-sale commission.
- Phase 12: Test 320px and 390px layouts, browser installation and notification permissions on real Android and iOS devices.
- Phase 13: Review role isolation and session expiry. Run load tests against staging, verify backup restoration and conduct an independent security review before production scale.
- Phase 14: Install Flutter and the platform SDKs. Run flutter analyze and build with BI_SALES_ORIGIN set to your HTTPS portal. Configure release signing securely and test on a physical device.

Application rollback does not reverse database migrations. The new tables are additive. Review database compatibility before reverting the application. Never drop production tables as an automatic rollback step.

## Additional recovery and verification

- For an uncertain Exotel request, a supervisor can link an existing provider SID after checking the provider dashboard. The server verifies the account response, both phone numbers and the creation time. The action never initiates a second call. If provider fields do not match, investigate manually.
- Email operations can requeue a definitively rejected message without a provider ID after the configuration issue is corrected. Uncertain sends require provider-log review first.
- Web Push retries transient failures up to three attempts with a five-minute minimum delay. Expired subscriptions are removed.
- Run `npm run verify:realtime` with the same secure environment variables as the authenticated live check. It creates a temporary login, checks a private join and rejects an unissued topic, then signs out. A login may send a security email. This check does not establish end-to-end event delivery. Verify a real change in two sessions separately.
- The Flutter workspace includes scoped customer search, editing, callback scheduling, inbox and availability controls. Run Flutter analysis and device acceptance on a configured build machine.

## Bounded staging checks

With an approved staging deployment, set `BI_STAGING_URL` to its HTTPS origin and
`BI_STAGING_CONFIRM=yes`, then run `npm run verify:staging`. The default is 20
read-only health requests with concurrency 2. Optional limits are
`BI_STAGING_REQUESTS` (1–100) and `BI_STAGING_CONCURRENCY` (1–10). Results include
latency percentiles, failures and selected response headers. This is a smoke
check and does not replace a penetration test or production capacity study.

## Provider and notification recovery

The native associate client offers Exotel only when the server reports it
configured. A timed-out request leaves its call record open for reconciliation.
A supervisor should verify the provider SID, matching parties and timestamp
before linking it. No automatic redial is performed.

Email retry is limited to definitive provider rejection with no provider ID
and an unchanged active recipient. Investigate uncertain sends in Brevo before
taking action. Push retries are bounded and may result in a duplicate generic
notification if a provider accepted a request before the worker stopped.
