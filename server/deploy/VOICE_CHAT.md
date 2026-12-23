# Voice chat: going live

Every step below changes the live server and needs the owner's yes.
Order matters: the button appears only with step 6.

**2026-12-23: steps 1, 2, 3 and 5 are done** (backup `/var/backups/xcity/2026-12-23-voice-chat`).
Open: step 4 (nothing sent to 3478 from outside reaches the server yet), then the test with two
phones, then steps 6 and 7. In step 3 mask the service while installing
(`systemctl mask coturn`), so it never runs with its open default settings.

Checked on 2026-12-23 (read only): Ubuntu 24.04, LAN address 50.0.0.209, 2 CPUs, 3.2 GB memory
free, clock synchronised, coturn 4.6.1 available but not installed, port 3478 unused, ufw
inactive, no Permissions-Policy header that would block the microphone, HTTPS works (browsers
allow the microphone only there), `APP_ENV=production`, no `VOICE_*` lines in `server/.env`.

**Needs whoever runs the router (Mahmoud):** forward port **3478, UDP and TCP**, to 50.0.0.209.
Not checked: whether the router or the internet provider allows it.

| # | Step | Undo |
|---|---|---|
| 1 | Back up the database, `server/`, `server/.env`, the website and the nginx file to `/var/backups/xcity/<date>-voice-chat` | - |
| 2 | Run `database/migrations/2026_12_23_01_voice_chat.up.sql` on `xcity_db` (adds two tables, changes nothing else) | `2026_12_23_01_voice_chat.down.sql` |
| 3 | `sudo apt install coturn`; copy `coturn/turnserver.conf.example` to `/etc/turnserver.conf`, put 50.0.0.209 for `SERVER_LAN_IP` and a new secret from `openssl rand -hex 32`; `sudo chown root:turnserver /etc/turnserver.conf && sudo chmod 640 /etc/turnserver.conf`; `sudo systemctl enable --now coturn` | `sudo systemctl disable --now coturn`, `sudo apt remove coturn` |
| 4 | Router: forward 3478 UDP + TCP to 50.0.0.209 (ufw is inactive; if it is switched on later: `sudo ufw allow 3478`) | remove the forward |
| 5 | Deploy `server/` from this branch, add the lines below to `server/.env`, `sudo systemctl reload php8.3-fpm` | `VOICE_CHAT=0` and reload: `/api/voice/*` answers 503 and the rest is untouched. Full undo: restore `server/` from step 1 |
| 6 | Build the website with `VITE_VOICE_CHAT=1` (in `.env.production`) and deploy it | build without it, or put the previous website folder back |
| 7 | Give out the new Android app | the older app has no microphone button and keeps working |

```
VOICE_CHAT=1
VOICE_TURN_URLS=turn:xcitymall.ddns.net:3478?transport=udp,turn:xcitymall.ddns.net:3478?transport=tcp
VOICE_TURN_SECRET=<the secret from step 3>
VOICE_TURN_TTL=3600
```

`APP_ENV` must stay `production`: then the server refuses voice chat when the relay settings are
missing, instead of connecting customers directly and showing them each other's IP address.

Test after step 5 and before step 6, from outside the server's network (a phone on mobile data):
a website build with the button on another address, or `turnutils_uclient -W <secret> -u test -y
xcitymall.ddns.net`. Then test with two phones on two different networks.

Quick switch-off at any time: `VOICE_CHAT=0` in `server/.env` and reload PHP. The button then says
that voice chat is not available.
