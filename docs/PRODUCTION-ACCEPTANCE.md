# BI Sales production acceptance

Run `npm ci`, `npm test` and `npm run verify:acceptance` from the repository root.
The acceptance command runs isolated local tests in priority order. Shared workflow
fixtures run together and their results are reused. A passing command does not
verify production delivery, real devices, or a provider account.

## Evidence and remaining acceptance

| Priority | Local evidence | Production acceptance still required |
|---|---|---|
| 1 | Admin activity and session history tested across two teams | Sign in as admin and compare actions from two test teams. |
| 2 | Manager/TL reads, review lists, reports, assignments and team-specific summaries tested | Assign each manager a team in Team & users, then check both teams with separate sessions. Unassigned managers have no team access. |
| 3 | Login audit, session and approximate network location parsing tested | Check a real Vercel sign-in from two devices. Network location can be unavailable or approximate. |
| 4 | Mock Brevo invitation includes generated username and single-use setup link | Send an approved invitation to a test mailbox; confirm delivery and setup. |
| 5 | Daily summary, alert deduplication and team-scoped totals tested locally | Check Vercel cron execution and Brevo delivery events. Reports cover the previous IST day. |
| 6 | Public key validation and scoped refresh code checked locally | Apply the updated `scripts/realtime.sql` in the correct Supabase project after backup, configure public Realtime settings, and verify two sessions. Polling remains a fallback. |
| 7 | Private upload, chunking and access controls tested with fixture audio | Upload a consented sample from Android and iOS and confirm authorized playback. |
| 8 | Disabled-provider safety tested | Exotel credentials, approved caller ID, consent and a controlled provider test are required. The portal does not initiate calls. |
| 9 | AI response validation and authorization tested | Configure approved processing and compare consented Hindi/English samples against human review. |
| 10 | Queue, push validation and service worker checked locally | Verify Brevo delivery and background push on supported devices. |
| 11 | Receipt limits, duplicate rejection and commission workflow tested | Reconcile a test sale, payment and handover with finance. No bank transfer is triggered. |
| 12 | PWA and navigation tests passed | Run the browser viewport checks and test installation, keyboard and navigation on physical devices. |
| 13 | Authorization, TLS configuration and deployment checks tested | Verify a backup and isolated restore, review production access and run an approved staging load test. |
| 14 | Flutter source and Android permission checks passed | Install Flutter SDK, run analysis and tests, sign builds using organization-controlled keys and test on devices. |

## Production verification procedure

1. Confirm a current backup and an isolated restore target before database changes.
2. Check the deployed version at `/api/health` and run `npm run db:check` in an
   authorized environment. Do not put connection strings or keys in Git.
3. Use test accounts and test customer records. Assign manager and TL accounts to
   their teams. Changing an account's team revokes its sessions.
4. Open Reports → Activity history as admin and each manager. Confirm the manager
   cannot see the other team's records or approve its client reviews.
5. Review Email operations for invitation status and provider delivery events.
   Provider acceptance alone does not establish inbox delivery. Check Vercel
   scheduled execution logs for the daily report.
6. Verify Realtime, recording, AI and push only with approved accounts, consented
   test material and supported devices. Record results and timestamps privately.

The configured Vercel email schedule is 03:30 UTC (09:00 IST). Push and provider
jobs are currently scheduled daily. Time-sensitive delivery and provider queue
throughput require a suitably frequent authorized scheduler. Vercel plan limits
apply. Never invoke a production job endpoint as a harmless health probe.

## Scheduled job and delivery evidence

Open **Administration → Integration readiness → Scheduled job history**.
Authenticated scheduled endpoint runs and manual admin runs are labelled separately.
A finished run means the handler returned, including when a provider is disabled.
A STARTED entry without a matching finish can indicate an interrupted invocation.
The history begins with this release and cannot reconstruct earlier executions.

The email job checks up to three previously accepted or deferred Brevo messages
with stored references per run. It records matching delivery events without
resending. Use Email operations → Check delivery for a specific message.
A provider DELIVERED event confirms provider-reported delivery, not inbox placement.

The production operator still needs to assign actual manager/team mappings, confirm
a current Supabase backup and apply the Realtime SQL, check Vercel scheduler logs,
and verify provider and device tests using approved test accounts. The app does not
grant access to external providers or sign mobile builds automatically.
