# BI Sales testing checklist

- [ ] Employee edits customer without changing management clearance.
- [ ] Repeat save without changes creates no duplicate activity.
- [ ] Saved customer notes appear in lead activity.
- [ ] Actual conversations appear in conversation history.
- [ ] Employee requests reporting manager from My profile.
- [ ] Admin approves or rejects request in My profile.
- [ ] Manager sees assigned team's records and activity.
- [ ] Admin sees all teams' activity.
- [ ] Verify mobile navigation and forms on a phone.
- [ ] Verify scheduled escalation and Brevo delivery.
- [ ] Verify cross-device Realtime after applying realtime.sql.

Reporting lines require the additive database migration: npm run db:migrate.

- [ ] Lead activity shows stable employee IDs without repeated view entries.
- [ ] Manager/Admin can open permitted employee identity details.
- [ ] Employee ID remains stable when username changes.

- [ ] Manual customer entry updates employee overview and record list.
- [ ] Hot, Warm, Cold, Frozen, Negotiations and Sale counts match saved records.
- [ ] Sale requests remain pending until management approval.
- [ ] Each role lands on its scoped overview with main actions below.

- [ ] Employee can send team messages and read team notices.
- [ ] Manager/TL can post notices and see team lead board.
- [ ] Admin can select a team; other teams cannot read its messages.

## Release verification — role and workflow checklist

The following checks require the deployed environment and separate role accounts.
Local automated tests cover authorization and core data flows. A checked local
test does not establish production delivery or physical-device behavior.

### Access and onboarding
- [ ] Admin sees all teams, integration readiness, database status and email operations.
- [ ] Manager/TL sees only their assigned team and cannot access other teams by URL.
- [ ] QA sees assigned team quality evidence and can propose score corrections.
- [ ] Employee sees their own customers, score and daily target, with no activity-history screen or database settings.
- [ ] Employee requests reporting manager; admin approves or rejects.
- [ ] Preferred profile name saves without changing employee ID, username or audit identity.
- [ ] Invite a test employee and confirm username and activation email arrive in the inbox.
- [ ] Verify password recovery and sign-in security emails with authorized test accounts.

### Customer work
- [ ] Add number, name and notes; verify saved entry in the employee overview and records.
- [ ] Retry an unchanged save and check for duplicate records.
- [ ] Apply quick tags and change Hot, Warm, Cold, Frozen and Negotiation classifications.
- [ ] Verify tags and classification after reopening and on manager/admin accounts.
- [ ] Verify a blocked contact cannot be contacted and clearance changes require approval.
- [ ] Upload a consented recording from a phone and verify protected playback.
- [ ] Verify conversation history and saved notes on the correct customer.
- [ ] Verify team notices and messages across two accounts and enforce team isolation.
- [ ] Verify lead assignment and real-time updates on separate devices.

### Quality and productivity
- [ ] Verify daily targets, unique connected customers and completed attempts.
- [ ] Check open calls and short-call signals against evidence.
- [ ] Verify approved absence days are excluded from scoring.
- [ ] Verify missing audit data leaves the score pending.
- [ ] QA proposes a documented correction; an independent manager approves or rejects.
- [ ] Verify employee sees the approved score and feedback.
- [ ] Review suspected invalid leads manually; duration alone is insufficient evidence.
- [ ] Submit daily reports and verify scheduled escalation and actual inbox delivery.

### Sales and finance
- [ ] Request a sale and verify it appears in the manager's pending approval list.
- [ ] Approve value and commission once; reject duplicate sale approval.
- [ ] Record a verified receipt and check outstanding balance and handover.
- [ ] Record a confirmed external payout once and verify the commission ledger and CSV.
- [ ] Check empty revenue and commission screens before any sale exists.

### Navigation and presentation
- [ ] Check the clock in IST, profile card and sign-out on desktop and mobile.
- [ ] Check the new palette, contrast, keyboard focus and reduced-motion behavior.
- [ ] Verify role-specific decision-tree steps and links to actual screens.
- [ ] Test forms and navigation at 320, 375, 390, 768, 1024 and 1440 px.
- [ ] Verify mobile PWA installation and background push on supported physical devices.

### Deployment and recovery
- [ ] Confirm a current Supabase backup and review migration changes.
- [ ] Run npm run db:migrate against the intended database and npm run db:check.
- [ ] Check /api/health and confirm the expected release version.
- [ ] Confirm Vercel deployment succeeded and inspect runtime errors.
- [ ] Verify Supabase Realtime publication and cross-device synchronization.
- [ ] Verify Vercel cron runs with CRON_SECRET and review email/push delivery records.
- [ ] Test Exotel and transcription with authorized provider test accounts.
- [ ] Perform a restore rehearsal and load/security testing in an isolated environment.
- [ ] Build and sign Flutter releases and test on physical Android/iOS devices.

## 0.7.20 verification

### Local automated checks
- [x] Reporting assignments validate active manager and team leader roles within the employee's team.
- [x] Employees cannot change reporting assignments.
- [x] Assignment audiences isolate personal, team and supervisor messages.
- [x] Attachment preview accepts CSV and rejects unsupported or invalid files.
- [x] Existing workflow tests pass on isolated SQLite.

### Production acceptance
- [ ] Apply the additive database migration before deploying this release.
- [ ] Create a manager and team leader, then onboard an associate with both assigned.
- [ ] Verify the associate sees read-only reporting details and only Admin can change them.
- [ ] Transfer an account to a different team and reassign its reporting line.
- [ ] Test a personal, team and supervisor assignment with separate accounts.
- [ ] Preview and download XLSX, PDF and DOCX attachments. Verify legacy DOC download.
- [ ] Verify replies, completion and notifications across separate sessions.
- [ ] Verify notification tone after enabling it and interacting with the browser.
- [ ] Configure VAPID keys and scheduled push processing, then verify device delivery.
- [ ] Check navigation, dialogs, report alignment and follow-up scheduling at 320, 375, 390, 768, 1024 and 1440 px.
- [ ] Verify admin incident notification and acknowledgement. Database outages may prevent incident persistence.
