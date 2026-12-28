# BI Sales environment variable checklist

`.env.example` is the reference. Copy it to `.env` locally (never commit `.env`) and set the
same keys as Vercel Environment Variables for Production. Values below are types, never
actual credentials.

## Required for the core application

| Key | Scope | Value |
|---|---|---|
| `BI_DATABASE_MODE` | Config | `postgres`. Never `sqlite` in production; there is no silent fallback. |
| `DATABASE_URL` | **Secret** | The exact session pooler URI from Supabase → Connect. URL-encode `@ : / ? # [ ]` and spaces in the password. Keep `sslmode=verify-full`. |
| `BI_PG_CA_BASE64` | Config | Base64 of the official Supabase CA certificate. Takes precedence over `BI_PG_CA_FILE` and is the supported way to pin a verified certificate on Vercel. |
| `BI_PG_POOL_SIZE` | Config | `2`. Serverless functions each hold their own pool; a larger value exhausts pooler connections. |
| `COOKIE_SECURE` | Config | `true` for any HTTPS origin. |
| `BI_WORKER_ENABLED` | Config | `false` on Vercel and on every additional instance. Only one persistent instance may run the worker loop. |
| `BI_PUBLIC_URL` | Config | `https://bi-sales.vercel.app`, or the custom domain once it is live. Used to build invitation and recovery links. |
| `BREVO_API_KEY` | **Secret** | Valid, rotated Brevo key. |
| `BREVO_SENDER_EMAIL` | Config | Verified sender address. |
| `BREVO_SENDER_NAME` | Config | `Bharat Infotechs` |
| `CRON_SECRET` | **Secret** | Minimum 16 characters, e.g. `openssl rand -hex 32`. Every `/api/jobs/*` endpoint rejects calls without it. |

## Optional — Supabase Realtime refresh

| Key | Scope | Value |
|---|---|---|
| `BI_REALTIME_URL` | Config | `https://PROJECT_REF.supabase.co` |
| `BI_REALTIME_ANON_KEY` | Config | The project's **public legacy anon JWT**. Never the service-role key and never the JWT signing secret. The adapter rejects other roles and other project refs. |

Apply `scripts/realtime.sql` to the same Supabase project first. Removing both variables
disables the feature; permission-checked polling continues either way.

## Optional — Web Push

| Key | Scope | Value |
|---|---|---|
| `BI_PUSH_PUBLIC_KEY` | Config | VAPID public key from `npm run push:keys`. |
| `BI_PUSH_PRIVATE_KEY` | **Secret** | VAPID private key. Never commit it. |
| `BI_PUSH_SUBJECT` | Config | `mailto:infotechsbharat@gmail.com` (default; may be omitted). |

## Optional — OpenAI transcription and AI review

| Key | Scope | Value |
|---|---|---|
| `OPENAI_API_KEY` | **Secret** | Only with approved data processing. Usage is chargeable. |
| `TRANSCRIPTION_ENABLED` | Config | `false` until authorized. |
| `TRANSCRIPTION_MODEL` | Config | `gpt-transcribe` |
| `TRANSCRIPTION_SPLIT_STEREO` | Config | `false` on Vercel. Dual-channel needs ffmpeg/ffprobe on persistent compute. |
| `AI_INSIGHTS_ENABLED` | Config | `false` until authorized. |
| `AI_INSIGHTS_MODEL` | Config | `gpt-5-mini` |

## Optional — Exotel

| Key | Scope | Value |
|---|---|---|
| `EXOTEL_ENABLED` | Config | `false` until commercial calling and consent requirements are approved. |
| `EXOTEL_HOST` | Config | `api.in.exotel.com` |
| `EXOTEL_SID` / `EXOTEL_KEY` / `EXOTEL_TOKEN` | **Secret** | Approved account credentials only. |
| `EXOTEL_CALLER_ID` | Config | Approved caller ID. |

## Local only — never set on Vercel

| Key | Value |
|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `3000` |
| `BI_ADMIN_USERNAME` | `admin` |
| `BI_ADMIN_PASSWORD` | Set once for the one-time bootstrap, then remove it from `.env`. Never hardcode it in a committed file. |

## Before every deployment

1. `git check-ignore -v .env` returns a match, and `git status` shows no `.env`, dump,
   recording, certificate or key file.
2. No secret is set as a Config (plaintext) variable where the table above says **Secret**.
3. `BI_WORKER_ENABLED=false` and `BI_PG_POOL_SIZE=2` on Vercel.
4. `BI_REALTIME_ANON_KEY` is the anon JWT, not the service-role key. Confirm its `role`
   claim before pasting it.
5. After deploying, open Administration → Integration readiness. Expect `working` only for
   Database. Anything claiming more has not been verified by that page.
