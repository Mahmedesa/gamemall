# Server CLI scripts (web / mobile parity)

Run from the `server` folder with the same PHP the API uses. These scripts
refuse to run over HTTP, and `cli/.htaccess` blocks the folder on Apache.

## Try-on worker — `tryon_worker.php`

Builds the 3D try-on files for products whose `tryon_status` is `queued`.
A vendor save queues a build when the product is created, or when its name,
photo or try-on type changes; `POST /api/vendor/products/tryon/rebuild`
queues one on demand.

1. Apply `database/migrations/2026_12_03_01_product_tryon.up.sql`.
2. Build the tool image once from the `tools/tryon3d` folder (Dockerfile,
   `product3d.py`, `drape.py`, `rig_garment.py`, … and `bodies/` with the
   same `XCityBody_*.glb` as the app):
   `docker build -t xcity-tryon tools/tryon3d`
3. Schedule the worker every minute:
   - Linux: `* * * * * cd /path/to/server && php cli/tryon_worker.php >> /var/log/xcity-tryon.log 2>&1`
   - Windows Task Scheduler: `php.exe D:\...\server\cli\tryon_worker.php`, repeat every 1 minute.
4. `php cli/tryon_worker.php --dry-run` prints the command it would run for
   the next queued product without changing anything.

Flow: `queued → running → review` (vendor/admin approves → `ready`, rejects
→ `failed`). Exit code 2 from the tool gives `no_type` (or `failed` for an
accessory that has no 3D model yet). Files go to
`upload/tryon/<product id>/v<version>/`; a rebuild writes a new version
folder, so a cached file is never half-written. Shoppers only get the GLB
paths once the status is `ready`.

`.env` options: `TRYON_RUNNER` (`docker` | `python`), `TRYON_DOCKER_IMAGE`,
`TRYON_PYTHON`, `TRYON_SCRIPT`, `TRYON_MAX_RUNNING` (default 1, about one per
2 CPU cores), `TRYON_TIMEOUT_MIN` (default 30; a `running` row older than this
is queued again), `TRYON_AUTO_APPROVE=1` to skip the review step.

## Shared avatar files — `publish_avatar_assets.php`

Copies the app's bodies, measurement files, garments (default outfits, shoes,
try-on templates, built-in product garments) and hair styles into
`upload/avatars/v<N>/` and writes `manifest.json` (with SHA-256 per file),
which `GET /api/avatar/assets` returns to the web.

    php cli/publish_avatar_assets.php --from "D:/UnityProjects/XcityMall3D/Assets/Resources/Avatars" --version 1

Never overwrite a published version: if the bodies change, publish `v2` and
rebuild every product garment, because garments only fit the body they were
built on. `AVATAR_ASSETS_VERSION=<N>` in `.env` pins a version.
