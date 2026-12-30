# What is live, and what is only on main

A push to `main` does not change the live site. Releases are installed by hand.

State on 2026-12-30:

| Work | Commit | Live |
| --- | --- | --- |
| Everything up to `feature/round2-release` | `d04db8b` | yes, since 2026-12-28 |
| `feature/shop-entry-speed`: no freeze when entering a shop | `7110e72` | not yet, website files only |
| `feature/payments-to-check`: `/admin/payments` for admins | `e167ef3` | not yet, website and server files |

Neither of the two open releases needs a database change.

`payments-to-check` also needs its changed line of `deploy/nginx/xcitymall.conf` on the server
(then `nginx -t` and a reload). Without it, opening or refreshing `/admin/payments` directly gives a 404.

Update this table with every release.
