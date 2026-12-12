# neoleo-autonomous

The server side of NeoLeo's Autonomous Mode (`js/ai/autonomous.js`). It holds the
Anthropic key, so the browser never sees it, and enforces the daily limits and
the admin kill switch.

## Phases (POST JSON `{phase, ...}`)

| phase      | in                                                         | out |
|------------|------------------------------------------------------------|-----|
| `status`   |                                                            | shared key on/off, free runs left for this visitor and in total |
| `plan`     | `goal`, `instructions`, `shape`, `rounds`                  | `run`, `title`, `concept`, `recipe` |
| `critique` | the above plus `round`, `recipe`, `image` (base64 JPEG), `history`, `run` | `score`, `critique`, `title`, `statement`, `done`, `recipe` |
| `admin`    | header `x-neoleo-admin`; optional `sharedKeyEnabled`, `perVisitorDaily`, `globalDaily` | settings and today's usage |

A visitor's own key travels in the `x-neoleo-user-key` header. It is used for
that request only, never stored or logged, and is not counted against the
shared limits.

## Limits and the kill switch

`auto_settings` (one row) holds the kill switch and limits: 10 runs per visitor
and 300 runs in total per UTC day, at most 1 plan + 5 critiques per run. A run
is counted when it is planned. Each critique must present its run id, and is
refused once the run is 30 minutes old, has used its calls, or the shared key
has been switched off. Visitors are counted by a salted hash of their IP
address.

Switch the shared key off or on, or change the limits, from the Admin section of
the Autonomous Mode dialog (open NeoLeo with `#admin` in the URL), or edit the
`auto_settings` row in the Supabase table editor.

The Admin section is password protected: it shows only a password box until the
server accepts the admin password, which is the `NEOLEO_ADMIN_TOKEN` secret (a
random string or a password of your choice; change it on the Secrets page). The
server checks it, never the browser, and after 5 wrong passwords from one
visitor in 15 minutes, or 30 from anyone in an hour, admin access is locked
for a while (`auto_admin_fails`). The browser keeps the password only for the
tab's session; **Lock** forgets it.

## Setup

Live since 2026-12-12 in the Supabase project "NeoLeo"
(`utpyilgqverroadazcrk`, us-east-1). Secrets page:
https://supabase.com/dashboard/project/utpyilgqverroadazcrk/functions/secrets

1. Apply the migrations in `supabase/migrations/` (`20261212000000_autonomous_mode.sql`,
   then `20261212010000_autonomous_admin_lockout.sql`).
2. Set the Edge Function secrets (Dashboard → Edge Functions → Secrets):
   - `ANTHROPIC_API_KEY`: the shared key (required for free runs)
   - `NEOLEO_ADMIN_TOKEN`: the admin password, a long random string or a strong password (optional; enables the admin panel)
   - `ALLOW_LOCALHOST=true`: optional, to test from `http://localhost`
   - `ALLOWED_ORIGINS`: optional; defaults to `https://neoleo.ai,https://www.neoleo.ai`
3. Deploy `neoleo-autonomous` with JWT verification off. The function checks
   the origin and limits itself, and NeoLeo has no sign-in.
4. Put the function URL and the project's publishable key in
   `js/ai/autonomous-config.js`.

## The catalog

`catalog.ts` lists every engine, control, palette and Nature Lab setting for
the model. It is generated: when engines change, run
`tools/auto-catalog/dump-catalog.js` in the browser console, save the download
as `tools/auto-catalog/catalog.json`, run
`node tools/auto-catalog/build-catalog.mjs`, and redeploy.
