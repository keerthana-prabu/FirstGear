# FirstGear CSV Import Report

## Status: BLOCKED on Live Superuser Credentials & Server Startup

`pocketbase/seed/import_csv.mjs` has been **created and dry-run validated** (0 schema/validation errors across all 400 learners and 100 instructors). It has **not yet been executed against the live `pocketbase/pb_data` database** because:

1. No PocketBase server process is currently running on `http://127.0.0.1:8090`.
2. `PB_SUPERUSER_EMAIL` and `PB_SUPERUSER_PASSWORD` are not set in this shell session.

Per repository security policy, superuser credentials are never hardcoded, guessed, or bypassed via direct SQLite access.

---

## Root Cause of "Only 4 Learners Visible in Admin UI"

1. **Import not yet run against live `pocketbase/pb_data`:** The CSV records (`learners.csv` and `instructors.csv`) have not been written to your live PocketBase database yet.
2. **Admin Learners default filter was `'pending'`:** [Learners.jsx](../../frontend/src/pages/admin/Learners.jsx) previously initialized `statusFilter` to `'pending'`, hiding `verified` and `rejected` learner profiles until the dropdown was manually switched to **All statuses**.
   - **Fixed:** Default filter changed to `''` (**All statuses**) and live result counts added to both **Learners** and **Instructors** admin headers.
   - **Pagination verified:** Both `fetchLearnerProfiles` and `fetchAllInstructors` call `BaseModel.findAll()` → PocketBase SDK `getFullList()`, which fetches all pages automatically (no 30-item truncation).

---

## CSV Dataset Audit (Verified via `--dry-run`)

| Dataset | Rows | Unique Emails | Invalid Rows | Key Findings |
| --- | ---: | ---: | ---: | --- |
| `learners.csv` | 400 | 400 | 0 | All 400 are 18+ (`1971-02-01` to `2008-12-18` as of `2026-12-20`). 80 have `has_licence=True` (**40 valid unexpired**, **40 missing `licence_expiry`** → blocked from Refresher). `password_confirm` is `SAME_AS_PASSWORD` (handled by passing `passwordConfirm = password`). |
| `instructors.csv` | 100 | 100 | 0 | All 100 are `active=True`, valid shifts (`morning`, `evening`, `both`), valid `vehicle_types` (`car`, `scooter`, `car;scooter`), valid 10-digit phones, passwords ≥ 13 chars. |

### Important Schema / Relationship Note
- All synthetic CSV IDs are **collapsed placeholders** (`usrL00000000000`, `lear00000000000`, `usrI00000000000`, `inst00000000000`). The importer uses **`email`** as the true unique stable key and lets PocketBase generate native record IDs.
- `learner_profiles` does not have an `assigned_instructor` column in FirstGear's schema. Real learner–instructor relationships are stored in `lessons` (`lessons.learner` → `users.id`, `lessons.instructor` → `instructors.id`).
- `instructors` does not have `address`, `experience`, or `qualifications` columns; `dob` is stored on `users.dob`.

---

## Scheduling Demonstration Scenarios (Executed via Real `/api/fg/book-lesson`)

When run against PocketBase, `import_csv.mjs` creates enrollments and runs these 4 scenarios through the live backend hooks (never bypassing validation):

| Learner | Course | Date | Time | Instructor Selected | Expected Backend Outcome |
| --- | --- | --- | --- | --- | --- |
| `learner001@firstgear.test` | `Two-Wheeler` | `2027-01-11` | `11:00–12:00` | `instructor003@firstgear.test` (`morning`, `car;scooter`) | `BOOKED` (`STANDARD`) |
| `learner002@firstgear.test` | `Car + Licence` | `2027-01-11` | `11:30–12:30` | `instructor003@firstgear.test` | **REJECTED** (`OVERLAP_CONFLICT_WITH_LEARNER_001`) |
| `learner003@firstgear.test` | `Car + Licence` | `2027-01-11` | `12:00–13:00` | `instructor003@firstgear.test` | `BOOKED` (`BACK_TO_BACK_ALLOWED`) |
| `learner004@firstgear.test` | `Two-Wheeler` | `2027-01-11` | `11:00–12:00` | `instructor001@firstgear.test` (`both`, `scooter`) | `BOOKED` (`SAME_SLOT_DIFFERENT_INSTRUCTOR`) |

---

## Commands to Run the Import Against Live PocketBase

1. Start PocketBase (applies pending migrations `1797750000_feature_updates.js` and `1797760000_validation_rules.js` automatically):
   ```powershell
   .\pocketbase\pocketbase.exe serve
   ```
2. In a second PowerShell terminal at the repo root, run the idempotent importer:
   ```powershell
   $env:PB_URL="http://127.0.0.1:8090"
   $env:PB_SUPERUSER_EMAIL="<your-superuser-email>"
   $env:PB_SUPERUSER_PASSWORD="<your-superuser-password>"
   node pocketbase/seed/import_csv.mjs
   ```
   *(Optional dry-run validation without writing anything: `node pocketbase/seed/import_csv.mjs --dry-run`)*
   *(Optional machine-readable output: `node pocketbase/seed/import_csv.mjs --json`)*
3. Open `/admin/learners` and `/admin/instructors` — both pages now default to **All statuses** and show the exact loaded record counts.
