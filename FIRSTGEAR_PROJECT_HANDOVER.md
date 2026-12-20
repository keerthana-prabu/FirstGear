# FirstGear Driving School Management System — Complete Development Handover

> **Handover Metadata**
> - **Document:** `FIRSTGEAR_PROJECT_HANDOVER.md`
> - **Date:** 2026-12-19
> - **Prepared for:** Continuing development with an AI assistant (Claude)
> - **Repository Root:** `FirstGear-main/FirstGear-main/` (nested inside workspace folder `FirstGear-main/`)
> - **Version Control:** No `.git` directory is present in this copy of the repository.
> - **Last Repository File Timestamp:** `2026-12-19 22:47:23` (unchanged since the original Phase 1 audit; no application source files were modified after the audit).
> - **Implementation Honesty Note:** Phases 1 (Audit) and 2 (BORM Design) are **complete** as documentation/analysis only. **No BORM code (`src/borm/`), service layer (`src/services/`), or automated tests exist in the repository yet.** `frontend/node_modules` is **not installed**, and no PocketBase binary or `pb_data` is bundled.

---

## Table of Contents
1. [Project Overview](#1-project-overview)
2. [Repository Structure](#2-repository-structure)
3. [Original Repository Audit](#3-original-repository-audit)
4. [Current Architecture](#4-current-architecture)
5. [BORM Implementation Status](#5-borm-implementation-status)
6. [Database Documentation](#6-database-documentation)
7. [Frontend Feature Status](#7-frontend-feature-status)
8. [Authentication and Authorization](#8-authentication-and-authorization)
9. [Mock Data Migration](#9-mock-data-migration)
10. [Business Logic](#10-business-logic)
11. [Team Responsibilities](#11-team-responsibilities)
12. [Testing and Execution](#12-testing-and-execution)
13. [Known Problems and Technical Debt](#13-known-problems-and-technical-debt)
14. [Development Roadmap](#14-development-roadmap)
15. [Exact Next Steps](#15-exact-next-steps)

---

## 1. Project Overview

### 1.1 Identity & Business Problem
**FirstGear Driving School Management System** digitizes day-to-day operations for a driving school (references in code/UI place it in **Pune, India** with INR `₹` pricing and Indian 10-digit mobile numbers). Driving schools typically juggle enquiries, learner KYC documents, course enrolments, GST-inclusive fee instalments, instructor shifts, dual-control vehicle availability, lesson cancellations/rescheduling, learner's licence (LL) waiting periods, mock tests, driving skill assessments, and fleet maintenance manually. FirstGear unifies these workflows in a single web application backed by PocketBase.

### 1.2 Target Users & Roles
Derived directly from the `users.role` field in `pocketbase/pb_migrations/1797683397_collections_snapshot.js`:

| Role | Description | Key Capabilities in Schema |
| --- | --- | --- |
| `learner` | Students enrolling in scooter/car courses or refresher lessons | Manage own profile & KYC docs, sign enrolment consent, view courses, enrol & record payments, view invoices, book/cancel/reschedule own lessons, join waitlist, view progress notes, take practice tests, track LL & RTO test dates, submit post-pass review. |
| `parent` | Parent/guardian linked to a learner (`learner_profiles.parent`) | Read-only access to linked learner's profile (`learner_profiles` rule includes `parent = @request.auth.id`). Code comment in `Progress.jsx` also notes future read-only parent reuse. |
| `instructor` | Driving instructors (`instructors` linked to `users`) | View assigned/school learners, profiles, enrollments, vehicles, progress notes; create/update progress notes; view/create leave requests; view/create vehicle logs; update vehicle status; view/update assigned lessons. |
| `admin` | School staff/administrator | Full management across all 16 collections: courses, instructors, vehicles, enquiries, verification, schedules, instructor absence handling, trial booking, leave approvals, licence test results, notifications, payments. |
| *Public (unauthenticated)* | Prospective learners | Browse `courses` (`list`/`view` rules are `""`), use FAQ chatbot, submit public `enquiries` (`create` rule is `""`). |

### 1.3 Main Objectives & Original Business Requirements
- **Learner management:** Profile creation, DOB, address, one-time upload of ID proof, address proof, and passport photo, admin verification/rejection with reason, signed consent form with drawn signature.
- **Instructor management:** Instructor profiles (linked user, gender, shift, vehicle types, hourly rate, active status), leave/sick requests, absence handling.
- **Course enrolment:** Fixed-lesson packages (Two-Wheeler, Car Learner, Car + Licence) and pay-per-lesson Refresher courses, with full or 50/50 payment plans.
- **Lesson scheduling:** 6:00 AM–8:00 PM operating window, shift-aware slot generation, gender preference, home pick-up for cars, trial lessons linked to enquiries, waitlist when slots are full, conflict prevention via unique DB indexes, 3-hour late-cancel policy, school-cancellation rescheduling without deducting lessons.
- **Vehicle management:** Registration tracking, dual-control flag, status (`available` / `broken_down` / `in_workshop`), expected return date, RC/insurance/PUC expiry dates, next service date, document uploads, maintenance/fuel/repair/breakdown/fine logs (`vehicle_logs`).
- **Payments & invoicing:** Record payments (`upi`, `card`, `cash`), GST-inclusive fee breakdown (18% default), separate GST-free government licence fee line, outstanding balance tracking, printable invoices with sequential invoice numbers (`FG-YYYY-NNNN` target format).
- **Licence test tracking:** LL applied/issue dates, 30-day waiting period, 6-month expiry warning/countdown, RTO test booking gated on zero balance due, pass/fail outcomes, post-pass review & next-course recommendation, post-fail extra lessons & new test date.
- **Driving progress evaluation:** Per-lesson instructor remarks, 9-skill JSON ratings (1–5), average skill bars, strengths/weak spots, `ready_for_test` flag combined with ≥ 70% latest practice-test score.
- **Administrative dashboards & notifications:** Daily schedule overview by instructor, mark instructor absent, reassign lessons manually, book trial lessons, in-app notifications (`notifications` collection).

### 1.4 Technology Stack
Verified from `frontend/package.json` and `pocketbase/pb_migrations/`:

| Layer | Technology | Version |
| --- | --- | --- |
| Frontend framework | React (`react`, `react-dom`) | `^19.3.1` |
| Build tool | Vite (`vite`, `@vitejs/plugin-react`) | `^8.4.3` / `^6.3.1` |
| Styling | Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/vite`) | `^4.3.5` |
| Routing | `react-router-dom` | `^7.18.8` |
| Icons | `lucide-react` | `^1.94.0` |
| Date utilities | `date-fns` | `^4.4.0` |
| Signature pad | `react-signature-canvas` | `^1.1.0-alpha.2` |
| Charts (installed, unused so far) | `recharts` | `^3.11.3` |
| Linter | `oxlint` | `^1.97.0` |
| Backend / Database | PocketBase (JS SDK `pocketbase`) | `^0.29.0` |
| Module system | ES Modules (`"type": "module"`) | — |

---

## 2. Repository Structure

### 2.1 Actual Current Directory Tree
Every file currently present in `FirstGear-main/FirstGear-main/`:

```text
FirstGear-main/
├── .gitignore                                 # Ignores node_modules, pocketbase/pb_data, pocketbase/pocketbase.exe
├── FIRSTGEAR_PROJECT_HANDOVER.md              # This handover document (added for handover)
├── frontend/
│   ├── .gitignore
│   ├── .oxlintrc.json                         # Oxlint config (react, oxc plugins)
│   ├── README.md                              # Default Vite React template README
│   ├── index.html                             # Title "FirstGear", Inter Google Font
│   ├── package.json                           # Scripts: dev, build, lint, preview
│   ├── package-lock.json
│   ├── vite.config.js                         # react() + tailwindcss()
│   ├── public/
│   │   ├── favicon.svg
│   │   └── icons.svg
│   └── src/
│       ├── App.jsx                            # BrowserRouter + 12 routes + global <ChatbotWidget />
│       ├── index.css                          # Tailwind v4 @import + @theme design tokens
│       ├── main.jsx                           # React 19 StrictMode root mount
│       ├── assets/
│       │   ├── hero.png
│       │   ├── react.svg
│       │   └── vite.svg
│       ├── components/shared/
│       │   ├── ChatbotWidget.jsx              # Fixed FAQ bot (uses lib/faqItems.js)
│       │   ├── Countdown.jsx                  # Days-left/ago status tile (uses licenceHelpers.toDate)
│       │   ├── Field.jsx                      # Label + input + hint + inline error wrapper
│       │   ├── PageState.jsx                  # Loading / error + Retry / children wrapper
│       │   ├── SkillBars.jsx                  # 9-skill progress bars (1–5)
│       │   ├── SlotPicker.jsx                 # Grid of free/taken lesson slots + waitlist button
│       │   └── TrialLessonModal.jsx           # Modal to schedule trial lesson (local callback)
│       ├── context/
│       │   └── AuthContext.jsx                # EMPTY (0 bytes)
│       ├── hooks/
│       │   ├── useCollection.js               # EMPTY (0 bytes)
│       │   ├── useLoad.js                     # Async loader hook with loading/error/reload
│       │   └── useToast.js                    # EMPTY (0 bytes)
│       ├── lib/
│       │   ├── bFormat.js                     # money(), dateTime(), dateOnly(), inputClass, badgeClass
│       │   ├── constants.js                   # EMPTY (0 bytes)
│       │   ├── courses.js                     # Hardcoded 4 courses (slug IDs) + EXTRA_LESSON_PRICE
│       │   ├── faqItems.js                    # Static 8-item FAQ array for ChatbotWidget
│       │   ├── format.js                      # EMPTY (0 bytes)
│       │   ├── licenceHelpers.js              # Pure LL date/status calculations
│       │   ├── memberBApi.js                  # All existing PocketBase CRUD calls (304 lines)
│       │   ├── mockData.js                    # Mock slots, lessons, reschedule & admin schedule data
│       │   ├── paymentHelpers.js              # Pure GST, payment plan, balance & invoice maths
│       │   ├── pb.js                          # PocketBase SDK client singleton (5 lines)
│       │   ├── progressHelpers.js             # Pure skill averages & ready-for-test rules
│       │   └── questionBank.js                # Static 10-question practice quiz + Fisher-Yates shuffle
│       ├── pages/
│       │   ├── admin/
│       │   │   └── Schedule.jsx               # Unrouted mock admin schedule & absence/trial UI
│       │   ├── learner/
│       │   │   ├── Book.jsx                   # Unrouted mock lesson booking UI
│       │   │   ├── CourseCheckout.jsx         # Routed: enrol + first payment (DB)
│       │   │   ├── Courses.jsx                # Routed: course catalog + preview modal (DB)
│       │   │   ├── Dashboard.jsx              # Routed: learner home summary (DB)
│       │   │   ├── EnrolForm.jsx              # Routed: consent + drawn signature (DB)
│       │   │   ├── Invoice.jsx                # Routed: printable GST invoice (DB)
│       │   │   ├── Licence.jsx                # Routed: LL stepper/countdown/review/fail (DB + static courses.js)
│       │   │   ├── MyLessons.jsx              # Unrouted mock lesson history/cancel UI
│       │   │   ├── Payments.jsx               # Routed: balance due + pay balance + history (DB)
│       │   │   ├── PracticeTest.jsx           # Routed: 10-question quiz + DB attempts
│       │   │   ├── Profile.jsx                # Routed: DOB/address/docs upload (DB)
│       │   │   ├── Progress.jsx               # Routed: skill bars + instructor notes (DB)
│       │   │   └── Reschedule.jsx             # Unrouted mock school-cancel reschedule UI
│       │   └── public/
│       │       ├── DevLogin.jsx               # Unrouted temp login (IMPORTS lib/pb.js directly!)
│       │       ├── EnquiryForm.jsx            # Routed: public enquiry form (DB)
│       │       └── Home.jsx                   # Routed: landing page (static lib/courses.js)
│       └── routes/
│           ├── navConfig.js                   # EMPTY (0 bytes)
│           └── ProtectedRoute.jsx             # EMPTY (0 bytes)
└── pocketbase/
    └── pb_migrations/
        ├── 1797676262_updated_users.js        # Early users edit (renamed name->Name, added temp text)
        ├── 1797676290_updated_users.js        # Restored Name->name
        ├── 1797676559_updated_users.js        # Renamed text->phone, added temp text2
        ├── 1797676950_updated_users.js        # Removed text2, added temp text, added required role select
        ├── 1797676991_updated_users.js        # Removed temp text
        ├── 1797681427_updated_users.js        # Set users rules (allowed reading instructors)
        ├── 1797683242_updated_users.js        # Removed learner read access to instructor users
        └── 1797683397_collections_snapshot.js # Full snapshot of all 16 app + 5 system collections
```

### 2.2 Directory & File Responsibilities
| Area | Current Location | Status |
| --- | --- | --- |
| Frontend app | `frontend/` | Present (`node_modules` missing) |
| Backend / DB | `pocketbase/` | Migrations only; no binary, `pb_data`, or `pb_hooks` |
| Database migrations | `pocketbase/pb_migrations/` | 8 files present |
| ORM (`src/borm/`) | *(does not exist yet)* | **Pending (Phase 3)** |
| Services (`src/services/`) | *(does not exist yet)* | **Pending (Phase 3)** |
| Models (`src/borm/models/`) | *(does not exist yet)* | **Pending (Phase 3)** |
| Components | `frontend/src/components/shared/` | 7 working components |
| Pages | `frontend/src/pages/{public,learner,admin}/` | 17 files (12 routed, 5 unrouted) |
| Authentication | `src/context/AuthContext.jsx`, `src/routes/ProtectedRoute.jsx`, `src/pages/public/DevLogin.jsx` | Context & route guard empty; DevLogin unrouted & uses `pb.js` directly |
| Hooks | `frontend/src/hooks/` | `useLoad.js` works; `useCollection.js` & `useToast.js` empty |
| Configuration | `frontend/package.json`, `vite.config.js`, `.oxlintrc.json`, `index.css`, `index.html` | Present; no `.env` file |

### 2.3 Empty & Missing Files
**7 empty (0-byte) placeholder files:**
- `frontend/src/context/AuthContext.jsx`
- `frontend/src/hooks/useCollection.js`
- `frontend/src/hooks/useToast.js`
- `frontend/src/lib/constants.js`
- `frontend/src/lib/format.js`
- `frontend/src/routes/navConfig.js`
- `frontend/src/routes/ProtectedRoute.jsx`

**Missing files referenced by code/comments:**
- `pocketbase/pb_hooks/invoice.pb.js` (referenced by `memberBApi.js` comments for `FG-YYYY-NNNN` invoice generation)
- `frontend/.env` / `.env.example` (for `VITE_PB_URL`)
- `frontend/src/pages/public/Login.jsx` (linked as `/login` from `Home.jsx:29`)
- `frontend/src/components/shared/InvoiceView.jsx` (comment in `Invoice.jsx:2`)
- `frontend/src/layouts/*` (comments in `Home.jsx:2` and `ChatbotWidget.jsx:2` reference `PublicLayout`)
- `frontend/node_modules/` (run `npm install`)
- `pocketbase/pocketbase.exe` and `pocketbase/pb_data/` (gitignored; required locally to run PocketBase)

---

## 3. Original Repository Audit

Nothing in the codebase has changed since the original audit, so the baseline state matches the current repository exactly:

- **Existing frontend functionality:** 11 learner/public pages (`EnquiryForm`, `Dashboard`, `Profile`, `EnrolForm`, `Courses`, `CourseCheckout`, `Payments`, `Invoice`, `Licence`, `Progress`, `PracticeTest`) are already coded against real PocketBase operations via `src/lib/memberBApi.js`. 1 page (`Home`) uses static `lib/courses.js`. 4 pages (`Book`, `MyLessons`, `Reschedule`, `Schedule`) are complete UI prototypes backed by `lib/mockData.js`. 1 temporary page (`DevLogin`) handles dev auth.
- **Existing PocketBase integration:** Only 3 files touch PocketBase (`src/lib/pb.js`, `src/lib/memberBApi.js`, `src/pages/public/DevLogin.jsx`).
- **Existing collections:** 16 application collections (plus 5 system collections) fully defined in `1797683397_collections_snapshot.js`.
- **Existing mock data:** `src/lib/mockData.js` (scheduling/lessons/instructors/reschedule/admin/trial) and `src/lib/courses.js` (4 hardcoded courses with slug IDs). `faqItems.js` and `questionBank.js` are intentional static content.
- **Existing API functions:** All 19 exported/internal DB functions live in `src/lib/memberBApi.js` (see Section 4.1).
- **Existing authentication:** No `AuthContext`, no `ProtectedRoute`, no `/login` route. Only unrouted `DevLogin.jsx` calls `pb.collection('users').authWithPassword(...)`.
- **Existing routing:** `App.jsx` defines 12 routes and lacks `/login`, `/learner/book`, `/learner/my-lessons`, `/learner/reschedule`, `/admin/schedule`, and a `*` fallback route.
- **Known bugs & architectural issues:**
  - `users` view/list rule regression (`1797683242_updated_users.js`) hides instructor names from learners expanding `instructor.user`.
  - Missing `pocketbase/pb_hooks/invoice.pb.js` leaves invoices with `TMP-<timestamp>-<random>`.
  - `Invoice.jsx` and `Progress.jsx` read PocketBase-specific `record.expand` shapes directly.
  - `useLoad.js` imports `friendlyError` from `memberBApi.js`.
  - `DevLogin.jsx` imports `pb.js` directly.
  - `Book.jsx` has an unused `formatTime` import.
  - Gender vocabulary mismatch: `mockData.js` / `Book.jsx` use `'woman'` / `'man'`, whereas DB `instructors.gender` uses `'female'` / `'male'`.
  - Client-writable API rules on `enrollments`, `licence_records`, and `learner_profiles` allow learners to alter sensitive fields.
  - `createEnrolment()` performs 3 sequential writes without rollback on partial failure.
  - `Licence.jsx` matches DB course names against static `lib/courses.js` to suggest the next course.
  - No `node_modules` installed; no test suite configured.

---

## 4. Current Architecture

### 4.1 Actually Implemented Architecture (Current State)
```mermaid
flowchart TD
  Pages["Routed Pages (11 DB-backed)"] --> Api["src/lib/memberBApi.js"]
  UseLoad["src/hooks/useLoad.js"] -->|"friendlyError"| Api
  Api --> PBClient["src/lib/pb.js (PocketBase SDK)"]
  DevLogin["src/pages/public/DevLogin.jsx (unrouted)"] --> PBClient
  PBClient --> PB["PocketBase Server (127.0.0.1:8090)"]

  MockPages["Book / MyLessons / Reschedule / Schedule (unrouted)"] --> Mock["src/lib/mockData.js"]
  Home["Home.jsx"] --> StaticCourses["src/lib/courses.js"]
  Licence["Licence.jsx"] --> Api
  Licence --> StaticCourses
```

**Current `memberBApi.js` functions (all still in place):**
- Auth helpers: `me()` (internal), `currentUserName()`
- Utilities: `friendlyError(err)`, `showTime(value)`, `fileUrl(record, filename)`, `NO_CANCEL = { requestKey: null }`
- Courses: `fetchCourses()`, `fetchCourse(id)`
- Enquiries: `createEnquiry(data)`
- Profile: `fetchMyProfile()`, `saveProfile(existing, { dob, address, files })`, `saveConsent(profile, { name, signatureDataUrl })`
- Enrolments & payments: `fetchMyEnrollment()`, `recordPayment(...)` (internal), `createEnrolment({ course, method, now })`, `payBalance(enrollmentId, method)`, `fetchPayments()`, `fetchPayment(id)`
- Lessons / progress / quiz: `fetchNextLesson()`, `fetchNotes()`, `fetchAttempts()`, `saveAttempt(score, total)`
- Licence: `fetchLicence()`, `saveReview(licence, rating, text)`, `saveTestDate(licence, date)`

### 4.2 Target Architecture (Approved Design — NOT Yet Implemented)
```mermaid
flowchart LR
  UI["React UI (Pages, Components, Hooks, Context)"] --> SVC["Application Services (src/services/*)"]
  SVC --> BORM["Custom BORM (BaseModel, Models, Query, Errors, Auth)"]
  BORM --> ADAPTER["PocketBaseAdapter (src/borm/PocketBaseAdapter.js)"]
  ADAPTER --> PB["PocketBase Database"]
```

**Why BORM exists in this project:**
- **BORM** is FirstGear's lightweight custom Object-Relational Mapper / data-access layer tailored to its 16 PocketBase collections.
- It decouples React UI and business logic from the PocketBase SDK, enforces one consistent CRUD/query/error/auth contract, prevents raw `record.expand` and `err.response.data` leakage into components, and allows unit testing services/models with a mock adapter without running PocketBase.
- **Strict Boundary Rule:** Only `src/borm/PocketBaseAdapter.js` may import `pocketbase`. No React page, component, hook, context, or service may import `pocketbase` or `src/lib/pb.js`. (`src/lib/pb.js` should be left untouched/unused rather than deleted to respect the non-destructive policy.)
- **Models** (`src/borm/models/*.js`) represent the 16 actual PocketBase collections using exact field names only (storing raw relation ID strings on the field itself, e.g. `enrollment.course`, and recursively hydrated related model instances inside `this.expanded`).
- **Services** (`src/services/*.js`) hold orchestration and business rules (e.g., enrolment + payment sequence, balance re-fetch, slot availability calculation, cancellation fee rules, DTO shaping for views) and delegate all persistence strictly to BORM models and `borm/auth`.

---

## 5. BORM Implementation Status

> [!WARNING]
> **Every BORM item below is currently PENDING (not yet created in the repository).** Phase 2 produced a design specification only (stored in the prior assistant session artifact, not in the repo). The table below tracks what must be built in Phase 3.

| Component | Status | Planned File Path | Purpose & Design | Tested? | Known Limitations |
| --- | --- | --- | --- | --- | --- |
| `PocketBaseAdapter` | Pending | `frontend/src/borm/PocketBaseAdapter.js` | **Sole** importer of `pocketbase`. Owns `new PocketBase(VITE_PB_URL \|\| 'http://127.0.0.1:8090')`. Applies `requestKey: null`. Translates BORM queries, normalizes records to `{ ...fields, id, created, updated, _expanded }`, wraps auth & `getFileUrl`, maps SDK errors to `BormError`. | No | Not yet implemented; no live PB instance in workspace. |
| `BaseModel` | Pending | `frontend/src/borm/BaseModel.js` | Abstract base class defining `collectionName`, `fields` (whitelist of exact schema fields), `relations` (target model map). Keeps FK IDs untouched and hydrates `_expanded` recursively into `this.expanded`. Exposes `getExpanded(path)`, `toJSON()`, `save()`, `remove()`. | No | Not yet implemented. |
| `create` | Pending | `BaseModel.js` + `PocketBaseAdapter.js` | `Model.create(data, { expand })`. Accepts plain object (filtered by `fields`) **or** `FormData` (pass-through for file uploads). Returns `Model` instance. | No | Needs `FormData` support for `learner_profiles` & `vehicles.documents`. |
| `findById` | Pending | `BaseModel.js` + `PocketBaseAdapter.js` | `Model.findById(id, { expand, fields })`. Returns `Model` instance or `null` on 404. | No | Not yet implemented. |
| `findMany` / `findFirst` / `findAll` | Pending | `BaseModel.js` + `PocketBaseAdapter.js` | `findMany(query)` returns `{ items: Model[], page, perPage, totalItems, totalPages }`. `findFirst(query)` returns `Model \| null`. `findAll(query)` returns `Model[]` (wraps `getFullList`). | No | Not yet implemented. |
| `update` | Pending | `BaseModel.js` + `PocketBaseAdapter.js` | `Model.update(id, data, { expand })`. Supports plain object or `FormData`. Returns updated `Model` instance. | No | Not yet implemented. |
| `delete` | Pending | `BaseModel.js` + `PocketBaseAdapter.js` | `Model.delete(id)`. Returns `true`. | No | Not yet implemented. |
| Filtering | Pending | `frontend/src/borm/query.js` | Declarative `where: [{ field, op, value }]` or `{ field: value }`. Ops: `=`, `!=`, `>`, `>=`, `<`, `<=`, `~`, `!~`, `in`, `notIn`. Values safely escaped inside `PocketBaseAdapter` via `pb.filter(...)`. | No | Must prevent raw PB filter strings leaking into services/UI. |
| Sorting | Pending | `frontend/src/borm/query.js` | `sort: '-created'` or `['date', 'start_time']`. | No | Not yet implemented. |
| Pagination | Pending | `frontend/src/borm/query.js` | `page` (default `1`), `perPage` (default `20`), returns `{ items, page, perPage, totalItems, totalPages }`. | No | Not yet implemented. |
| Relationship expansion | Pending | `BaseModel.js` + `models/index.js` | `expand: ['instructor.user', 'vehicle']` recursively hydrated via static `relations` metadata into `model.expanded` + `model.getExpanded('instructor.user')`. | No | `instructor.user` expansion returns empty for learners until `users` API rule allows reading instructors. |
| Error handling | Pending | `frontend/src/borm/errors.js` | `BormError` base + `BormNetworkError` (0), `BormAuthError` (401), `BormForbiddenError` (403), `BormNotFoundError` (404), `BormValidationError` (400 + `fieldErrors`), `BormConflictError` (unique index violation). Exports `friendlyError(err)`. | No | Not yet implemented. (`friendlyError` currently lives in `memberBApi.js`.) |
| Authentication integration | Pending | `frontend/src/borm/auth.js` | Facade over `adapter.auth`: `login`, `register`, `logout`, `refresh`, `getCurrentUser`, `requireUser`, `onChange`. Never exposes `pb.authStore`. | No | Not yet implemented. |
| Validation | Pending | `BaseModel.js` + services | Optional schema field whitelist (`fields`) on plain payloads to prevent sending invented fields; domain/form validation remains in services/forms. | No | No runtime type validator planned unless added later. |
| Unit tests | Pending | *(e.g. `frontend/src/borm/__tests__/`)* | Test `BaseModel`, `query`, `errors`, `auth`, and `PocketBaseAdapter` mapping via `node --test` (or Vitest) using a mock adapter. | No | No test runner configured in `package.json`. |
| Integration tests | Pending | *(TBD)* | Live CRUD/auth/upload/expand/conflict tests against a local PocketBase server seeded with `1797683397_collections_snapshot.js`. | No | Blocked until PocketBase binary & test DB exist locally. |

### 5.1 Design Specification Code Examples (ILLUSTRATIVE — NOT YET IMPLEMENTED)

```js
// Example target usage inside src/services/lessonService.js (does NOT exist yet)
import { Lesson, bormAuth } from '../borm';

export async function getNextLesson() {
  const user = bormAuth.requireUser();
  const today = new Date().toISOString().slice(0, 10);

  const lesson = await Lesson.findFirst({
    where: [
      { field: 'learner', op: '=', value: user.id },
      { field: 'status', op: '=', value: 'booked' },
      { field: 'date', op: '>=', value: today },
    ],
    sort: ['date', 'start_time'],
    expand: ['instructor.user', 'vehicle'],
  });

  if (!lesson) return null;
  const vehicle = lesson.getExpanded('vehicle');
  const instructorUser = lesson.getExpanded('instructor.user');

  return {
    id: lesson.id,
    date: lesson.date,
    startTime: lesson.start_time,
    instructor: instructorUser?.name || 'Your instructor',
    vehicle: vehicle ? `${vehicle.model} (${vehicle.reg_no})` : '',
    pickup: lesson.pickup ? lesson.pickup_address : '',
  };
}
```

```js
// Example target usage for FormData upload inside src/services/learnerService.js
import { LearnerProfile, bormAuth } from '../borm';

export async function saveProfile(existing, { dob, address, files }) {
  const fd = new FormData();
  fd.append('dob', dob);
  fd.append('address', address);
  // append file fields & verification_status logic...

  if (existing) {
    return LearnerProfile.update(existing.id, fd);
  }
  fd.append('user', bormAuth.requireUser().id);
  fd.append('stage', 'documents_pending');
  return LearnerProfile.create(fd);
}
```

---

## 6. Database Documentation

All schemas, types, indexes, and rules below are extracted directly from `pocketbase/pb_migrations/1797683397_collections_snapshot.js`.
- **Total collections:** 21 (16 application collections + 5 PocketBase system collections: `_mfas`, `_otps`, `_externalAuths`, `_authOrigins`, `_superusers`).
- **Common fields on every app collection:** `id` (`text`, required), `created` (`autodate`, `onCreate: true`), `updated` (`autodate`, `onCreate: true, onUpdate: true`). Omitted from field tables below for brevity unless relevant.
- **No fields are invented.**

### 6.1 Migration History Summary
| Migration File | Effect |
| --- | --- |
| `1797676262_updated_users.js` | Renamed `name` → `Name`, cleared oauth2 `mappedFields.name`, added temp `text`. |
| `1797676290_updated_users.js` | Restored `Name` → `name`. |
| `1797676559_updated_users.js` | Renamed `text` → `phone`, added temp `text2`. |
| `1797676950_updated_users.js` | Removed `text2`, added temp `text`, added required `role` select (`learner`, `parent`, `instructor`, `admin`). |
| `1797676991_updated_users.js` | Removed temp `text`. |
| `1797681427_updated_users.js` | Set `users` API rules; allowed authenticated users to list/view `role = "instructor"`. |
| `1797683242_updated_users.js` | **Removed** `(@request.auth.id != "" && role = "instructor")` from `users` `listRule` and `viewRule`. |
| `1797683397_collections_snapshot.js` | Full snapshot of all 21 collections (source of truth below). |

### 6.2 Collection-by-Collection Reference

#### 1. `users` (`id: _pb_users_auth_`, type: `auth`)
- **Fields:** `email` (`email`, required), `name` (`text`), `avatar` (`file`, maxSelect 1, image MIME types), `phone` (`text`), `role` (`select`, required, `maxSelect: 0`, values: `learner | parent | instructor | admin`). *(Also has built-in auth system fields: `password`, `tokenKey`, `emailVisibility`, `verified`.)*
- **Indexes:** Unique `email` (where non-empty), unique `tokenKey`.
- **Rules:**
  - `list` / `view`: `id = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor"`
  - `create`: `@request.body.role = "learner"`
  - `update`: `(id = @request.auth.id && @request.body.role:isset = false) || @request.auth.role = "admin"`
  - `delete`: `@request.auth.role = "admin"`

#### 2. `courses` (`id: coursescol00000`, type: `base`)
- **Fields:** `name` (`text`, required), `vehicle_type` (`select`: `car | scooter`), `price` (`number`), `price_type` (`select`: `fixed | per_lesson`), `lessons_count` (`number`), `lesson_minutes` (`number`), `description` (`text`), `includes` (`text`, newline-separated list items).
- **Rules:** `list` / `view`: `""` (public). `create` / `update` / `delete`: `@request.auth.role = "admin"`.

#### 3. `instructors` (`id: instructocol000`, type: `base`)
- **Fields:** `user` (`relation` → `users`, required, max 1), `gender` (`select`: `male | female`), `shift` (`select`: `morning | evening`), `vehicle_types` (`select`, max 2: `car | scooter`), `hourly_rate` (`number`), `active` (`bool`).
- **Rules:** `list` / `view`: `@request.auth.id != ""`. `create` / `update` / `delete`: `@request.auth.role = "admin"`.

#### 4. `vehicles` (`id: vehiclescol0000`, type: `base`)
- **Fields:** `reg_no` (`text`, required), `type` (`select`: `car | scooter`), `model` (`text`), `dual_control` (`bool`), `status` (`select`: `available | broken_down | in_workshop`), `expected_back` (`date`), `rc_expiry` (`date`), `insurance_expiry` (`date`), `puc_expiry` (`date`), `next_service_date` (`date`), `documents` (`file`, max 10, max 10 MB each).
- **Indexes:** Unique `idx_vehicles_reg_no` on `reg_no`.
- **Rules:** `list` / `view`: `@request.auth.id != ""`. `update`: `@request.auth.role = "admin" || @request.auth.role = "instructor"`. `create` / `delete`: `@request.auth.role = "admin"`.

#### 5. `learner_profiles` (`id: learnerprcol000`, type: `base`)
- **Fields:** `user` (`relation` → `users`, required, max 1), `parent` (`relation` → `users`, max 1), `dob` (`date`), `address` (`text`), `id_proof` (`file`, max 1, 10 MB), `address_proof` (`file`, max 1, 10 MB), `photo` (`file`, max 1, 10 MB), `verification_status` (`select`: `pending | verified | rejected`), `reject_reason` (`text`), `stage` (`select`: `documents_pending | documents_verified | enrolled | learning | ll_applied | licence_issued | test_eligible | test_booked | passed | failed`), `consent_name` (`text`), `consent_signed_at` (`date`), `signature` (`file`, max 1, 10 MB).
- **Indexes:** Unique `idx_learner_profiles_user` on `user`.
- **Rules:** `list` / `view`: `user = @request.auth.id || parent = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor"`. `create`: `@request.body.user = @request.auth.id || @request.auth.role = "admin"`. `update`: `user = @request.auth.id || @request.auth.role = "admin"`. `delete`: `@request.auth.role = "admin"`.

#### 6. `enrollments` (`id: enrollmencol000`, type: `base`)
- **Fields:** `learner` (`relation` → `users`, required, max 1), `course` (`relation` → `courses`, required, max 1), `status` (`select`: `pending_payment | active | completed | cancelled`), `lessons_total` (`number`), `lessons_used` (`number`), `extra_lessons` (`number`), `amount_total` (`number`), `amount_paid` (`number`).
- **Rules:** `list` / `view`: `learner = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor"`. `create`: `@request.auth.id != ""` *(broad — does not check `learner = @request.auth.id`)*. `update`: `learner = @request.auth.id || @request.auth.role = "admin"`. `delete`: `@request.auth.role = "admin"`.

#### 7. `payments` (`id: paymentscol0000`, type: `base`)
- **Fields:** `enrollment` (`relation` → `enrollments`, max 1), `learner` (`relation` → `users`, required, max 1), `amount` (`number`), `method` (`select`: `upi | card | cash`), `type` (`select`: `course | extra | refresher | licence_service`), `gst_amount` (`number`), `govt_fee` (`number`), `invoice_no` (`text`), `paid_at` (`date`).
- **Indexes:** Unique partial `idx_payments_invoice_no` on `invoice_no` WHERE `invoice_no != ''`.
- **Rules:** `list` / `view`: `learner = @request.auth.id || @request.auth.role = "admin"`. `create`: `@request.body.learner = @request.auth.id || @request.auth.role = "admin"`. `update` / `delete`: `@request.auth.role = "admin"`.

#### 8. `enquiries` (`id: enquiriescol000`, type: `base`)
- **Fields:** `name` (`text`, required), `phone` (`text`, required), `email` (`email`), `vehicle_type` (`select`: `car | scooter`), `has_learner_licence` (`bool`), `preferred_time` (`text`), `pickup_address` (`text`), `message` (`text`), `source` (`select`: `web | call | walkin | whatsapp`), `status` (`select`: `new | contacted | trial_booked | enrolled | lost`), `notes` (`text`).
- **Rules:** `create`: `""` (public). `list` / `view` / `update` / `delete`: `@request.auth.role = "admin"`.

#### 9. `lessons` (`id: lessonscol00000`, type: `base`)
- **Fields:** `enrollment` (`relation` → `enrollments`, max 1), `learner` (`relation` → `users`, max 1), `enquiry` (`relation` → `enquiries`, max 1), `is_trial` (`bool`), `instructor` (`relation` → `instructors`, max 1), `vehicle` (`relation` → `vehicles`, max 1), `date` (`text`), `start_time` (`text`), `end_time` (`text`), `lesson_no` (`number`), `status` (`select`: `booked | completed | cancelled_free | cancelled_late | cancelled_by_school | needs_reschedule | no_show`), `pickup` (`bool`), `pickup_address` (`text`).
- **Indexes:**
  - Unique partial `idx_lessons_instructor_slot` on `(instructor, date, start_time)` WHERE `status IN ('booked','completed')`
  - Unique partial `idx_lessons_vehicle_slot` on `(vehicle, date, start_time)` WHERE `status IN ('booked','completed')`
- **Rules:** `list` / `view` / `update`: `learner = @request.auth.id || instructor.user = @request.auth.id || @request.auth.role = "admin"`. `create`: `@request.body.learner = @request.auth.id || @request.auth.role = "admin"`. `delete`: `@request.auth.role = "admin"`.

#### 10. `waitlist` (`id: waitlistcol0000`, type: `base`)
- **Fields:** `learner` (`relation` → `users`, required, max 1), `date` (`text`), `start_time` (`text`), `vehicle_type` (`select`: `car | scooter`), `status` (`select`: `waiting | promoted | expired`).
- **Rules:** `list` / `view`: `learner = @request.auth.id || @request.auth.role = "admin"`. `create`: `@request.body.learner = @request.auth.id`. `update` / `delete`: `learner = @request.auth.id || @request.auth.role = "admin"`.

#### 11. `progress_notes` (`id: progressncol000`, type: `base`)
- **Fields:** `lesson` (`relation` → `lessons`, max 1), `learner` (`relation` → `users`, required, max 1), `instructor` (`relation` → `instructors`, max 1), `skills` (`json`), `remark` (`text`), `ready_for_test` (`bool`).
- **Rules:** `list` / `view`: `learner = @request.auth.id || @request.auth.role = "admin" || @request.auth.role = "instructor"`. `create`: `@request.auth.role = "admin" || @request.auth.role = "instructor"`. `update`: `instructor.user = @request.auth.id || @request.auth.role = "admin"`. `delete`: `@request.auth.role = "admin"`.

#### 12. `practice_attempts` (`id: practiceacol000`, type: `base`)
- **Fields:** `learner` (`relation` → `users`, required, max 1), `score` (`number`), `total` (`number`), `taken_at` (`date`).
- **Rules:** `list` / `view`: `learner = @request.auth.id || @request.auth.role = "admin"`. `create`: `@request.body.learner = @request.auth.id`. `update` / `delete`: `@request.auth.role = "admin"`.

#### 13. `leave_requests` (`id: leaverequcol000`, type: `base`)
- **Fields:** `instructor` (`relation` → `instructors`, required, max 1), `from_date` (`date`), `to_date` (`date`), `type` (`select`: `leave | sick`), `reason` (`text`), `status` (`select`: `pending | approved | rejected`).
- **Rules:** `list` / `view`: `instructor.user = @request.auth.id || @request.auth.role = "admin"`. `create`: `@request.auth.role = "admin" || @request.auth.role = "instructor"`. `update` / `delete`: `@request.auth.role = "admin"`.

#### 14. `licence_records` (`id: licencerecol000`, type: `base`)
- **Fields:** `learner` (`relation` → `users`, required, max 1), `ll_applied_date` (`date`), `ll_issue_date` (`date`), `test_date` (`date`), `test_result` (`select`: `pending | pass | fail`), `review_rating` (`number`), `review_text` (`text`), `marked_by` (`relation` → `users`, max 1).
- **Rules:** `list` / `view` / `create` / `update`: `learner = @request.auth.id || @request.auth.role = "admin"`. `delete`: `@request.auth.role = "admin"`.

#### 15. `vehicle_logs` (`id: vehiclelocol000`, type: `base`)
- **Fields:** `vehicle` (`relation` → `vehicles`, required, max 1), `kind` (`select`: `fuel | service | repair | breakdown | fine`), `cost` (`number`), `note` (`text`), `date` (`date`), `incident_at` (`date`).
- **Rules:** `list` / `view` / `create`: `@request.auth.role = "admin" || @request.auth.role = "instructor"`. `update` / `delete`: `@request.auth.role = "admin"`.

#### 16. `notifications` (`id: notificatcol000`, type: `base`)
- **Fields:** `user` (`relation` → `users`, required, max 1), `title` (`text`), `body` (`text`), `read` (`bool`), `link` (`text`).
- **Rules:** `list` / `view`: `user = @request.auth.id || @request.auth.role = "admin"`. `create`: `@request.auth.role = "admin"`. `update`: `user = @request.auth.id`. `delete`: `user = @request.auth.id || @request.auth.role = "admin"`.

### 6.3 Entity Relationship Overview
```mermaid
erDiagram
  users ||--o| learner_profiles : "user"
  users ||--o{ learner_profiles : "parent"
  users ||--o| instructors : "user"
  users ||--o{ enrollments : "learner"
  courses ||--o{ enrollments : "course"
  enrollments ||--o{ payments : "enrollment"
  users ||--o{ payments : "learner"
  enrollments ||--o{ lessons : "enrollment"
  users ||--o{ lessons : "learner"
  enquiries ||--o{ lessons : "enquiry"
  instructors ||--o{ lessons : "instructor"
  vehicles ||--o{ lessons : "vehicle"
  users ||--o{ waitlist : "learner"
  lessons ||--o{ progress_notes : "lesson"
  users ||--o{ progress_notes : "learner"
  instructors ||--o{ progress_notes : "instructor"
  users ||--o{ practice_attempts : "learner"
  instructors ||--o{ leave_requests : "instructor"
  users ||--o{ licence_records : "learner"
  users ||--o{ licence_records : "marked_by"
  vehicles ||--o{ vehicle_logs : "vehicle"
  users ||--o{ notifications : "user"
```

---

## 7. Frontend Feature Status

> Note: **"Connected" below means coded against `memberBApi.js` (NOT BORM). None of the pages have been executed or tested in this environment because `node_modules` and PocketBase are not set up here.**

| Feature / Page | Route in `App.jsx` | File Path | Status | Dependencies |
| --- | --- | --- | --- | --- |
| Landing Page | `/` | `frontend/src/pages/public/Home.jsx` | Using mock/static data (not tested) | `lib/courses.js`, `lib/bFormat.js`. Links to missing `/login`. |
| Enquiry Form | `/enquiry` | `frontend/src/pages/public/EnquiryForm.jsx` | Coded for real DB via `memberBApi` (not tested) | `memberBApi.createEnquiry`, `Field`, `bFormat`. |
| Dev Login | *(unrouted)* | `frontend/src/pages/public/DevLogin.jsx` | Partially connected / unrouted (not tested) | **Directly imports `lib/pb.js`**, `memberBApi.friendlyError`. |
| Real Login / Signup | *(missing)* | *(does not exist)* | Not implemented | Linked from `Home.jsx` as `/login`. |
| Learner Dashboard | `/learner/dashboard` | `frontend/src/pages/learner/Dashboard.jsx` | Coded for real DB via `memberBApi` (not tested) | 6 `memberBApi` calls + `licenceHelpers`, `paymentHelpers`, `progressHelpers`. Links to unrouted `/learner/book`. |
| Learner Profile & Docs | `/learner/profile` | `frontend/src/pages/learner/Profile.jsx` | Coded for real DB via `memberBApi` (not tested) | `fetchMyProfile`, `saveProfile`, `fileUrl`, `currentUserName`. |
| Signed Enrolment Form | `/learner/enrol` | `frontend/src/pages/learner/EnrolForm.jsx` | Coded for real DB via `memberBApi` (not tested) | `fetchMyProfile`, `saveConsent`, `react-signature-canvas`. |
| Courses Catalog | `/learner/courses` | `frontend/src/pages/learner/Courses.jsx` | Coded for real DB via `memberBApi` (not tested) | `fetchCourses`. Links to `/learner/checkout/:courseId`. |
| Course Checkout | `/learner/checkout/:courseId` | `frontend/src/pages/learner/CourseCheckout.jsx` | Coded for real DB via `memberBApi` (not tested) | `fetchCourse`, `fetchMyEnrollment`, `createEnrolment`, `paymentHelpers`. Links to unrouted `/learner/book`. |
| Payments & Balance | `/learner/payments` | `frontend/src/pages/learner/Payments.jsx` | Coded for real DB via `memberBApi` (not tested) | `fetchMyEnrollment`, `fetchPayments`, `payBalance`, `paymentHelpers`. |
| Invoice View | `/learner/invoice/:paymentId` | `frontend/src/pages/learner/Invoice.jsx` | Coded for real DB via `memberBApi` (not tested) | `fetchPayment` (reads raw `payment.expand`), `paymentHelpers`. |
| Licence Journey | `/learner/licence` | `frontend/src/pages/learner/Licence.jsx` | Partially connected (DB + static `courses.js`, not tested) | `fetchLicence`, `fetchMyEnrollment`, `fetchMyProfile`, `saveReview`, `saveTestDate`, `lib/courses.js`. Links to unrouted `/learner/book`. |
| Progress & Skills | `/learner/progress` | `frontend/src/pages/learner/Progress.jsx` | Coded for real DB via `memberBApi` (not tested) | `fetchNotes` (reads raw `n.expand`), `fetchAttempts`, `SkillBars`. |
| Practice Test | `/learner/practice-test` | `frontend/src/pages/learner/PracticeTest.jsx` | Coded for real DB via `memberBApi` (not tested) | `fetchAttempts`, `saveAttempt`, static `questionBank.js`. |
| Lesson Booking | *(unrouted)* | `frontend/src/pages/learner/Book.jsx` | Using mock data (not tested) | `lib/mockData.js`, `SlotPicker`. |
| My Lessons | *(unrouted)* | `frontend/src/pages/learner/MyLessons.jsx` | Using mock data (not tested) | `lib/mockData.js`. |
| Reschedule (School Cancel) | *(unrouted)* | `frontend/src/pages/learner/Reschedule.jsx` | Using mock data (not tested) | `lib/mockData.js`. |
| Admin Today's Schedule | *(unrouted)* | `frontend/src/pages/admin/Schedule.jsx` | Using mock data (not tested) | `lib/mockData.js`, `TrialLessonModal`. |
| FAQ Chatbot Widget | Global in `App.jsx` | `frontend/src/components/shared/ChatbotWidget.jsx` | UI only / static FAQ (not tested) | `lib/faqItems.js`. |
| Other Admin / Instructor / Parent Pages | *(missing)* | *(none exist)* | Not implemented | No pages yet for enquiries admin, document verification, instructors, leave requests, vehicles/logs, licence marking, instructor lessons/notes, parent view, notifications. |

---

## 8. Authentication and Authorization

- **Current mechanism:** PocketBase password auth (`pb.collection('users').authWithPassword(email, password)`) exists **only** in the unrouted `frontend/src/pages/public/DevLogin.jsx`.
- **Session persistence:** Relies on PocketBase SDK's default `pb.authStore` (browser `localStorage`), accessed via `pb.authStore.record?.id` and `pb.authStore.record?.name` inside `memberBApi.js`.
- **User roles:** `learner`, `parent`, `instructor`, `admin` (required `select` field on `users`). Self-registration rule allows only `role = "learner"`.
- **`AuthContext.jsx`:** Empty (0 bytes). No React auth state or session change subscription.
- **`ProtectedRoute.jsx`:** Empty (0 bytes). All `/learner/*` routes in `App.jsx` are completely unguarded.
- **Role-based access (frontend):** Not implemented. `navConfig.js` is empty (0 bytes).
- **Existing permission problems (PocketBase API rules):**
  1. `users` `listRule`/`viewRule` (changed in `1797683242_updated_users.js`) **blocks learners from viewing instructor user records**, so `instructor.user` expand returns missing data and UI falls back to `'Your instructor'`.
  2. `enrollments.createRule` is `@request.auth.id != ""` (does not enforce `@request.body.learner = @request.auth.id`).
  3. `enrollments.updateRule` lets learners edit their own `amount_total`, `amount_paid`, `lessons_total`, `lessons_used`, `extra_lessons`, and `status`.
  4. `licence_records.createRule`/`updateRule` lets learners edit `test_result`, `ll_issue_date`, `ll_applied_date`, and `marked_by`.
  5. `learner_profiles.updateRule` lets learners edit `verification_status`, `reject_reason`, and `stage`.
- **Required future implementation:**
  - Implement `src/borm/auth.js` + `src/services/authService.js`.
  - Populate `AuthContext.jsx`, `ProtectedRoute.jsx` (with role check & redirect to `/login`), and `navConfig.js`.
  - Create `/login` (and optionally `/register` for learner signup), replacing `DevLogin.jsx`.
  - Review and tighten PocketBase API rules (and/or add server hooks) in Phase 7.

---

## 9. Mock Data Migration

| Mock / Static File | Exported Symbols | Current Consumers | Target Collections & BORM Models | Priority |
| --- | --- | --- | --- | --- |
| `src/lib/courses.js` | `courses`, `getCourse`, `nextCourseSuggestion`, `EXTRA_LESSON_PRICE` | `Home.jsx`, `Licence.jsx` | `courses` (`Course` model); move `EXTRA_LESSON_PRICE` to `src/lib/constants.js` | 1 (easy win) |
| `src/lib/mockData.js` | `INSTRUCTORS`, `SHIFTS`, `LESSON_TYPES` | `Book.jsx` | `instructors` (`Instructor` model, expand `user`), `courses` (`Course` for `lesson_minutes`) | 2 |
| `src/lib/mockData.js` | `getSlots`, `getNextDays`, `formatTime` | `Book.jsx` | Compute live availability from `Instructor` + `Lesson` + `LeaveRequest` + `Vehicle` (`lessonService`) | 3 |
| `src/lib/mockData.js` | `COURSE`, `LATE_CANCEL_HOURS`, `getMyLessons` | `MyLessons.jsx` | `enrollments` (`Enrollment`), `lessons` (`Lesson`); move `LATE_CANCEL_HOURS = 3` to `src/lib/constants.js` | 3 |
| `src/lib/mockData.js` | `getNeedsRescheduleLesson` | `Reschedule.jsx` | `lessons` (`Lesson` with `status = 'needs_reschedule'`), `instructors` (`Instructor`), `vehicles` (`Vehicle`) | 3 |
| `src/lib/mockData.js` | `getAdminSchedule`, `getEnquiryForTrial` | `Schedule.jsx` | `instructors` (`Instructor`), `lessons` (`Lesson`), `enquiries` (`Enquiry`), `vehicles` (`Vehicle`), `notifications` (`Notification`) | 4 |
| `src/components/shared/TrialLessonModal.jsx` | Local `TYPES`, `START_TIMES`, `DAY_END` | `Schedule.jsx` | Persist to `lessons` (`is_trial: true`, `enquiry`) & update `enquiries.status = 'trial_booked'` | 4 |
| `src/lib/faqItems.js` | `faqItems` | `ChatbotWidget.jsx` | Keep static (no DB collection; optionally move to `constants.js`) | Keep |
| `src/lib/questionBank.js` | `questionBank`, `getRandomQuestions` | `PracticeTest.jsx` | Keep static (attempts already go to `practice_attempts`) | Keep |

---

## 10. Business Logic

| Domain | Rule / Logic | Source Location | Status |
| --- | --- | --- | --- |
| Course pricing & lesson limits | Two-Wheeler: ₹3,500 (10 × 30 min); Car Learner: ₹7,500 (20 × 45 min); Car + Licence: ₹10,500 (20 × 45 min); Refresher: ₹700/lesson (60 min, no enrolment package). | `lib/courses.js`, `courses` collection, `CourseCheckout.jsx` | Implemented (static in `courses.js`, DB-backed in `Courses`/`Checkout`) |
| Lesson duration | Car 45 min, Scooter 30 min, Refresher 60 min. | `mockData.js`, `TrialLessonModal.jsx`, `courses` collection | Implemented (mock for booking, DB field exists) |
| Operating hours & shifts | Day window 6:00 AM–8:00 PM (360–1200 min). Morning shift: 6:00 AM–1:00 PM (360–780). Evening shift: 1:00 PM–8:00 PM (780–1200). Lessons must end by 8:00 PM. | `mockData.js`, `TrialLessonModal.jsx` | Mock / UI prototype only |
| Booking conflict prevention | Unique partial DB indexes prevent double-booking the same `instructor` or `vehicle` at `(date, start_time)` when `status IN ('booked','completed')`. | `1797683397_collections_snapshot.js` (`lessons`) | Schema enforced (not yet wired to booking UI) |
| Instructor & vehicle assignment | Filter by `gender`, `shift`, availability, and free vehicle; home pick-up for car lessons only; manual override on admin schedule. | `mockData.js`, `Book.jsx`, `Schedule.jsx` | Mock / UI prototype only |
| Cancellation rules | `LATE_CANCEL_HOURS = 3`: cancelling < 3h before start = `cancelled_late` (counts as used); ≥ 3h = `cancelled_free` (returned to balance); school cancel (`cancelled_by_school` / `needs_reschedule`) never counts. | `mockData.js`, `MyLessons.jsx`, `Reschedule.jsx`, `Schedule.jsx`, `faqItems.js` | Mock / UI prototype only |
| Additional lesson charges | `EXTRA_LESSON_PRICE = 450` (extra lessons after course completion / test fail). | `lib/courses.js`, `Licence.jsx`, `faqItems.js` | Constant + UI link only (no extra-lesson checkout yet) |
| Payment & GST calculations | `DEFAULT_GST_RATE = 0.18`, **GST-inclusive assumption** (`splitGst`), `planPayment` (`full` or `half` using `Math.ceil`), `balanceDue = max(0, amount_total - amount_paid)`, `canBookTest = balanceDue === 0`, govt fee shown separately with no GST. `createEnrolment` sets `pending_payment` → payment → `active`. `payBalance` re-fetches fresh enrollment. | `lib/paymentHelpers.js`, `memberBApi.js`, `CourseCheckout.jsx`, `Payments.jsx`, `Invoice.jsx` | Implemented (client-side only; no rollback on partial failure; `invoice.pb.js` hook missing) |
| Invoice numbering | Target format `FG-YYYY-NNNN` resetting each year (`formatInvoiceNo`, `nextInvoiceNo` exist as pure helpers). | `lib/paymentHelpers.js`, `memberBApi.js` | **Proposed / incomplete** — `memberBApi` writes `TMP-<timestamp>-<rand>` expecting missing `pb_hooks/invoice.pb.js`. |
| Licence test eligibility | `toDate()` swaps space for `T` for Safari; test eligible = `ll_issue_date + 30 days`; expiry = `ll_issue_date + 6 months`; states: `not_issued`, `waiting`, `eligible`, `expiring_soon` (< 30 days left), `expired`. RTO test requires zero balance due. | `lib/licenceHelpers.js`, `Licence.jsx`, `Dashboard.jsx` | Implemented |
| Progress evaluation | 9 fixed skills (`SKILL_LIST`), rating 1–5; average ≥ 4 = strength, < 3 = weak spot; `ready_for_test` = latest note's `ready_for_test === true` **AND** latest mock test score ≥ `70%` (`READY_SCORE_PERCENT`). | `lib/progressHelpers.js`, `Progress.jsx`, `Dashboard.jsx`, `PracticeTest.jsx` | Implemented |
| Document verification | Upload `id_proof`, `address_proof`, `photo` (client max 5 MB, image/PDF; DB max 10 MB). Resubmission or any new file resets `verification_status` to `'pending'`. | `Profile.jsx`, `memberBApi.js` | Implemented |
| Vehicle maintenance & fines | Track `rc_expiry`, `insurance_expiry`, `puc_expiry`, `next_service_date`, `status` (`available`/`broken_down`/`in_workshop`), `expected_back`, and `vehicle_logs` (`fuel`/`service`/`repair`/`breakdown`/`fine`). | `1797683397_collections_snapshot.js` | **Schema only** (no UI or services yet) |

---

## 11. Team Responsibilities

Only ownership explicitly documented in source-file header comments is listed below (no names are invented):

- **Member B (explicitly marked `owner: Member B` in file headers):**
  - Pages: `Home.jsx`, `EnquiryForm.jsx`, `DevLogin.jsx`, `Dashboard.jsx`, `Profile.jsx`, `EnrolForm.jsx`, `Courses.jsx`, `CourseCheckout.jsx`, `Payments.jsx`, `Invoice.jsx`, `Licence.jsx`, `Progress.jsx`, `PracticeTest.jsx`
  - Lib & hooks: `memberBApi.js`, `useLoad.js`, `bFormat.js`, `courses.js`, `faqItems.js`, `licenceHelpers.js`, `paymentHelpers.js`, `progressHelpers.js`, `questionBank.js`
  - Shared components: `ChatbotWidget.jsx`, `Countdown.jsx` *(A reviews)*, `Field.jsx`, `SkillBars.jsx` *(A reviews)*, `PageState.jsx` *(notes swap with A's Spinner/EmptyState)*
- **Member A (referenced by comments only; no files explicitly stamped `owner: Member A`):**
  - Referenced as owner/planned owner of: `lib/pb.js`, `lib/constants.js`, `lib/format.js`, `PublicLayout`, `Login.jsx`, `ui/Input`, `Spinner` / `EmptyState`, `components/shared/InvoiceView.jsx`, and reviewer of `Countdown.jsx` and `SkillBars.jsx`.
- **Unattributed in comments (shared/other team member):**
  - `pages/learner/Book.jsx`, `pages/learner/MyLessons.jsx`, `pages/learner/Reschedule.jsx`, `pages/admin/Schedule.jsx`, `components/shared/SlotPicker.jsx`, `components/shared/TrialLessonModal.jsx`, `lib/mockData.js`.
- **Shared files across team:** `src/App.jsx`, `src/routes/*`, `src/context/AuthContext.jsx`, `src/index.css`, and the upcoming `src/borm/*` & `src/services/*` layers.

---

## 12. Testing and Execution

### 12.1 Environment Variables
- `VITE_PB_URL` — PocketBase server URL for the frontend (defaults to `http://127.0.0.1:8090` if unset).
- Create `FirstGear-main/FirstGear-main/frontend/.env` locally if using a non-default URL. **Never store superuser credentials or secrets in frontend `.env` files.**

### 12.2 Commands (Windows PowerShell)
All paths below are relative to `c:\Users\SANJAI-R\Downloads\FirstGear-main\FirstGear-main`.

```powershell
# 1. Install frontend dependencies (REQUIRED — node_modules is not installed yet)
cd frontend
npm install

# 2. Start frontend dev server
npm run dev

# 3. Lint frontend (oxlint)
npm run lint

# 4. Build production bundle
npm run build

# 5. Preview production build
npm run preview
```

```powershell
# Start PocketBase (requires downloading pocketbase.exe locally — NOT in repo)
cd pocketbase
.\pocketbase.exe serve
# Migrations in pocketbase\pb_migrations\ apply automatically on startup.
# Admin UI: http://127.0.0.1:8090/_/
```

```powershell
# Tests — NOT YET CONFIGURED
# No "test" script exists in frontend/package.json yet.
# Once Phase 3 adds Node built-in test files (e.g. src/borm/__tests__/*.test.js):
cd frontend
node --test
```

### 12.3 Current Setup & Test Status
- **Installed dependencies:** None (`frontend/node_modules` missing).
- **Local PocketBase binary / data:** Missing (gitignored; must be provided locally for live integration testing).
- **Build / lint / runtime tests executed in this handover:** None (cannot run `vite`/`oxlint` until `npm install` is run; no test suite exists).
- **Known setup gaps:** Missing `pocketbase.exe`, missing `pocketbase/pb_hooks/invoice.pb.js`, missing `.env`, no `.git` history, no seed data script for `courses` / sample users.

---

## 13. Known Problems and Technical Debt

### Critical
1. **No BORM or Service layer yet:** Target architecture (`UI → Services → BORM → PocketBaseAdapter → PocketBase`) is designed only; not implemented.
2. **Direct SDK usage outside adapter:** `src/pages/public/DevLogin.jsx` imports `src/lib/pb.js` directly; `src/lib/memberBApi.js` imports `src/lib/pb.js` directly.
3. **No authentication / authorization layer in UI:** `AuthContext.jsx` and `ProtectedRoute.jsx` are 0 bytes; `/login` does not exist; `/learner/*` routes are unprotected.
4. **`users` view/list rule regression (`1797683242_updated_users.js`):** Learners cannot read instructor `users` records, breaking `instructor.user` expansion in `fetchNextLesson()` and `fetchNotes()`.
5. **Permissive PocketBase write rules:**
   - `enrollments.createRule` does not verify `learner = @request.auth.id`.
   - `enrollments.updateRule` lets learners modify `amount_total`, `amount_paid`, `lessons_total`, `lessons_used`, `status`.
   - `licence_records.createRule`/`updateRule` lets learners modify `test_result`, `ll_issue_date`, `marked_by`.
   - `learner_profiles.updateRule` lets learners modify `verification_status`, `reject_reason`, `stage`.
6. **Missing `pocketbase/pb_hooks/invoice.pb.js`:** Invoices stay as `TMP-<timestamp>-<random>` instead of `FG-YYYY-NNNN`.

### Important
7. **Broken routes & unrouted pages:** `/login` (from `Home.jsx`) and `/learner/book` (from `Dashboard.jsx`, `CourseCheckout.jsx`, `Licence.jsx`) have no `<Route>` in `App.jsx`. Five existing pages (`DevLogin`, `Book`, `MyLessons`, `Reschedule`, `Schedule`) are unrouted. No `*` 404 route.
8. **Gender value mismatch:** `instructors.gender` in PocketBase is `male | female`; `mockData.js` and `Book.jsx` use `man | woman`.
9. **Non-atomic `createEnrolment()`:** Performs 3 sequential calls (create enrollment → create payment → update enrollment) with no rollback if step 2 or 3 fails.
10. **Raw PocketBase `expand` leakage:** `Invoice.jsx` reads `payment.expand?.enrollment?.expand?.course?.name`; `Progress.jsx` reads `n.expand?.instructor?.expand?.user?.name`.
11. **`Home.jsx` & `Licence.jsx` depend on static `lib/courses.js`:** Course edits in PocketBase won't reflect on `Home.jsx`; `Licence.jsx` matches DB course name strings against static slug entries for `nextCourseSuggestion`.
12. **7 empty placeholder files** (`AuthContext.jsx`, `useCollection.js`, `useToast.js`, `constants.js`, `format.js`, `navConfig.js`, `ProtectedRoute.jsx`).
13. **`frontend/node_modules` not installed & no test script configured.**

### Minor
14. Unused import `formatTime` in `Book.jsx:3`.
15. `Profile.jsx` enforces 5 MB file limit client-side while PocketBase allows 10 MB (`10485760` bytes).
16. `TrialLessonModal.jsx` / `Schedule.jsx`: trial lessons booked for future dates only show a toast/banner message instead of persisting or updating state.
17. `Book.jsx` waitlist action and `MyLessons.jsx` reschedule action only show notice banners.
18. `useLoad.js` couples hooks to `memberBApi.friendlyError`.
19. `Licence.jsx` contains a `DEMO_RESULT = null` toggle constant (ensure removed or kept `null` before release).
20. Nested directory structure (`FirstGear-main/FirstGear-main/`) may confuse relative path expectations when opening the folder.
21. No `.git` directory in this snapshot.
22. `recharts` is installed in `package.json` but unused so far.
23. `paymentHelpers.js` assumes course prices are GST-inclusive (comment notes this assumption should be confirmed with the team).

---

## 14. Development Roadmap

| Phase | Completed | Remaining | Dependencies | Acceptance Criteria |
| --- | --- | --- | --- | --- |
| **Phase 1: Repository Audit** | **Done.** Full inventory of pages, components, mock data, PB usage, all 16 app collections, rules, empty files, routes, and business logic. | None. | — | Complete audit documented (this handover + prior audit artifact). |
| **Phase 2: BORM Design** | **Done.** Architecture, module structure, `BaseModel`, `PocketBaseAdapter`, query/filter/sort/pagination/expand, error hierarchy, auth facade, 16 models, service layer designed. | None (pending developer confirmation on minor choices like `memberBApi` wrapper vs direct migration). | Phase 1 | Zero invented fields; strict SDK boundary enforced by design. |
| **Phase 3: BORM Implementation & Testing** | Not started. | Install `node_modules`; implement `src/borm/*` and 16 models; add & run unit tests with mock adapter; implement `src/services/*` migrating `memberBApi.js`; update `useLoad.js`, `DevLogin.jsx`, `Invoice.jsx`, `Progress.jsx`. | Phase 2 | `node --test` passes for BORM; `npm run lint` & `npm run build` succeed; grep confirms **only** `PocketBaseAdapter.js` (and legacy unused `pb.js`) imports `pocketbase`. |
| **Phase 4: Authentication & Foundation** | Not started. | Implement `AuthContext.jsx`, `ProtectedRoute.jsx`, `navConfig.js`, `constants.js`, `format.js`, `/login` (and learner signup), wire missing routes in `App.jsx`, add `*` fallback. | Phase 3 | Unauthenticated users redirected to `/login`; role-based route protection works; session survives refresh; zero PB imports in UI/context. |
| **Phase 5: Real Database Integration** | Not started. | Integrate real DB data in order: (1) Auth, (2) Learners, (3) Courses (`Home.jsx`, `Licence.jsx`), (4) Instructors, (5) Lessons & booking (`Book`, `MyLessons`, `Reschedule`, `Schedule`), (6) Payments, (7) Progress, (8) Vehicles. Fix `man`/`woman` → `male`/`female`. | Phases 3–4 + running PocketBase instance | Zero pages depend on `mockData.js` or hardcoded `courses.js` for DB entities; all tested live against PocketBase. |
| **Phase 6: Core Business Workflows** | Not started. | Slot conflict handling (`BormConflictError`), waitlist persistence, 3-hour cancel/late-cancel deduction, instructor absence → `needs_reschedule` + notifications, trial booking + enquiry status update, extra-lesson checkout, admin dashboards (enquiries, KYC verification, leave requests, licence marking, vehicles & logs), instructor lesson/notes views, parent read-only view. | Phase 5 | End-to-end learner, instructor, parent, and admin workflows verified. |
| **Phase 7: Security, Testing & UI Polish** | Not started. | Restore learner read access to instructor names (without leaking sensitive fields); tighten `enrollments`, `licence_records`, `learner_profiles` rules; add `pb_hooks/invoice.pb.js` for `FG-YYYY-NNNN` numbering; add rollback/server hook for `createEnrolment`; integration tests; UI layout/responsive polish & `InvoiceView`. | Phase 6 | Rules audited & verified; sequential invoices work under concurrency; lint, build, unit & integration tests pass. |

---

## 15. Exact Next Steps

Start directly at **Phase 3** — do **not** repeat the repository audit.

### Immediate Next Task
Install frontend dependencies, create the `src/borm/` layer with exact collection models, and verify BORM independently with unit tests before migrating callers.

### Implementation Checklist
1. **Setup & Verification Baseline**
   - [ ] Run `cd FirstGear-main/frontend && npm install`.
   - [ ] Confirm `npm run lint` and `npm run build` baseline status.
2. **Files to Create — BORM Core (`frontend/src/borm/`)**
   - [ ] `src/borm/errors.js` — `BormError`, subclasses (`Network`, `Auth`, `Forbidden`, `NotFound`, `Validation`, `Conflict`), `friendlyError(err)`.
   - [ ] `src/borm/query.js` — declarative `where`, `sort`, `page`, `perPage`, `expand`, `fields` normalization.
   - [ ] `src/borm/PocketBaseAdapter.js` — **only** file allowed to import `pocketbase`; owns client, `requestKey: null`, `pb.filter` escaping, `FormData` support, `getFileUrl`, `auth` methods, error mapping.
   - [ ] `src/borm/BaseModel.js` — `collectionName`, `fields`, `relations`, static CRUD (`create`, `findById`, `findFirst`, `findMany`, `findAll`, `update`, `delete`, `fileUrl`), recursive `expanded` hydration, `getExpanded(path)`, `toJSON()`, `save()`, `remove()`.
   - [ ] `src/borm/auth.js` — `login`, `register`, `logout`, `refresh`, `getCurrentUser`, `requireUser`, `onChange`.
   - [ ] `src/borm/models/*.js` + `src/borm/models/index.js` — all 16 models (`User`, `Course`, `Instructor`, `Vehicle`, `LearnerProfile`, `Enrollment`, `Payment`, `Enquiry`, `Lesson`, `Waitlist`, `ProgressNote`, `PracticeAttempt`, `LeaveRequest`, `LicenceRecord`, `VehicleLog`, `Notification`) using **exact** field names from Section 6.
   - [ ] `src/borm/index.js` — initializes default `PocketBaseAdapter`, binds models, exports public BORM API (never exports `pocketbase` or `pb`).
3. **Unit Tests to Create & Pass Before Proceeding**
   - [ ] Create `src/borm/__tests__/*.test.js` using `node --test` (or Vitest if preferred) with an in-memory mock adapter.
   - [ ] Verify: `create` (plain object + `FormData`), `findById` (found + `null` on 404), `findFirst`, `findMany` (pagination shape), `findAll`, `update`, `delete`, `where` filtering ops, `sort`, recursive `expand` hydration (without overwriting FK ID strings), `fields` whitelist stripping unknown fields, error mapping (`0`, `400`, `401`, `403`, `404`, unique conflict), and `auth` facade state/subscription.
   - [ ] All tests MUST pass before migrating services and pages.
4. **Files to Create — Application Services (`frontend/src/services/`)**
   - [ ] `authService.js`, `courseService.js`, `enquiryService.js`, `learnerService.js`, `enrollmentService.js`, `paymentService.js`, `instructorService.js`, `lessonService.js`, `progressService.js`, `licenceService.js`, `vehicleService.js`, `notificationService.js`.
   - [ ] Migrate every function from `src/lib/memberBApi.js` without changing existing business logic.
5. **Files to Modify (Phase 3)**
   - [ ] `src/hooks/useLoad.js` — import `friendlyError` from `../borm/errors` instead of `memberBApi`.
   - [ ] `src/pages/public/DevLogin.jsx` — use `authService` (remove `lib/pb.js` import).
   - [ ] `src/pages/learner/Invoice.jsx` — read course name from service DTO / `getExpanded('enrollment.course')` instead of `payment.expand`.
   - [ ] `src/pages/learner/Progress.jsx` — read instructor name from service DTO / `getExpanded('instructor.user')` instead of `n.expand`.
   - [ ] Update remaining routed pages to call `src/services/*` (or temporarily make `memberBApi.js` a thin wrapper delegating to `src/services/*` with zero PB imports — confirm user preference first).
   - [ ] Leave `src/lib/pb.js` untouched/unused rather than deleting it (non-destructive rule).
6. **Existing Functionality That MUST Be Preserved**
   - `licenceHelpers.js` (`toDate` Safari space-to-`T` fix, +30d / +6m rules, expiry warning tones).
   - `paymentHelpers.js` (GST-inclusive 18% split, `full`/`half` plan with `Math.ceil`, govt fee GST-free line).
   - `progressHelpers.js` (9 skills, average ratings, ≥4 strength / <3 weak spot, `ready_for_test` requiring instructor tick + latest mock ≥70%).
   - `showTime()` (supports `"07:15"` and minutes `"435"`), `normaliseCourse()` (newline-separated `includes`).
   - `saveProfile()` resetting `verification_status: 'pending'` on creation/rejection/new file, preserving previously uploaded docs.
   - `saveConsent()` PNG signature upload via `FormData`.
   - `payBalance()` re-fetching fresh enrollment before calculating balance due.
   - `NO_CANCEL` (`requestKey: null`) behavior for React StrictMode double effects.
7. **Post-Phase-3 Verification Gate**
   - [ ] `node --test` passes.
   - [ ] `npm run lint` passes.
   - [ ] `npm run build` passes.
   - [ ] Repo-wide search confirms **only** `src/borm/PocketBaseAdapter.js` imports `pocketbase` (plus untouched legacy `src/lib/pb.js`).
   - [ ] Then proceed to **Phase 4** (`AuthContext.jsx`, `ProtectedRoute.jsx`, `/login`, routing `/learner/book`, etc.).
