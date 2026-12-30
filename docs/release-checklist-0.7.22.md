# BI Sales 0.7.22 release checklist

## Changes
- [x] Import sheet is in the workspace navigation and linked from customer entry and employee overview.
- [x] Management can distribute imported raw contacts to associates in their authorized scope. Employee imports remain assigned to the employee.
- [x] Customer records provide Send to management. The forwarding form defaults to the employee's assigned manager and shows supervisor employee IDs.
- [x] Employee customer submissions route to the assigned manager and TL, with administrator visibility and review/return actions.
- [x] Follow-up / meeting time is connected to customer entry, classification, scheduled follow-ups and due reminders.
- [x] Team members and handoff views show employee IDs.
- [x] Managers can onboard associates in their own team and select an active team leader. The manager is assigned automatically.
- [x] Only administrators can change existing reporting assignments. Managers cannot create privileged accounts or onboard to another team.
- [x] Browser Back and workspace Back restore internal pages, including lead and follow-up details. Unsaved customer entry prompts before leaving and call drafts are flushed.
- [x] Workspace context requests are reused briefly and handoff inbox queries are batched to reduce repeated database requests.
- [x] Notification links open the relevant handoff or follow-up view.

## Release acceptance
- [ ] Merge and confirm production /api/health reports 0.7.22.
- [ ] Sign in as a manager, open Team & users, invite an associate with a TL, and confirm the manager is assigned automatically.
- [ ] Verify an administrator can change reporting assignments and a manager cannot.
- [ ] Import a small test sheet, distribute it to an associate, and verify ownership.
- [ ] Save a customer and follow-up as that associate. Verify manager/TL handoffs, admin visibility, and the scheduled time in Follow-ups.
- [ ] Forward a lead manually and record a review decision.
- [ ] Verify Back, unsaved-entry protection and call draft saving on desktop and mobile.
- [ ] Verify actual notification delivery and reminder scheduler in the deployed environment.

No new database migration is required. Existing reporting assignments and event history are used. Local browser verification was blocked because the Chromium executable is missing; deployed visual and mobile checks remain pending.

Automated tests passed 184/184 on Node 24 using isolated SQLite. Production PostgreSQL and visual browser verification remain pending.
