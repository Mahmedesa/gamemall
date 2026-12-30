# gamemall

## Local setup: avatar files

The 3D avatar files (`server/upload/avatars/`, about 125 MB) are not in git. Without them the
avatar page shows a purple capsule and `/api/avatar/assets` answers 404. In the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\get-avatar-files.ps1
```

It downloads the files from the live website and checks them. It is safe to run again.
Database changes: see `server/database/migrations/README.md`.
