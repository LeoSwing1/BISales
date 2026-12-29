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
