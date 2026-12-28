# BI Sales — migration and Vercel deployment

For branch `feature/bi-sales-enterprise-upgrade`. Read this in full before running anything
against production.

## What this branch changes

**No database change.** This branch adds no table, column, index or migration. `schema.postgres.sql`,
`schema.sqlite.sql` and `scripts/` migrations are untouched. Existing business records and
user credentials are unaffected.

The changes are: `package-lock.json`, `public/app.js`, `public/style.css`, `server.mjs`,
`integration-readiness.mjs`, `vercel.json`, `.env.example`, `scripts/check-mobile-ui.py`,
`AGENTS.md`, tests and docs.

## 1. Fetch and test locally

```cmd
cd /d C:\CURRENT-PROJECTS\BISales
git status
git fetch origin
git switch feature/bi-sales-enterprise-upgrade
npm ci
npm test
```

Expect `npm ci` to succeed — on `main` it failed because `web-push` was missing from the
lockfile — and **116 tests, 116 pass, 0 fail**. Do not deploy if anything fails.

`npm ci` deletes and recreates `node_modules` from the lockfile. Use `npm install` only when
you intend to change dependencies, and commit the resulting lockfile.

## 2. Database

No migration is required by this branch. Run the checks anyway, so you know the database
is healthy before you change what is serving it:

```cmd
npm run db:check
```

Expect **All 39 BI Sales tables are present** (40 if the optional Realtime table exists).

- Do **not** run `npm run db:init` against an existing production database. It is the
  one-time administrator bootstrap.
- `npm run db:migrate` is safe and additive but is a no-op for this branch. If you run it,
  verify a current Supabase backup first and re-run `npm run db:check` afterwards.
- `scripts/realtime.sql` is optional and independent of this branch. Read it before
  applying, and apply it only to the same Supabase project as `DATABASE_URL`.

## 3. Verify a backup exists

Confirm a current Supabase backup and that you know how to restore it, before any
production change. A deployment you cannot roll back is not a deployment plan.

## 4. Vercel settings

Existing BI Sales project. No new project.

| Setting | Value |
|---|---|
| Framework Preset | Other |
| Root Directory | repository root (`./`) |
| Node.js | 22.x |
| Output Directory | `public` |
| Install Command | `npm ci` |
| API | existing `api/handler.mjs` with the `vercel.json` rewrite |
| Function region | existing configured region (`dub1`) |

**`npm ci` only works as the Install Command once this branch is merged.** On `main` the
lockfile is out of sync and the build fails. If you must deploy `main` before merging, set
the Install Command to `npm install`.

Set Production environment variables per `docs/ENVIRONMENT-CHECKLIST.md`. Configure Preview
separately against a test database — never point an untrusted preview at production data.

## 5. Deploy

Merge the pull request into `main` after tests pass and let the GitHub integration deploy.
Do not force-push and do not bypass branch protection.

## 6. Post-deployment verification

A successful build proves nothing about delivery. Work through these in order and record
the actual result and date.

**Reachability**

1. `https://bi-sales.vercel.app/api/health` returns `{"ok":true,"version":"0.7.2"}`.
   A 503 with `Administrator provisioning required` means the database answered but no
   active administrator exists. A 503 without that message means the function could not
   initialize — check the Vercel runtime log.

**Response headers** — on any page response, confirm:
`Strict-Transport-Security`, `Permissions-Policy`, `Content-Security-Policy`,
`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.

**Authentication and authorization**

2. Sign in as administrator, manager/TL, auditor and associate. Confirm each sees only its
   authorized sections.
3. Confirm the session cookie carries `HttpOnly`, `SameSite=Strict` and `Secure`.
4. Request `/api/admin/integration-readiness` while signed in as an associate — expect 403.
5. Request `/api/jobs/email` with no `Authorization` header — expect 401.

**Navigation**

6. Administration now lists **Integration readiness**. Open it and confirm the sidebar
   highlights Administration rather than the section you arrived from.
7. Confirm readiness shows `Working` only for Database. Every unconfigured provider must
   read `Disabled`, and a configured-but-unproven one `Unverified`. If anything reads
   `Working` that you have not verified, treat it as a bug and report it.
8. On a phone, open the workspace menu and confirm it offers the same destinations as the
   desktop sidebar.

**Workflow**

9. As an associate, save a customer with number, name and notes only. Confirm it saves with
   nothing else filled in.
10. Save a second customer with the same number — expect it to be rejected or routed to the
    existing record, not duplicated.
11. Attach an authorized recording with the permission checkbox and confirm playback is
    available only to authorized roles.
12. As a manager, verify a client record and confirm the reviewer identity, note and
    timestamp are recorded, then edit the reviewed content and confirm verification is
    invalidated.

**Providers** — only after configuring each, and only with authorized test recipients:
Brevo test email and employee invitation; Web Push on a supported device; cron execution in
the Vercel log; Realtime private channel join across two sessions; transcription and AI
review on authorized audio.

## Cache busting

`public/index.html` asks for `/style.css?v=<version>` and `/app.js?v=<version>`. That
token is the only thing that makes a returning browser re-download them, and both are
served with a long cache life.

**Bump `package.json`'s version on any release that changes `style.css`, `app.js` or
`install.js`, and update the three tokens in `index.html` to match.** v0.7.1 and v0.7.2
each rewrote large parts of both files and left the token at `7.0-navigation8`, so the
deploy was correct and every returning browser still rendered the previous release out
of its own cache. `tests/deployment-config.test.mjs` now fails if the tokens and the
package version disagree.

After deploying, a hard reload (Ctrl+Shift+R, or Cmd+Shift+R) confirms whether something
you are seeing is the cache or the deploy.

## Rollback

Revert the merge commit on `main` and redeploy. No database change needs undoing, because
this branch makes none.
