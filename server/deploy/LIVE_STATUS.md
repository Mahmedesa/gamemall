# What is live, and what is only on main

A push to `main` does not change the live site. Releases are installed by hand.

State on 2026-12-30:

| Work | Commit | Live |
| --- | --- | --- |
| Everything on `main` up to this commit, with `feature/shop-entry-speed` and `feature/payments-to-check` | `a9a5543` | yes, since 2026-12-30 |

Building the website for the live site: set `VITE_VOICE_CHAT=1` and do not set `VITE_API_BASE_URL` or
`VITE_SERVER_BASE_URL` at all. Set to empty, they replace the values of `.env.production` and the mall has no shops.

Update this table with every release.
