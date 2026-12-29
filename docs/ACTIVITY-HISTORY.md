# Activity history and recent connections

Open **Reports → Activity history** on desktop or in the mobile workspace menu. Administrators also have a shortcut on Workspace home.

- Administrators can review all teams and filter by team.
- Managers and team leaders see their own actions and events captured for their current team. An unassigned manager or leader sees their own actions.
- Auditors see their own actions and team quality events.
- Associates see their own actions and actions assigned to them.
- Filters include actor, IST date and category. Load older activity to continue through the history.
- Recent connections show unexpired sessions with a browser signal within two minutes, including device, browser, operating system and approximate network location when available. They do not prove attendance or physical location. The view refreshes every 30 seconds while the first page is visible.
- Server-recorded events cover sign-ins, sign-outs, known-account failed sign-ins, account changes, customer changes and views, recordings, quality, productivity, revenue and communications. Workspace navigation is browser-reported and is not evidence of a completed business action.
- Event notes, passwords, tokens, raw recordings and raw provider responses are not included in the activity feed. Open the authorized record for permitted details.
- Earlier events remain available to administrators. Historical events without a team snapshot are visible to their actor, and are not retrospectively assigned to a team. Activity before logging was introduced cannot be reconstructed.
- Successful sign-ins from older sessions may lack device metadata. Sign out and sign in again to capture it. Unknown usernames are not attributed to an account.

This feature uses the existing events and work_sessions tables. No new environment variables or database migration are required if the v0.7 schema is already present.
