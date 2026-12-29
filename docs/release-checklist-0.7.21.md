# BI Sales 0.7.21 release checklist

## Implemented in this release

- [x] Import sheet is directly accessible in the sidebar for employees and other write-enabled roles. Auditors remain read-only.
- [x] Managers, TLs and admins can distribute imported contacts to authorized associates. Employee imports remain assigned to the employee.
- [x] Customer submissions from associates route to their administrator-assigned manager and TL. If neither is active and valid, active admins receive the request.
- [x] Lead handoffs provide a manual forwarding form, priority, reason, review history and notifications.
- [x] Supervisors have a Lead handoffs inbox. The selected supervisor or an admin can record a review or return decision.
- [x] Administrators can view all handoffs. Managers retain team-scoped customer visibility.
- [x] Follow-up / meeting time is visible on customer entry and tag/classification forms, stored in IST-derived UTC, and shown in the scheduled follow-ups list immediately.
- [x] Due reminders continue to be generated for the current lead owner. Rescheduling or clearing a date updates the scheduled list.
- [x] Team members show employee IDs. Handoff reviewer choices and scheduled follow-ups include employee IDs.
- [x] Employee score filters show only the date. Score filters align responsively.
- [x] New navigation pages and score pages are recognized by activity tracking.
- [x] Notification polling skips offline periods and resumes on reconnection.
- [x] Browser asset version updated to 0.7.21.

## Acceptance checks

- [ ] Deploy the reviewed branch and confirm the production health version.
- [ ] As admin, assign an active manager and TL to the employee during onboarding or in account management.
- [ ] As employee, save a customer with notes and a future follow-up. Check My customer records and Follow-ups.
- [ ] Confirm the assigned manager and TL receive a notification and see the submission in Lead handoffs. Confirm admin can see it.
- [ ] Review or return the handoff with a note. Check the employee notification and handoff history.
- [ ] Open Import sheet from the sidebar. Preview a small authorized test sheet, map columns, and verify ownership and duplicate handling.
- [ ] Change a follow-up in Tag / classify. Verify the new time in Follow-ups and verify the due reminder when it becomes due.
- [ ] Confirm Team members shows employee IDs and the employee score page has no associate selector.
- [ ] Check desktop and mobile layouts and ensure unrelated teams cannot see each other's records.
- [ ] Verify actual browser notification sound and email delivery with configured services. Browser network errors may still occur during a connection outage.

No new database tables or migrations are required for handoffs. They are stored in the existing event history. Automated tests use isolated SQLite data. Production role workflows and mobile devices require acceptance verification.

## Verification results

- Automated suite passed 182 of 182 tests before the final Follow-up quick-tag interaction change.
- Browser verification was attempted with Playwright. The local Chromium executable was missing, so desktop and mobile visual acceptance remains pending.
