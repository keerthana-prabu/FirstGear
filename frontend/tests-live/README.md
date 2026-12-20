# FirstGear Live PocketBase Tests

Runs end-to-end checks against a **disposable** PocketBase server in the OS temp folder on `127.0.0.1:8091`. Never touches `pocketbase/pb_data` and never writes credentials to disk.

## Prerequisites
- `pocketbase/pocketbase.exe` (Windows) or `pocketbase/pocketbase` (macOS/Linux), version **v0.23+**.
- Frontend dependencies installed (`npm install` in `frontend/`).

## Run
From `frontend/`:
```powershell
npm run test:live
```
(Not included in `npm test`.)

Optional environment variable:
- `FG_LIVE_PORT` — override port (default `8091`).
