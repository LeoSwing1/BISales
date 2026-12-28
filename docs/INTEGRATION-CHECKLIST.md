# BI Sales integration verification report and checklist

Administration → **Integration readiness** shows live configuration and queue status.
Credentials never appear there, in this file, or in Git.

## How to read a state

The checklist reports one of five states. The distinction that matters is between
*we have entered the settings* and *we have proven it delivers*.

| State | Meaning | Safe to rely on? |
|---|---|---|
| **Working** | The dependency answered this request. | Yes, for what was actually checked. |
| **Unverified** | Configuration is complete; provider delivery is not yet proven. | **No.** |
| **Configured** | Partially configured; a required piece is still missing. | No. |
| **Failed** | A check that should have succeeded reported an error. | No — act on it. |
| **Disabled** | Intentionally off, or nothing configured. | Not in use. |

Only **Working** is a claim that something answered. A configured provider stays
**Unverified** until you have seen it deliver, because configuration is not delivery.

## Verification status as of this branch

Measured against a local instance on the SQLite test backend. **No provider requests were
made during this work.** Nothing below has been checked against production.

| Integration | State observed locally | Verified against the real provider |
|---|---|---|
| Database | `working` (local SQLite answered) | **No** — PostgreSQL/Supabase not exercised |
| Supabase Realtime | `disabled` (not configured locally) | **No** — socket authorization untested |
| Brevo email | `disabled` (no credentials locally) | **No** — no email sent |
| Web Push | `disabled` | **No** — no device delivery |
| Exotel | `disabled` | **No** — no call placed |
| Transcription | `disabled` | **No** — no audio processed |
| AI review | `disabled` | **No** |
| Scheduled jobs | `disabled` locally; endpoints return 401 without `CRON_SECRET` (verified) | **No** — Vercel cron execution unobserved |

The authorization behaviour of the readiness endpoint itself *was* verified locally:
401 unauthenticated, 403 as an associate, 200 as an administrator, and
`providerRequestsMade: false` in the response.

## Remaining acceptance by area

| Area | Code status | Remaining acceptance |
|---|---|---|
| 06 Employee workspace | Implemented | Sign in as an associate, save a customer with number, name and notes only, reopen My records on a second device; confirm another team cannot access it and a duplicate number is rejected. |
| 07 Synchronization | Optional Realtime adapter and polling | Back up, then apply `scripts/realtime.sql` to the same Supabase project. Set `BI_REALTIME_URL` and `BI_REALTIME_ANON_KEY` (public legacy anon JWT). Redeploy and verify a private channel join and cross-device updates. Polling remains the fallback and is not push. |
| 08 Calling and transcription | Optional provider adapters | Obtain approved Exotel credentials and recording consent; verify a controlled call and recording. Configure OpenAI transcription only with authorization and check Hindi/English accuracy. Manual logging works independently; the portal places no calls. |
| 09 Audit and coaching | Human review and optional AI suggestions | Assign an audit, verify scoring and coaching with scoped accounts; validate AI evidence against the recording before any approval. |
| 10 Notifications | Brevo queue, scheduled jobs, optional Web Push | Verify sender and API key, send a test to the registered admin, check provider delivery events and an employee invitation. Set VAPID keys, subscribe a supported device, test background delivery. Confirm cron execution and queue drain capacity. |
| 11 Finance | Receipt and handover workflows | Verify partial receipt, duplicate rejection, balance and handover on a test sale. Confirm the commission policy and reconcile actual payouts externally. No bank transfer is ever triggered automatically. |
| 12 Mobile | Responsive web and PWA | Test 320–1440 px in a real browser via `scripts/check-mobile-ui.py`, then a physical Android and iOS device for keyboard overlap, safe areas and upload. Installation and notifications both need browser permission. |
| 13 Operations | TLS, session and role checks | Verify production migration, backups and a restore in staging; commission a security review and load testing. Monitor errors, queue failures and cron executions. |
| 14 Flutter | Companion source | Generate platform projects per `mobile/README.md`, run Flutter analyze/tests, sign a build and test on physical devices. No APK is bundled. |

## Safe rollout

1. Back up Supabase and confirm the restore path before any production change. Run
   `npm ci`, `npm test` and `npm run db:check` with the approved environment.
2. In Vercel, verify production environment settings per `docs/ENVIRONMENT-CHECKLIST.md`
   and redeploy after changes. Keep `DATABASE_URL`, `BREVO_API_KEY`, `CRON_SECRET`, the
   VAPID private key and provider tokens as Secrets. Use verified TLS; never disable it.
3. Use separate administrator, associate and auditor sessions for acceptance. Use test
   customers, and obtain consent for any audio or external processing.
4. Record the actual result and date in your deployment log. A successful build does not
   verify provider delivery, and this checklist reporting *Unverified* is the system
   telling you the truth rather than a defect.
