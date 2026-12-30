# Database migrations

Plain SQL, applied by hand in file-name order. Each change has an `.up.sql` and a
matching `.down.sql` that undoes it exactly.

```bash
# apply
mysql -uroot gamemall < server/database/migrations/2026_12_03_01_product_tryon.up.sql
mysql -uroot gamemall < server/database/migrations/2026_12_03_02_player_avatar_profile.up.sql
mysql -uroot gamemall < server/database/migrations/2026_12_03_03_product_size_chart.up.sql
mysql -uroot gamemall < server/database/migrations/2026_12_22_01_registration.up.sql
mysql -uroot gamemall < server/database/migrations/2026_12_23_01_voice_chat.up.sql
mysql -uroot gamemall < server/database/migrations/2026_12_27_01_presence_device.up.sql

# roll back (reverse order)
mysql -uroot gamemall < server/database/migrations/2026_12_27_01_presence_device.down.sql
mysql -uroot gamemall < server/database/migrations/2026_12_23_01_voice_chat.down.sql
mysql -uroot gamemall < server/database/migrations/2026_12_22_01_registration.down.sql
mysql -uroot gamemall < server/database/migrations/2026_12_03_03_product_size_chart.down.sql
mysql -uroot gamemall < server/database/migrations/2026_12_03_02_player_avatar_profile.down.sql
mysql -uroot gamemall < server/database/migrations/2026_12_03_01_product_tryon.down.sql
```

`2026_12_27_02_vendor_auto_active` only changes data and runs after the new code is live, not before
(undo: the `.down.sql`, together with the older code):

```bash
mysql -uroot gamemall < server/database/migrations/2026_12_27_02_vendor_auto_active.up.sql
```

| File | Adds | Used by |
| --- | --- | --- |
| `2026_12_03_01_product_tryon` | 8 `tryon_*` columns + index on `shop_vendors_products` | products API, try-on worker, vendor try-on endpoints |
| `2026_12_03_02_player_avatar_profile` | `avatar_profile`, `avatar_updated_at` on `shop_player_profiles` | `GET/PUT /api/customer/avatar` |
| `2026_12_03_03_product_size_chart` | table `shop_product_size_chart` | size chart endpoints |
| `2026_12_22_01_registration` | status `rejected`, table `auth_rate_limits` (and vendor `phone`, `audit_logs` where missing) | sign-up, sign-in limits, vendor approval. Run it before deploying the code |
| `2026_12_27_02_vendor_auto_active` | nothing; vendors with status `pending` become `active`, with a log row each | sign-up without admin approval. Run it after deploying the code |
| `2026_12_23_01_voice_chat` | tables `voice_presence`, `voice_signals` | voice chat (`/api/voice/*`), only when `VOICE_CHAT=1`; go-live steps: `deploy/VOICE_CHAT.md` |
| `2026_12_31_01_password_reset` | table `auth_password_resets` | forgotten password by email, only when the `MAIL_*` settings are filled in |
| `2026_12_31_02_size_age_weight` | `age_from`, `age_to`, `weight_from`, `weight_to` on `shop_product_size_chart` | age and weight under each size. Run it before deploying the code |
| `2026_12_27_01_presence_device` | `device`, `view`, `present` on `mall_player_presence` | one account on two devices, and starting where the customer stood last. Run it before deploying the code |

The code checks that each migration has run before it uses the new fields, so
deploying the code before the SQL does not break existing endpoints: the new
endpoints answer `503 Migration … has not been applied` until it is.
