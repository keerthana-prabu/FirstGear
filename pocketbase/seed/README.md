# FirstGear Development Seed Script

> **Dev-only test data.** Do **not** run this script against a production database.

Populates a fresh PocketBase instance (v0.23+ with `_superusers` auth) with:
- 4 courses (`Two-Wheeler`, `Car Learner`, `Car + Licence`, `Refresher`)
- 4 instructor users (`meena@firstgear.test`, `ravi@firstgear.test`, `suresh@firstgear.test`, `divya@firstgear.test`) and their `instructors` rows
- 4 vehicles (`Swift`, `i10`, `Activa`, `Jupiter`)
- 1 admin user (`admin@firstgear.test`) and 1 learner user (`learner@firstgear.test`)

It does **not** create enrollments, payments, or lessons. Running it multiple times is safe (idempotent by course name, user email, vehicle `reg_no`, and instructor `user`).

## Required Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PB_URL` | No | `http://127.0.0.1:8090` | PocketBase base URL |
| `PB_SUPERUSER_EMAIL` | Yes | — | Superuser email created during PB setup |
| `PB_SUPERUSER_PASSWORD` | Yes | — | Superuser password |
| `SEED_USER_PASSWORD` | Yes | — | Password assigned to seeded dev users (min 8 chars) |

## Run (Windows PowerShell)

```powershell
$env:PB_URL="http://127.0.0.1:8090"
$env:PB_SUPERUSER_EMAIL="you@example.com"
$env:PB_SUPERUSER_PASSWORD="<your-superuser-password>"
$env:SEED_USER_PASSWORD="<dev-password-at-least-8-chars>"
node pocketbase/seed/seed.mjs
```
