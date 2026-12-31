# What is live, and what is only on main

A push to `main` does not change the live site. Releases are installed by hand.

State on 2026-12-31:

| Work | Commit | Live |
| --- | --- | --- |
| Everything on `main` up to this commit, with round 3 (`feature/round3`) | `ca5b87c` | yes, since 2026-12-31 13:02 UTC |
| The release before it | `a9a5543` | 2026-12-30 to 2026-12-31 |

Database changes that came with `ca5b87c`: `2026_12_31_01_password_reset.up.sql` (new table) and
`2026_12_31_02_size_age_weight.up.sql` (4 empty columns). Both are installed on the live database.

Password reset by email is in the code but hidden: it needs a mail account in the server's `.env`.

Building the website for the live site: set `VITE_VOICE_CHAT=1` and do not set `VITE_API_BASE_URL` or
`VITE_SERVER_BASE_URL` at all. Set to empty, they replace the values of `.env.production` and the mall has no shops.

Update this table with every release.
